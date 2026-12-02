import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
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
import { ClassNotices } from '../class-notices';
import { TutorNotices } from '../tutor-notices/tutor-notices';
import { UiIcon } from '../ui-icon/ui-icon';
import { isDialogBackdropClick } from '../confirm-dialog/dialog-backdrop';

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
    ClassNotices,
    TutorNotices,
    UiIcon,
  ],
  templateUrl: './workspace-navigation.html',
  styleUrl: './workspace-navigation.scss',
})
export class WorkspaceNavigation {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  private readonly menu = viewChild<ElementRef<HTMLButtonElement>>('menu');
  protected readonly open = signal(false);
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
                label: 'Lesson offers',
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
              { label: 'Find a teacher', path: '/teachers', icon: 'search' },
              {
                label: 'Explore classes',
                path: '/student/explore',
                icon: 'search',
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
