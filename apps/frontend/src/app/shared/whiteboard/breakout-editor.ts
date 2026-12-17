import { ChangeDetectionStrategy, Component, inject, input, OnDestroy, OnInit, output, signal, viewChild } from '@angular/core';
import type { GroupSheet, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { ClassSessionService } from '../../features/class-session/class-session.service';
import { Whiteboard, type WhiteboardElement, type WhiteboardTool } from './whiteboard';

const items = (board: WhiteboardMemorySnapshot) => board.pages[0]!.elements;
const same = (a: unknown,b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Retain the server's order and merge only the object changes made since our last acknowledged revision.
// A simultaneous change to one object requires a choice, never a silent overwrite.
export function mergeGroupSheet(base: WhiteboardMemorySnapshot, local: WhiteboardMemorySnapshot,
  remote: WhiteboardMemorySnapshot, prefer?: 'local' | 'remote') {
  const before = new Map(items(base).map(item => [item.id,item]));
  const ours = new Map(items(local).map(item => [item.id,item]));
  const merged = new Map(items(remote).map(item => [item.id,item]));
  for (const id of new Set([...before.keys(),...ours.keys()])) {
    const previous = before.get(id), edit = ours.get(id), theirs = merged.get(id);
    if (same(previous,edit) || same(edit,theirs)) continue;
    if (!same(previous,theirs)) {
      if (!prefer) return null;
      if (prefer === 'remote') continue;
    }
    if (edit) merged.set(id,edit); else merged.delete(id);
  }
  return { ...remote, pages: [{ ...remote.pages[0]!, elements: [...merged.values()] }] };
}

@Component({
  selector: 'sfu-breakout-editor',
  standalone: true,
  imports: [Whiteboard],
  templateUrl: './breakout-editor.html',
  styleUrl: './breakout-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BreakoutEditor implements OnInit, OnDestroy {
  readonly session = input.required<string>();
  readonly batch = input.required<string>();
  readonly round = input.required<string>();
  readonly group = input.required<string>();
  readonly name = input.required<string>();
  readonly ended = output<void>();
  readonly editor = viewChild<Whiteboard>('editor');
  readonly dirty = signal(false);
  readonly saving = signal(false);
  readonly failure = signal('');
  protected readonly initial = signal<WhiteboardMemorySnapshot | null>(null);
  protected readonly conflict = signal<GroupSheet | null>(null);
  protected readonly tools: WhiteboardTool[] = ['select','pan','pen','eraser','text','equation','rectangle','ellipse','line','arrow','diamond','triangle'];
  private readonly api = inject(ClassSessionService);
  private base?: WhiteboardMemorySnapshot;
  private revision = -1;
  private epoch = 0;
  private reading = false;
  private disposed = false;
  private ticker?: number;
  private debounce?: number;
  private attempt?: { snapshot: WhiteboardMemorySnapshot; revision: number; writeId: string; epoch: number };

  private get path() { return 'groups/' + this.round() + '/' + this.group(); }

  ngOnInit(): void {
    void this.read();
    this.ticker = window.setInterval(() => {
      if (!document.hidden && !this.dirty() && !this.conflict()) void this.read();
    }, 1700);
  }

  protected changed(): void {
    this.dirty.set(true);
    this.epoch++;
    window.clearTimeout(this.debounce);
    this.debounce = window.setTimeout(() => void this.flush(), 300);
  }

  private async read(): Promise<void> {
    if (this.saving() || this.reading || this.disposed) return;
    this.reading = true;
    try {
      const sheet = await this.api.studio<GroupSheet>(this.session(),this.batch(),this.path + '?since=' + this.revision);
      if (this.disposed) return;
      this.failure.set('');
      if (sheet.snapshot && sheet.revision > this.revision) this.accept(sheet);
    } catch (error) {
      this.handleError(error);
    } finally {
      this.reading = false;
      if (!this.disposed && !this.failure() && this.dirty() && !this.conflict()) void this.flush();
    }
  }

  protected accept(sheet: GroupSheet, choice?: 'local' | 'remote'): void {
    const remote = sheet.snapshot!;
    const board = this.editor();
    if (board && this.base) {
      const local = board.exportBoardState();
      const next = this.dirty() ? mergeGroupSheet(this.base,local,remote,choice) : remote;
      if (!next) { this.conflict.set(sheet); return; }
      const old = new Map(items(local).map(item => [item.id,item]));
      const keep = new Set(items(next).map(item => item.id));
      for (const id of old.keys()) if (!keep.has(id)) board.applyCommand({ type: 'delete', elementId: String(id), pageId: 'sheet' });
      items(next).forEach((item,elementIndex) => {
        if (!same(old.get(item.id),item) || items(local)[elementIndex]?.id !== item.id) {
          board.applyCommand({ type: 'upsert', element: item as unknown as WhiteboardElement, elementIndex, pageId: 'sheet' });
        }
      });
      this.dirty.set(!same(items(next),items(remote)));
    } else this.initial.set(remote);
    this.base = remote;
    this.revision = sheet.revision;
    this.conflict.set(null);
    if (choice && this.dirty()) void this.flush();
  }

  async flush(): Promise<void> {
    if (this.disposed || this.saving() || this.reading || this.conflict()) return;
    if (!this.dirty()) return this.read();
    const board = this.editor();
    if (!board) return;
    this.saving.set(true);
    this.failure.set('');
    const attempt = this.attempt ?? { revision: this.revision, snapshot: board.exportBoardState(),
      epoch: this.epoch, writeId: crypto.randomUUID() };
    this.attempt = attempt;
    let stale = false;
    try {
      const result = await this.api.studio<GroupSheet>(this.session(),this.batch(),this.path,'PUT',attempt);
      if (this.disposed) return;
      this.base = attempt.snapshot;
      this.revision = result.revision;
      this.attempt = undefined;
      this.dirty.set(this.epoch !== attempt.epoch);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 409) stale = true;
      else this.handleError(error);
      if (status === 409 || status === 400 || status === 413) this.attempt = undefined;
    } finally {
      this.saving.set(false);
    }
    if (stale) await this.read();
    else if (this.dirty() && !this.failure()) void this.flush();
  }

  private handleError(error: unknown): void {
    if (this.disposed) return;
    const status = (error as { status?: number }).status;
    if (status === 403 || status === 404) {
      this.disposed = true;
      this.ended.emit();
    } else this.failure.set(status === 400 || status === 413 ? 'This sheet is too large. Undo an edit to reduce its size.' :
      'Updates paused. Check your connection and retry.');
  }

  ngOnDestroy(): void {
    this.disposed = true;
    window.clearInterval(this.ticker);
    window.clearTimeout(this.debounce);
  }
}
