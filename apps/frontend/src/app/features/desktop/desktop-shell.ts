import { UiIcon } from '../../shared/ui-icon/ui-icon';
import { ClassNotices } from '../../shared/class-notices';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { BrandLogo } from '../../shared/brand-mark/brand-logo';
import { DesktopService } from './desktop.service';

@Component({
  selector: 'sfu-desktop-shell', standalone: true, imports: [RouterLink, RouterLinkActive, RouterOutlet, BrandLogo, ClassNotices, UiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush, styleUrl: './desktop.scss',
  template: `
    <div class="desktop-shell">
      <a class="skip-link" href="#main-content">Skip to content</a>
      <header class="desktop-header">
        <a class="brand" routerLink="/desktop/upcoming"><sfu-brand-logo [tagline]="false" /></a>
        <nav aria-label="Main navigation">
          <a routerLink="/desktop/upcoming" routerLinkActive="active" ariaCurrentWhenActive="page"><sfu-ui-icon name="clock" />Upcoming classes</a>
          @if(auth.role()==='student'){<a routerLink="/desktop/batches" routerLinkActive="active" ariaCurrentWhenActive="page"><sfu-ui-icon name="explore" />Explore classes</a>}
          <a routerLink="/desktop/calendar" routerLinkActive="active" ariaCurrentWhenActive="page"><sfu-ui-icon name="calendar" />Calendar</a>
          <a routerLink="/desktop/recordings" routerLinkActive="active" ariaCurrentWhenActive="page"><sfu-ui-icon name="video" />Recordings</a>
        </nav>
        <div class="account"><sfu-class-notices [compact]="true" /><span>{{ auth.user()?.name }}</span><a class="settings-link" routerLink="/desktop/settings" routerLinkActive="active" ariaCurrentWhenActive="page" aria-label="Settings" title="Settings"><sfu-ui-icon name="settings" /><span>Settings</span></a><button class="quiet" aria-label="Sign out" title="Sign out" (click)="desktop.logout()"><sfu-ui-icon name="logout" /><span>Sign out</span></button></div>
      </header>
      @if (desktop.notice()) { <div class="notice" role="status">{{ desktop.notice() }} <button class="quiet" (click)="desktop.notice.set('')" aria-label="Dismiss notice">Dismiss</button></div> }
      @if (desktop.lessonRecording.pending()) { <div class="notice" role="status"><span>{{ desktop.lessonRecording.notice() || 'A saved lesson recording is waiting to upload.' }}</span><a routerLink="/desktop/settings">View status</a></div> }
      <main class="desktop-main" id="main-content" tabindex="-1"><router-outlet /></main>
      <footer class="desktop-footer"><span>{{ desktop.version() }}</span><button class="quiet" (click)="desktop.website()">Open website</button></footer>
    </div>
  `
})
export class DesktopShell {
  protected readonly auth = inject(AuthService);
  protected readonly desktop = inject(DesktopService);
  constructor() { void this.desktop.initialize(); }
}
