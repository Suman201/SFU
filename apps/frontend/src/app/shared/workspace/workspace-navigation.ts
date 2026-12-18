import { Releases as ReleaseState } from '../../core/services/releases';
import { DOCUMENT, Location, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { BrandLogo } from '../brand-mark/brand-logo';
import { CurrencySelector } from '../currency-selector/currency-selector';
import { AccountMenu } from '../account-menu/account-menu';
import { NotificationCenter } from '../notification-center/notification-center';
import { UiIcon } from '../ui-icon/ui-icon';
import { isDialogBackdropClick } from '../confirm-dialog/dialog-backdrop';
import { WorkspaceService } from './workspace.service';

type NavItem = {
  label: string;
  path: string;
  icon: UiIcon['name'];
  exact?: boolean;
};
@Component({
  selector: 'sfu-workspace-navigation',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    BrandLogo,
    CurrencySelector,
    AccountMenu,
    NotificationCenter,
    UiIcon,
  ],
  templateUrl: './workspace-navigation.html',
  styleUrl: './workspace-navigation.scss',
})
export class WorkspaceNavigation {
  protected readonly releases = inject(ReleaseState);
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected readonly workspace = inject(WorkspaceService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  private readonly menu = viewChild<ElementRef<HTMLButtonElement>>('menu');
  private readonly tools = viewChild<ElementRef<HTMLElement>>('tools');
  protected readonly mobileTools = signal(false);
  protected readonly open = signal(false);
  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const media = this.document.defaultView?.matchMedia('(max-width: 600px)');
      if (!media) return;
      const sync = () => {
        const panel = this.tools()?.nativeElement;
        if (!media.matches && panel?.matches(':popover-open')) panel.hidePopover();
        this.mobileTools.set(media.matches);
      };
      sync();
      media.addEventListener('change', sync);
      destroy.onDestroy(() => media.removeEventListener('change', sync));
    });
  }
  protected readonly groups = computed<
    Array<{ label: string; items: NavItem[] }>
  >(() => {
    const teacher = this.auth.role() === 'teacher';
    return [
      {
        label: teacher ? 'Teaching' : 'Learning',
        items: teacher
          ? [
              {
                label: 'My teaching',
                path: '/teacher/dashboard',
                icon: 'grid',
              },
              { label: 'Calendar', path: '/calendar', icon: 'calendar' },
              {
                label: 'Lesson bookings',
                path: '/teacher/bookings',
                icon: 'clock',
                exact: true,
              },
              {
                label: 'Lessons & pricing',
                path: '/teacher/bookings/availability',
                icon: 'book',
              },
              { label: 'Library', path: '/class-library', icon: 'folder' },
              { label: 'Insights', path: '/teacher/analytics', icon: 'chart' },
            ]
          : [
              {
                label: 'My learning',
                path: '/student/dashboard',
                icon: 'grid',
              },
              { label: 'Calendar', path: '/calendar', icon: 'calendar' },
              { label: 'My bookings', path: '/bookings', icon: 'clock' },
              {
                label: 'Class history',
                path: '/student/classes/completed',
                icon: 'book',
              },
              { label: 'Progress', path: '/student/progress', icon: 'chart' },
              { label: 'Library', path: '/class-library', icon: 'folder' },
            ],
      },
      {
        label: teacher ? 'Manage' : 'Explore',
        items: teacher
          ? [
              {
                label: 'Earnings & payouts',
                path: '/teacher/earnings',
                icon: 'wallet',
              },
              {
                label: 'Promotions',
                path: '/teacher/promotions',
                icon: 'spark',
              },
              {
                label: 'Teaching profile',
                path: '/teacher/profile',
                icon: 'user',
              },
              {
                label: 'Class settings',
                path: '/teacher/live-settings',
                icon: 'settings',
              },
            ]
          : [
              ...(this.releases.allowed('teacherDiscovery') ? [{ label: 'Find a teacher', path: '/teachers', icon: 'search' as const }] : []),
              {
                label: 'Explore classes',
                path: '/student/explore',
                icon: 'explore',
              },
              { label: 'Learning resources', path: '/resources', icon: 'book' },
            ],
      },
      {
        label: 'Account',
        items: [
          { label: 'Billing', path: '/account/billing', icon: 'wallet' },
          {
            label: 'Account settings',
            path: '/account/settings',
            icon: 'settings',
          },
          ...(!teacher
            ? [
                {
                  label: 'My profile',
                  path: '/student/profile',
                  icon: 'user' as const,
                },
              ]
            : []),
          {
            label: 'Support',
            path: teacher ? '/teacher/support' : '/student/support',
            icon: 'help',
          },
        ],
      },
    ];
  });
  protected showMenu(): void {
    this.drawer()?.nativeElement.showModal();
    this.open.set(true);
  }
  protected back(): void {
    const state = this.location.getState() as { navigationId?: number };
    if ((state.navigationId ?? 0) > 1) this.location.back();
    else {
      const dashboard = this.auth.role() === 'teacher' ? '/teacher/dashboard' : '/student/dashboard';
      void this.router.navigateByUrl(this.router.url.split(/[?#]/)[0] === dashboard ? '/' : dashboard);
    }
  }
  protected closeMenu(restoreFocus = true): void {
    this.drawer()?.nativeElement.close();
    this.open.set(false);
    if (restoreFocus) this.menu()?.nativeElement.focus();
  }
  protected backdrop(event: MouseEvent): void {
    if (isDialogBackdropClick(event)) this.closeMenu();
  }
  protected skip(event: Event): void {
    event.preventDefault();
    const main = this.document.querySelector(
      'main:not(.auth-loading)',
    ) as HTMLElement | null;
    if (main) {
      main.tabIndex = -1;
      main.focus();
      main.scrollIntoView({ block: 'start' });
    }
  }
  protected logout(): void {
    const role = this.auth.role();
    this.closeMenu(false);
    this.auth.logout();
    void this.router.navigate(['/' + role + '/login']);
  }
}
