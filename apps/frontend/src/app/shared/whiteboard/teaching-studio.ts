import { Releases as ReleaseState } from '../../core/services/releases';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { whiteboardTextLines, type BoardGroups, type ClassQuiz, type LessonDraft, type LessonQuestion, type LessonResource,
  type WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { ClassSessionService } from '../../features/class-session/class-session.service';
import { BreakoutEditor } from './breakout-editor';
import { Whiteboard, type WhiteboardDiagramElement } from './whiteboard';
import { construction, drawConstruction, measurements, moveVertex, type Construction, type StudioTool } from './linked-geometry';

@Component({
  selector: 'sfu-teaching-studio',
  standalone: true,
  imports: [Whiteboard, BreakoutEditor, FormsModule],
  templateUrl: './teaching-studio.html',
  styleUrl: './teaching-studio.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TeachingStudio implements OnDestroy {
  protected readonly releases = inject(ReleaseState);
  readonly teacher = input.required<boolean>();
  readonly live = input.required<boolean>();
  readonly sessionId = input.required<string>();
  readonly batchId = input.required<string>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  private readonly graph = viewChild<ElementRef<HTMLCanvasElement>>('graph');
  protected readonly team = viewChild(BreakoutEditor);
  private readonly api = inject(ClassSessionService);
  protected readonly tab = signal<StudioTool | null>(null);
  protected readonly tabs = computed(() => ([
    { id: 'math', title: 'Math coach' }, { id: 'quiz', title: 'Class quiz' },
    { id: 'library', title: 'My library' }, { id: 'geometry', title: 'Geometry lab' },
    { id: 'groups', title: 'Breakout boards' }
  ] as const).filter(tool => this.teacher() ? (tool.id !== 'groups' || this.live()) : tool.id === 'groups' || tool.id === 'quiz'));
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly draft = signal<LessonDraft | null>(null);
  protected readonly resources = signal<LessonResource[]>([]);
  protected readonly search = signal('');
  protected readonly matches = computed(() => this.resources().filter(row => row.title.toLowerCase().includes(this.search().trim().toLowerCase())));
  protected readonly selected = signal<LessonResource | null>(null);
  protected readonly preview = signal<WhiteboardMemorySnapshot | null>(null);
  protected readonly confirmDelete = signal(false);
  protected readonly quiz = signal<ClassQuiz | null>(null);
  protected readonly groups = signal<BoardGroups | null>(null);
  protected readonly groupId = signal('');
  protected readonly activeGroup = computed(() => this.groups()?.groups.find(group => group.id === this.groupId()));
  protected readonly roster = signal<Array<{ id: string; name: string; group: number }>>([]);
  protected readonly ending = signal(false);
  protected readonly discard = signal(false);
  protected readonly axes = ['x','y'] as const;
  protected units(value: number, field: 'x' | 'y'): number {
    return Number(((field === 'x' ? value - 20 : 330 - value) / 40).toFixed(3));
  }
  protected readonly diagram = signal(construction('triangle'));
  protected readonly labels = computed(() => measurements(this.diagram()).join(' · '));
  protected editing?: WhiteboardDiagramElement;
  protected problem = '';
  protected proposed = '';
  protected explanation = '';
  protected notes = '';
  protected count = 3;
  protected questions: LessonQuestion[] = [];
  protected answers: string[] = [];
  protected title = '';
  protected rename = '';
  protected allPages = false;
  protected names: string[] = [];
  private board?: Whiteboard;
  private source?: WhiteboardMemorySnapshot;
  private drag?: { pointer: number; index: number };
  private generation = 0;
  private identity = '';
  private openedLive = false;
  private poll?: number;
  private refreshing = false;
  private requestVersion = 0;

  constructor() {
    effect(() => {
      const id = this.sessionId() + '/' + this.batchId();
      if (this.tab() && (this.identity !== id || (this.openedLive && !this.live()))) untracked(() => this.dismiss());
    });
    effect(() => {
      const graph = this.graph()?.nativeElement;
      const data = this.diagram();
      const context = graph?.getContext('2d');
      if (context) drawConstruction(context, data, { x:0, y:0, width:1200, height:840 }, '#096760', true);
    });
  }

  open(mode: StudioTool, board: Whiteboard): void {
    if (this.tab() || !this.tabs().some(t => t.id === mode)) return;
    this.board = board;
    this.identity = this.sessionId() + '/' + this.batchId();
    this.openedLive = this.live();
    this.source = board.exportBoardState();
    const page = this.currentPage();
    const lines = page.elements.flatMap(item => whiteboardTextLines(item));
    this.problem = (lines.find(line => line.formula || line.text.includes('='))?.text ?? '').slice(0,650);
    this.proposed = '';
    this.notes = lines.map(line => line.text).join('\n').slice(0,5000);
    this.title = page.title.slice(0,100);
    this.allPages = false;
    this.search.set('');
    this.editing = board.selectedConstruction();
    this.diagram.set(this.editing?.linked ? structuredClone(this.editing.linked) : construction('triangle'));
    this.dialog().nativeElement.showModal();
    this.switchTo(mode);
    this.poll = window.setInterval(() => {
      if (document.hidden || !this.live() || this.busy() || this.refreshing) return;
      if (this.tab() === 'quiz' && (this.quiz()?.open || !this.teacher())) void this.refreshQuiz();
      if (this.tab() === 'groups' && !this.teacher() && !this.groups()) void this.refreshGroups();
    },4000);
  }

  private currentPage() {
    const snapshot = this.source!;
    return snapshot.pages.find(p => p.id === snapshot.activePageId) ?? snapshot.pages[0]!;
  }

  protected switchTo(mode: StudioTool): void {
    if (this.team()?.dirty() || this.tab() === mode || this.busy()) return;
    this.generation++;
    this.refreshing = false;
    this.tab.set(mode);
    this.error.set('');
    this.notice.set('');
    this.draft.set(null);
    this.ending.set(false);
    this.discard.set(false);
    this.drag = undefined;
    this.confirmDelete.set(false);
    if (mode === 'groups') void this.refreshGroups(true);
    if (mode === 'library') void this.loadLibrary();
    if (mode === 'quiz' && this.live()) void this.refreshQuiz(true);
  }

  private request<T>(path: string, method: 'GET'|'POST'|'PUT'|'PATCH'|'DELETE' = 'GET', body?: unknown) {
    return this.api.studio<T>(this.sessionId(),this.batchId(),path,method,body);
  }

  private async run<T>(work: () => Promise<T>, apply: (result: T) => void, quiet = false) {
    if (this.busy() || (quiet && this.refreshing)) return;
    const gen = this.generation;
    const version = ++this.requestVersion;
    if (quiet) this.refreshing = true;
    else {
      this.busy.set(true);
      this.error.set('');
      this.notice.set('');
    }
    try {
      const result = await work();
      if (gen === this.generation && version === this.requestVersion) {
        if (quiet && this.error().startsWith('Updates paused')) this.error.set('');
        apply(result);
      }
    } catch (error) {
      if (gen !== this.generation || version !== this.requestVersion) return;
      const response = error as { error?: { message?: string }; status?: number };
      this.error.set(quiet ? 'Updates paused. Check your connection and refresh.' :
        response.status && response.status < 500 && typeof response.error?.message === 'string' ? response.error.message :
        'Could not finish this request. Check your connection and try again.');
    } finally {
      if (gen === this.generation) {
        if (quiet) this.refreshing = false;
        else this.busy.set(false);
      }
    }
  }

  protected generate(kind: 'math' | 'quiz'): void {
    const input = kind === 'math' ? { kind, text: this.problem, proposed: this.proposed } : { kind, text: this.notes, count: this.count };
    void this.run(() => this.request<LessonDraft>('draft','POST',input), result => {
      this.draft.set(result);
      if (kind === 'math') this.explanation = result.steps.join('\n');
      else this.questions = result.questions;
    });
  }

  protected clearResult(): void {
    this.draft.set(null);
    this.explanation = '';
  }

  protected insert(kind: 'math' | 'library' | 'geometry' | 'group'): void {
    try {
      if (!this.board || !this.teacher() || this.busy()) return;
      if (kind === 'math') this.board.addExplanation(this.explanation);
      if (kind === 'library' && this.preview()) this.board.insertLesson(this.preview()!);
      if (kind === 'geometry') this.board.addConstruction(this.diagram(),this.editing);
      if (kind === 'group') {
        const board = this.team()?.editor();
        if (!board || this.team()?.dirty()) return;
        this.board.insertLesson(board.exportBoardState());
      }
      this.dismiss();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not insert this content.');
    }
  }

  protected refreshQuiz(initial = false) {
    return this.run(() => this.request<ClassQuiz | null>('quiz'), current => {
      if (current?.id !== this.quiz()?.id) this.answers = current?.questions.map(() => '') ?? [];
      this.quiz.set(current);
    }, !initial);
  }

  protected publish(): void {
    void this.run(() => this.request<ClassQuiz>('quiz','POST',{ questions: this.questions }), quiz => {
      this.quiz.set(quiz);
      this.questions = [];
      this.draft.set(null);
      this.notice.set('Published. Ask students to choose Class quiz in the board menu.');
    });
  }

  protected completeAnswers(): boolean {
    return !!this.answers.length && this.answers.every(answer => answer.trim().length > 0);
  }

  protected submitQuiz(quiz: ClassQuiz): void {
    void this.run(() => this.request<ClassQuiz>('quiz/' + quiz.id,'PUT',{ answers: this.answers }), current => {
      this.quiz.set(current);
      this.notice.set('Answers submitted. The answer key appears when the teacher closes the quiz.');
    });
  }

  protected closeQuiz(quiz: ClassQuiz): void {
    void this.run(() => this.request<ClassQuiz>('quiz/' + quiz.id + '/close','POST',{}), current => {
      this.quiz.set(current);
      this.notice.set('Quiz closed. Students can now review the key.');
    });
  }

  protected loadLibrary() {
    return this.run(() => this.request<LessonResource[]>('library'), rows => this.resources.set(rows));
  }

  protected saveLesson(): void {
    const snapshot: WhiteboardMemorySnapshot = this.allPages ? this.source! :
      { schemaVersion: 1, pages: [{ ...this.currentPage(), order: 0 }], activePageId: this.currentPage().id };
    void this.run(() => this.request<LessonResource>('library','POST',{ title:this.title, snapshot }), row => {
      this.resources.update(list => [row,...list]);
      this.search.set('');
      this.showResource(row,snapshot);
      this.notice.set('Saved a private copy in your teaching library.');
    });
  }

  protected readLesson(row: LessonResource): void {
    void this.run(() => this.request<WhiteboardMemorySnapshot>('library/' + row.id), snapshot => this.showResource(row,snapshot));
  }

  private showResource(row: LessonResource, snapshot: WhiteboardMemorySnapshot): void {
    this.selected.set(row);
    this.preview.set(snapshot);
    this.rename = row.title;
    this.confirmDelete.set(false);
  }

  protected renameLesson(row: LessonResource): void {
    void this.run(() => this.request<LessonResource>('library/' + row.id,'PATCH',{ title: this.rename }), updated => {
      this.selected.set(updated);
      this.resources.update(list => [updated,...list.filter(r => r.id !== row.id)]);
      this.notice.set('Lesson renamed.');
    });
  }

  protected deleteLesson(row: LessonResource): void {
    void this.run(() => this.request('library/' + row.id,'DELETE'), () => {
      this.selected.set(null);
      this.preview.set(null);
      this.resources.update(list => list.filter(item => item.id !== row.id));
      this.notice.set('Removed the library copy.');
    });
  }

  protected refreshGroups(initial = false) {
    return this.run(async () => {
      const groups = await this.request<BoardGroups | null>('groups');
      const people = !groups && this.teacher() ? await this.api.practiceRoster(this.sessionId(),this.batchId()) : [];
      return { groups, people };
    }, ({groups, people}) => {
      this.selectRound(groups);
      if (people.length) {
        this.names = people.length > 1 ? ['Group 1','Group 2'] : ['Group 1'];
        this.roster.set(people.map((person,i) => ({ id:person.studentId, name:person.name, group:i%this.names.length })));
      }
    }, !initial);
  }

  protected resizeGroups(delta: number): void {
    if (delta > 0) this.names.push('Group ' + (this.names.length + 1)); else this.names.pop();
    this.roster.update(people => people.map((person,i) => ({ ...person,group:i%this.names.length })));
  }

  private selectRound(groups: BoardGroups | null): void {
    this.groups.set(groups);
    this.groupId.set(groups?.groups[0]?.id ?? '');
    this.ending.set(false);
    this.discard.set(false);
  }

  protected startGroups(): void {
    const groups = this.names.map((name,i) => ({ name, members:this.roster().filter(person => person.group === i).map(person => person.id) }));
    if (groups.some(group => !group.name.trim() || !group.members.length)) {
      this.error.set('Each group needs a name and at least one student.');
      return;
    }
    void this.run(() => this.request<BoardGroups>('groups','POST',{groups}), data => this.selectRound(data));
  }

  protected endGroups(): void {
    const round = this.groups()?.round;
    if (!round || this.team()?.dirty()) return;
    void this.run(() => this.request('groups/' + round + '/close','POST',{}), () => this.dismiss());
  }

  protected ended(): void {
    this.selectRound(null);
    this.notice.set('The breakout has ended.');
    if (this.teacher()) void this.refreshGroups(true);
  }

  protected changeKind(kind: Construction['kind']): void {
    this.diagram.set(construction(kind));
  }

  protected coordinate(index: number, field: 'x' | 'y', input: HTMLInputElement): void {
    const value = input.valueAsNumber;
    const pixel = field === 'x' ? 20 + value * 40 : 330 - value * 40;
    if (Number.isFinite(pixel)) {
      this.diagram.update(data => moveVertex(data, index, { ...data.points[index]!, [field]: pixel }));
    }
    // Reflect the constrained position even if the move was rejected and the binding did not change.
    input.valueAsNumber = this.units(this.diagram().points[index]![field], field);
  }

  protected pointer(event: PointerEvent): void {
    const canvas = this.graph()!.nativeElement;
    if (event.type === 'pointercancel' || event.type === 'pointerup') {
      if (this.drag?.pointer === event.pointerId) this.drag = undefined;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const target = { x: (event.clientX-rect.left)*600/rect.width, y: (event.clientY-rect.top)*420/rect.height };
    if (event.type === 'pointerdown') {
      if (this.drag || event.button !== 0) return;
      const nearest = this.diagram().points.map((p,index) => ({index,d:Math.hypot(p.x-target.x,p.y-target.y)})).sort((a,b) => a.d-b.d)[0]!;
      if (nearest.d > Math.max(22,13200/rect.width)) return;
      this.drag = { pointer:event.pointerId,index:nearest.index };
      canvas.setPointerCapture(event.pointerId);
    }
    if (this.drag?.pointer === event.pointerId) this.diagram.set(moveVertex(this.diagram(),this.drag.index,target));
  }

  protected close(): void {
    if (this.team()?.dirty()) {
      if (this.team()?.failure()) this.discard.set(true);
      else this.error.set('Finish saving the group changes before leaving.');
      return;
    }
    this.dismiss();
  }

  protected dismiss(): void {
    this.stop();
    // A close action can complete inside run(). Its stale finally block must not govern the next dialog.
    this.busy.set(false);
    this.refreshing = false;
    this.dialog().nativeElement.close();
    this.tab.set(null);
    this.source = undefined;
    this.board = undefined;
    this.editing = undefined;
    this.questions = [];
    this.answers = [];
    this.explanation = '';
    this.quiz.set(null);
    this.selectRound(null);
    this.roster.set([]);
    this.preview.set(null);
    this.selected.set(null);
    this.resources.set([]);
  }

  private stop(): void { this.generation++; window.clearInterval(this.poll); }
  ngOnDestroy(): void { this.stop(); }
}
