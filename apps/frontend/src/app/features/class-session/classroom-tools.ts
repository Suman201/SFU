import { afterNextRender, ChangeDetectionStrategy, Component, contentChild, ElementRef, HostListener, inject, Injector, input, signal, viewChild } from '@angular/core';
import { UiIcon } from '../../shared/ui-icon/ui-icon';
import { SessionChat } from './session-chat/session-chat';

const titles = {
  chat: 'Class chat',
  participants: 'Participants',
  materials: 'Class materials',
  history: 'Board history',
  settings: 'Class settings'
};
type Panel = keyof typeof titles;

/** Panels share one layer above the stage. Hiding a panel preserves live subscriptions and draft uploads. */
@Component({
  selector: 'sfu-classroom-tools',
  standalone: true,
  imports: [UiIcon],
  templateUrl: './classroom-tools.html',
  styleUrl: './classroom-tools.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClassroomTools {
  readonly lesson = input.required<string>();
  readonly live = input(false);
  readonly recording = input('');
  readonly teacher = input(false);
  readonly participants = input(0);
  readonly requests = input(0);
  readonly saveFailed = input(false);
  readonly settingsAlert = input(false);
  readonly active = signal<Panel | null>(null);
  protected readonly titles = titles;
  protected readonly chat = contentChild(SessionChat);
  private readonly drawer = viewChild.required<ElementRef<HTMLElement>>('drawer');
  private readonly element = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private trigger?: HTMLElement;

  protected toggle(panel: Panel, event: Event): void {
    if (this.active() === panel) return this.close();
    this.trigger = event.currentTarget as HTMLElement;
    this.active.set(panel);
    afterNextRender(() => {
      if (this.active() === panel) this.drawer().nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  close(restoreFocus = true): void {
    if (!this.active()) return;
    this.active.set(null);
    if (restoreFocus) this.trigger?.focus({ preventScroll: true });
    this.trigger = undefined;
  }

  @HostListener('document:pointerdown', ['$event'])
  protected outside(event: PointerEvent): void {
    if (this.active() && !event.composedPath().includes(this.element.nativeElement)) this.close(false);
  }

  @HostListener('document:keydown.escape', ['$event'])
  protected escape(event: Event): void {
    if (this.active() && !event.defaultPrevented && !(event.target as Element)?.closest?.('dialog[open], [aria-modal="true"]')) {
      this.close();
    }
  }
}
