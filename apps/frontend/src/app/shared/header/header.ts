import { Releases as ReleaseState } from '../../core/services/releases';
import { WorkspaceService } from '../workspace/workspace.service';
import { WorkspaceNavigation } from '../workspace/workspace-navigation';
import { CurrencySelector } from '../currency-selector/currency-selector';
import { AccountMenu } from '../account-menu/account-menu';
import { NotificationCenter } from '../notification-center/notification-center';
import { BrandLogo } from '../brand-mark/brand-logo';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';

@Component({
  selector: 'sfu-header',
  host: {
    '[class.in-workspace]': 'workspace.active()',
    '[class.editorial]': "appearance() === 'editorial'",
  },
  standalone: true,
  imports: [WorkspaceNavigation, CurrencySelector, BrandLogo, AccountMenu, NotificationCenter, RouterLink, RouterLinkActive],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class Header {
  protected readonly releases = inject(ReleaseState);
  readonly appearance = input<'default' | 'editorial'>('editorial');
  protected readonly workspace = inject(WorkspaceService);
  private readonly menuButton =
    viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  protected readonly menuOpen = signal(false);
  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    // Safari does not focus buttons on pointer activation. Keep Escape and
    // subsequent keyboard navigation inside the navigation that was opened.
    this.menuButton()?.nativeElement.focus({ preventScroll: true });
  }
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
  protected escapeMenu(): void {
    if (!this.menuOpen()) return;
    this.closeMenu();
    this.menuButton()?.nativeElement.focus();
  }

  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected toggleTheme(): void {
    this.theme.toggle();
  }
}
