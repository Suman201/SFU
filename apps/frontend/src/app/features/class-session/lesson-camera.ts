import { ChangeDetectionStrategy, Component, ElementRef, inject, input, model, output, signal } from '@angular/core';
import { MediaStreamDirective } from '../../shared/media-stream/media-stream.directive';
import { UiIcon } from '../../shared/ui-icon/ui-icon';

@Component({
  selector: 'sfu-lesson-camera',
  imports: [MediaStreamDirective, UiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './lesson-camera.scss',
  host: {
    '[attr.data-corner]': 'position()',
    '[class.minimized]': '!visible()',
    '(wheel)': '$event.stopPropagation()',
    '(contextmenu)': '$event.stopPropagation()',
    '(keydown)': 'onKey($event)'
  },
  template: `
    @if (visible()) {
      <video [attr.aria-label]="label()" [class.self]="local()" autoplay playsinline [muted]="true"
        [sfuMediaStream]="stream()" (playbackBlocked)="blocked.emit($event)"></video>
      <button class="move" type="button" aria-label="Move camera preview" title="Drag or select to move · Arrow keys"
        (pointerdown)="start($event)" (pointerup)="drop($event)" (pointercancel)="origin = null"
        (click)="cycle($event)">
        <span>{{ stream() ? label() : 'Connecting…' }}</span>
      </button>
      <button class="hide" type="button" [title]="local() ? 'Hide your preview only. Your camera stays live.' : 'Hide teacher camera'"
        aria-label="Hide camera preview" (click)="toggle()"><sfu-ui-icon name="close" /></button>
    } @else {
      <button class="restore" type="button" aria-label="Show camera preview" title="Show camera preview"
        (click)="toggle()"><sfu-ui-icon name="video" /></button>
    }
  `
})
export class LessonCamera {
  readonly stream = input.required<MediaStream | null>();
  readonly local = input(false);
  readonly label = input('Teacher');
  readonly visible = model(true);
  readonly blocked = output<unknown>();
  readonly position = signal('bottom-left');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected origin: { x: number; y: number } | null = null;
  private dragged = false;

  protected toggle(): void {
    this.visible.update(value => !value);
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLButtonElement>('.restore, .move')?.focus({preventScroll: true}));
  }

  protected start(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    this.dragged = false;
    this.origin = { x: event.clientX, y: event.clientY };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected drop(event: PointerEvent): void {
    if (!event.isPrimary || !this.origin) return;
    const moved = Math.hypot(event.clientX - this.origin.x, event.clientY - this.origin.y);
    this.origin = null;
    const area = this.host.nativeElement.parentElement?.getBoundingClientRect();
    if (!area || moved < 8) return;
    this.dragged = true;
    this.position.set((event.clientY < area.top + area.height / 2 ? 'top-' : 'bottom-') +
      (event.clientX < area.left + area.width / 2 ? 'left' : 'right'));
  }

  protected cycle(event: MouseEvent): void {
    if (event.detail && this.dragged) return;
    const stops = ['bottom-left', 'top-left', 'top-right', 'bottom-right'];
    this.position.set(stops[(stops.indexOf(this.position()) + 1) % stops.length]!);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') return;
    event.stopPropagation();
    if (!this.visible() || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    const [row, col] = this.position().split('-');
    this.position.set((event.key === 'ArrowUp' ? 'top' : event.key === 'ArrowDown' ? 'bottom' : row) + '-' +
      (event.key === 'ArrowLeft' ? 'left' : event.key === 'ArrowRight' ? 'right' : col));
  }
}
