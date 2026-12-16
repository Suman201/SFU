import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { studyFields, type StudyDraft } from './board-study';

@Component({
  selector: 'sfu-board-review',
  imports: [],
  templateUrl: './board-review.html',
  styleUrl: './board-review.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BoardReview implements AfterViewInit {
  readonly draft = input.required<StudyDraft>();
  readonly slideCount = input.required<number>();
  readonly canShare = input(false);
  readonly changed = input(false);
  readonly busy = input(false);
  readonly notice = input('');
  readonly error = input('');
  readonly closed = output<void>();
  readonly save = output<{ draft: StudyDraft; share: boolean }>();
  readonly refresh = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly fields = studyFields;
  protected readonly confirming = signal(false);
  protected readonly edits = signal<Partial<StudyDraft>>({});

  ngAfterViewInit(): void { this.dialog().nativeElement.showModal(); }

  protected update(key: keyof StudyDraft, text: string): void {
    this.edits.update(previous => ({ ...previous, [key]: text }));
    this.confirming.set(false);
  }

  protected submit(share: boolean): void {
    if (this.busy() || this.changed()) return;
    if (share && !this.confirming()) { this.confirming.set(true); return; }
    this.confirming.set(false);
    this.save.emit({ draft: { ...this.draft(), ...this.edits() }, share });
  }
}
