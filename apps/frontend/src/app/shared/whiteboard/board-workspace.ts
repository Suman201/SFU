import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import type { PracticeBoardState, PracticeBoardSummary, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { ClassSessionService } from '../../features/class-session/class-session.service';
import { blankBoard, ReplayCursor, visibleEdits } from './board-replay';
import { Whiteboard, type WhiteboardTool } from './whiteboard';

@Component({
  selector: 'sfu-board-workspace',
  standalone: true,
  imports: [Whiteboard],
  templateUrl: './board-workspace.html',
  styleUrl: './board-workspace.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BoardWorkspace implements OnDestroy {
  readonly teacher = input.required<boolean>();
  readonly sessionId = input.required<string>();
  readonly batchId = input.required<string>();
  readonly active = input.required<boolean>();
  private readonly api = inject(ClassSessionService);
  private readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  private readonly editor = viewChild<Whiteboard>('editor');
  protected readonly tools: WhiteboardTool[] = ['select', 'pen', 'pan', 'eraser', 'text', 'equation',
    'line', 'arrow', 'rectangle', 'ellipse', 'triangle', 'diamond'];
  protected readonly mode = signal<'practice' | 'replay' | null>(null);
  protected readonly title = computed(() => this.mode() === 'replay' ? 'Replay lesson' : this.teacher() ? 'Student boards' : 'My board');
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly worksheet = signal<WhiteboardMemorySnapshot | null>(null);
  protected readonly dirty = signal(false);
  protected readonly saving = signal(false);
  protected readonly conflict = signal(false);
  protected readonly confirmDiscard = signal(false);
  protected readonly roster = signal<PracticeBoardSummary[]>([]);
  protected readonly selected = signal<string[]>([]);
  protected readonly answers = signal<PracticeBoardState[]>([]);
  protected readonly submitted = computed(() => this.roster().filter(r => r.revision).length);
  protected readonly frame = signal<WhiteboardMemorySnapshot | null>(null);
  protected readonly position = signal(0);
  protected readonly total = signal(0);
  protected readonly offset = signal(0);
  protected readonly remaining = signal(false);
  protected readonly playing = signal(false);
  protected readonly speed = signal(1);
  protected readonly visibleOnly = signal(true);
  private savedRevision = 0;
  private edit = 0;
  private cursor?: Pick<ReplayCursor, 'commands' | 'at'>;
  private source?: WhiteboardMemorySnapshot;
  private generation = 0;
  private refresh = 0;
  private timer?: number;
  private saveTimer?: number;
  private playTimer?: number;
  private scope = '';
  private autoSelect = true;

  constructor() {
    effect(() => {
      const key = this.sessionId() + '/' + this.batchId();
      if (this.mode() && (!this.active() || this.scope !== key)) untracked(() => this.dismiss());
    });
  }

  open(mode: 'practice' | 'replay', source: WhiteboardMemorySnapshot): void {
    if (!this.active() || !this.sessionId() || this.mode()) return;
    this.scope = this.sessionId() + '/' + this.batchId();
    this.source = source;
    this.mode.set(mode);
    this.panel().nativeElement.showModal();
    this.autoSelect = true;
    this.retry();
    if (mode === 'practice' && this.teacher()) {
      this.timer = window.setInterval(() => {
        if (!document.hidden && !this.loading()) void this.monitor();
      }, 3500);
    }
  }

  protected retry(): void {
    if (this.mode() === 'replay') void this.loadReplay();
    else if (this.teacher()) void this.monitor();
    else if (this.dirty()) void this.save();
    else void this.loadPractice();
  }

  private async loadPractice(): Promise<void> {
    const gen = this.generation;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.api.getPractice(this.sessionId(), this.batchId());
      if (gen !== this.generation) return;
      this.savedRevision = result?.revision ?? 0;
      this.worksheet.set(result?.snapshot ?? blankBoard());
    } catch {
      if (gen === this.generation) this.error.set('Your board could not be loaded. Check your connection and retry.');
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  protected changed(): void {
    this.edit++;
    this.dirty.set(true);
    this.confirmDiscard.set(false);
    window.clearTimeout(this.saveTimer);
    if (!this.conflict()) this.saveTimer = window.setTimeout(() => void this.save(), 600);
  }

  private async save(close = false): Promise<void> {
    const board = this.editor();
    if (!board || !this.dirty() || this.saving() || this.conflict()) return;
    const gen = this.generation, edit = this.edit;
    window.clearTimeout(this.saveTimer);
    this.saving.set(true);
    this.error.set('');
    try {
      const result = await this.api.savePractice(this.sessionId(), this.batchId(), this.savedRevision, board.exportBoardState());
      if (gen !== this.generation) return;
      this.savedRevision = result.revision;
      if (this.edit === edit) this.dirty.set(false);
      if (close && !this.dirty()) this.dismiss();
    } catch (error) {
      if (gen !== this.generation) return;
      this.conflict.set((error as { status?: number }).status === 409);
      this.error.set(this.conflict() ? 'Another window saved a newer answer. Close without saving to reopen that version.' :
        'Could not save. Your work is still here. Check your connection and retry.');
    } finally {
      if (gen === this.generation) {
        this.saving.set(false);
        if (this.edit !== edit && !this.error()) void this.save(close);
      }
    }
  }

  protected choose(id: string): void {
    this.autoSelect = false;
    this.selected.update(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids.slice(-1), id]);
    this.answers.update(rows => rows.filter(row => this.selected().includes(row.studentId)));
    void this.monitor();
  }

  private async monitor(): Promise<void> {
    const request = ++this.refresh;
    this.loading.set(true);
    try {
      const rows = await this.api.practiceRoster(this.sessionId(), this.batchId());
      if (this.refresh !== request) return;
      this.roster.set(rows);
      const ready = rows.filter(row => row.revision > 0);
      if (this.autoSelect && ready.length) {
        this.selected.set([ready[0]!.studentId]);
        this.autoSelect = false;
      }
      this.selected.update(ids => ids.filter(id => ready.some(row => row.studentId === id)));
      const selected = await Promise.all(this.selected().map(async id => {
        const row = ready.find(item => item.studentId === id)!;
        const cached = this.answers().find(answer => answer.studentId === id && answer.revision === row.revision);
        const data = cached ?? await this.api.getPractice(this.sessionId(), this.batchId(), id);
        return data ? { ...data, name: row.name } : null;
      }));
      if (this.refresh !== request) return;
      this.answers.set(selected.filter((answer): answer is PracticeBoardState => !!answer));
      this.error.set('');
    } catch {
      if (this.refresh === request) this.error.set('Cannot refresh answers. Showing the last available update.');
    } finally {
      if (this.refresh === request) this.loading.set(false);
    }
  }

  protected async loadReplay(next = false): Promise<void> {
    const gen = this.generation;
    this.pause();
    this.loading.set(true);
    this.error.set('');
    try {
      const after = next ? this.offset() + this.total() : undefined;
      const batch = this.teacher() ? await this.api.boardReplay(this.sessionId(), this.batchId(), after) : null;
      if (gen !== this.generation || !this.source) return;
      if (batch?.steps.length) {
        this.visibleOnly.set(false);
        this.offset.set(batch.after);
        this.remaining.set(batch.steps[batch.steps.length - 1]!.seq < batch.through);
        const initial = next ? this.cursor!.at(this.total()) : batch.initial ?? { schemaVersion: 1, pages: [] };
        this.cursor = new ReplayCursor(initial, batch.steps.map(step => step.command));
      } else {
        this.visibleOnly.set(true);
        this.cursor = visibleEdits(this.source);
        this.offset.set(0);
        this.remaining.set(false);
      }
      this.total.set(this.cursor.commands.length);
      this.seek(0);
    } catch {
      if (gen === this.generation) this.error.set('Lesson history is unavailable. Retry to load it from the beginning.');
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  protected seek(step: number, manual = true): void {
    if (manual) this.pause();
    const position = Math.max(0, Math.min(this.total(), step));
    this.position.set(position);
    const snapshot = this.cursor?.at(position);
    // Render only the active page. Other pages can contain large slide backgrounds.
    const page = snapshot?.pages.find(item => item.id === snapshot.activePageId) ?? snapshot?.pages[0];
    this.frame.set(page ? { schemaVersion: 1, activePageId: page.id, pages: [page] } : blankBoard());
  }

  protected play(): void {
    if (this.playing()) return this.pause();
    if (this.position() === this.total()) this.seek(0);
    this.playing.set(true);
    const tick = () => {
      this.seek(this.position() + 1, false);
      if (this.position() === this.total()) this.pause();
      else this.playTimer = window.setTimeout(tick, 800 / this.speed());
    };
    this.playTimer = window.setTimeout(tick, 800 / this.speed());
  }

  private pause(): void {
    this.playing.set(false);
    window.clearTimeout(this.playTimer);
  }

  protected close(): void {
    if (this.saving()) return;
    if (!this.dirty()) this.dismiss();
    else if (this.error()) this.confirmDiscard.set(true);
    else void this.save(true);
  }

  protected dismiss(): void {
    this.stop();
    this.panel().nativeElement.close();
    this.mode.set(null);
    this.error.set('');
    this.loading.set(false);
    this.worksheet.set(null);
    this.saving.set(false);
    this.dirty.set(false);
    this.confirmDiscard.set(false);
    this.conflict.set(false);
    this.roster.set([]);
    this.selected.set([]);
    this.answers.set([]);
    this.frame.set(null);
    this.cursor = undefined;
    this.source = undefined;
  }

  private stop(): void {
    this.generation++;
    this.refresh++;
    this.pause();
    window.clearInterval(this.timer);
    window.clearTimeout(this.saveTimer);
  }

  ngOnDestroy(): void { this.stop(); }
}
