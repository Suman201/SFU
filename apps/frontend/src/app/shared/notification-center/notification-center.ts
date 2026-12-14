import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, output, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { UiIcon } from '../ui-icon/ui-icon';
import { isDialogBackdropClick } from '../confirm-dialog/dialog-backdrop';
import { NotificationFeed } from './notification-feed';

let nextPanelId = 0;

@Component({
  selector: 'sfu-notification-center',
  standalone: true,
  imports: [RouterLink, UiIcon],
  templateUrl: './notification-center.html',
  styleUrl: './notification-center.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationCenter {
  readonly navigated = output<void>();
  protected readonly feed = inject(NotificationFeed);
  protected readonly panelId = `notification-center-${++nextPanelId}`;
  protected readonly open = signal(false);
  protected readonly filter = signal<'all' | 'unread'>('all');
  protected readonly visibleItems = computed(() => this.feed.items().filter(item => this.filter() === 'all' || !item.read));
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.restoreScroll());
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationStart) this.close(false);
    });
  }

  protected show(): void {
    this.feed.refresh();
    const document = this.drawer()?.nativeElement.ownerDocument;
    const view = document?.defaultView;
    if (document && view) {
      document.documentElement.style.setProperty('--notification-scrollbar-width', `${view.innerWidth - document.documentElement.clientWidth}px`);
    }
    this.filter.set('all');
    this.drawer()?.nativeElement.showModal();
    this.open.set(true);
  }

  protected close(restoreFocus = true): void {
    this.drawer()?.nativeElement.close();
    this.open.set(false);
    this.restoreScroll();
    if (restoreFocus) this.trigger()?.nativeElement.focus();
  }

  protected backdrop(event: MouseEvent): void {
    if (isDialogBackdropClick(event)) this.close();
  }

  protected visit(id: string): void {
    this.feed.markRead(id);
    this.close(false);
    this.navigated.emit();
  }

  protected date(value: string): string {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  }

  private restoreScroll(): void {
    this.drawer()?.nativeElement.ownerDocument.documentElement.style.removeProperty('--notification-scrollbar-width');
  }
}
