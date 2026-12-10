import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender,
  computed, inject, output, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { UiIcon } from '../ui-icon/ui-icon';

let nextMenuId = 0;

@Component({
  selector: 'sfu-account-menu',
  standalone: true,
  imports: [RouterLink, UiIcon],
  templateUrl: './account-menu.html',
  styleUrl: './account-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountMenu {
  readonly navigated = output<void>();
  protected readonly auth = inject(AuthService);
  protected readonly menuId = `account-menu-${++nextMenuId}`;
  protected readonly open = signal(false);
  protected readonly initials = computed(() => {
    const words = this.auth.user()?.name.trim().split(/\s+/).filter(Boolean) ?? [];
    const first = words[0] ?? '';
    const last = words.at(-1) ?? '';
    return (words.length > 1 ? first.charAt(0) + last.charAt(0) : first.slice(0, 2)).toLocaleUpperCase();
  });
  protected readonly profilePath = computed(() => `/${this.auth.role() === 'teacher' ? 'teacher' : 'student'}/profile`);
  private readonly router = inject(Router);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private pendingIndex = 0;

  constructor() {
    const destroy = inject(DestroyRef);
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationStart) this.close();
    });
    afterNextRender(() => {
      const view = this.trigger()?.nativeElement.ownerDocument.defaultView;
      if (!view) return;
      const reposition = () => { if (this.open()) this.position(); };
      view.addEventListener('resize', reposition);
      view.visualViewport?.addEventListener('resize', reposition);
      view.document.addEventListener('scroll', reposition, true);
      destroy.onDestroy(() => {
        view.removeEventListener('resize', reposition);
        view.visualViewport?.removeEventListener('resize', reposition);
        view.document.removeEventListener('scroll', reposition, true);
      });
    });
  }

  protected beforeToggle(event: Event): void {
    if (event.target !== this.panel()?.nativeElement) return;
    const opening = (event as ToggleEvent).newState === 'open';
    this.open.set(opening);
    if (opening) this.position();
  }

  protected toggled(event: Event): void {
    if (event.target !== this.panel()?.nativeElement) return;
    if ((event as ToggleEvent).newState === 'open') {
      const items = this.items();
      items[this.pendingIndex < 0 ? items.length - 1 : 0]?.focus();
    }
    this.pendingIndex = 0;
  }

  protected triggerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    this.pendingIndex = event.key === 'ArrowUp' ? -1 : 0;
    if (!this.open()) this.trigger()?.nativeElement.click();
    else {
      const items = this.items();
      items[this.pendingIndex < 0 ? items.length - 1 : 0]?.focus();
    }
  }

  protected menuKeydown(event: KeyboardEvent): void {
    const items = this.items();
    const index = items.indexOf(event.target as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
    } else if (event.key === 'Tab') {
      this.close(true);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      items[next]?.focus();
    } else if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey && event.key !== ' ') {
      const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)];
      const match = ordered.find(item => item.textContent?.trim().toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase()));
      if (match) { event.preventDefault(); match.focus(); }
    }
  }

  protected navigate(): void {
    this.close();
    this.navigated.emit();
  }

  protected logout(): void {
    const role = this.auth.role() ?? 'student';
    this.navigate();
    this.auth.logout();
    void this.router.navigate([`/${role}/login`]);
  }

  private close(restoreFocus = false): void {
    const panel = this.panel()?.nativeElement;
    if (panel?.matches(':popover-open')) panel.hidePopover();
    this.open.set(false);
    if (restoreFocus) this.trigger()?.nativeElement.focus();
  }

  private items(): HTMLElement[] {
    return Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  private position(): void {
    const trigger = this.trigger()?.nativeElement;
    const panel = this.panel()?.nativeElement;
    const view = trigger?.ownerDocument.defaultView;
    if (!trigger || !panel || !view) return;
    const bounds = trigger.getBoundingClientRect();
    const viewport = view.visualViewport;
    const width = viewport?.width ?? view.innerWidth;
    const height = viewport?.height ?? view.innerHeight;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const panelWidth = Math.min(272, width - 24);
    const below = top + height - bounds.bottom - 20;
    const above = bounds.top - top - 20;
    const aboveTrigger = below < 260 && above > below;
    Object.assign(panel.style, {
      width: `${panelWidth}px`,
      maxHeight: `${Math.max(0, aboveTrigger ? above : below)}px`,
      top: aboveTrigger ? 'auto' : `${bounds.bottom + 8}px`,
      bottom: aboveTrigger ? `${view.innerHeight - bounds.top + 8}px` : 'auto',
      left: `${Math.max(left + 12, Math.min(bounds.right - panelWidth, left + width - panelWidth - 12))}px`,
    });
  }
}
