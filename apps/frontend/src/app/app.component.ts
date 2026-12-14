import { WorkspaceService } from './shared/workspace/workspace.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ErrorCenter, ErrorCenterComponent } from '@sapiovian/error-ui';
import {
  Component,
  ChangeDetectionStrategy,
  effect,
  inject,
  afterNextRender,
  Injector,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { NavigationEnd, NavigationError, Router, RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { ProfileService } from './core/services/profile.service';
import { ThemeService } from './core/services/theme.service';
import { ConfirmDialogComponent } from './shared/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'sfu-root',
  host: {
    '[class.workspace-mode]': 'workspace.active()',
    '[class.compact-nav]': 'workspace.active() && workspace.sidebarCollapsed()',
  },
  standalone: true,
  imports: [ConfirmDialogComponent, RouterOutlet, ErrorCenterComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (auth.checking()) {
      <main class="auth-loading" aria-live="polite">
        <div>
          <span class="loader" aria-hidden="true"></span>
          <strong>Checking your session</strong>
          <p>Restoring your workspace securely.</p>
        </div>
      </main>
    }
    <router-outlet />
    <sapiovian-error-center />
    <sfu-confirm-dialog />
  `,
  styles: [
    `
      .auth-loading {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--bg) 92%, transparent);
        backdrop-filter: blur(10px);
      }

      .auth-loading > div {
        display: grid;
        gap: 8px;
        justify-items: center;
        padding: 20px;
        border: 1px solid var(--line-soft);
        border-radius: var(--radius);
        background: var(--panel-elevated);
        box-shadow: var(--shadow-md);
      }

      .loader {
        width: 28px;
        height: 28px;
        border: 3px solid color-mix(in srgb, var(--success) 20%, var(--line));
        border-top-color: var(--accent);
        border-radius: 50%;
        animation: auth-spin 800ms linear infinite;
      }

      strong {
        color: var(--text);
      }

      p {
        margin: 0;
        color: var(--muted);
        font-size: 13px;
      }

      @keyframes auth-spin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
export class AppComponent {
  protected readonly workspace = inject(WorkspaceService);
  protected readonly auth = inject(AuthService);
  private readonly profiles = inject(ProfileService);
  private readonly theme = inject(ThemeService);

  constructor() {
    const document = inject(DOCUMENT);
    const injector = inject(Injector);
    const router = inject(Router);
    let previousPath = router.url.split(/[?#]/)[0];
    const errors = inject(ErrorCenter);
    let previousAccount = this.auth.user()?.id ?? null;
    effect(() => {
      const account = this.auth.user()?.id ?? null;
      if (account !== previousAccount) {
        previousAccount = account;
        errors.clear();
      }
    });
    router
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationError)
          errors.capture(event.error, { path: event.url });
        if (event instanceof NavigationEnd) {
          const path = event.urlAfterRedirects.split(/[?#]/)[0];
          const changed = path !== previousPath;
          previousPath = path;
          if (changed && !event.urlAfterRedirects.includes('#')) afterNextRender(() => {
            const main = document.querySelector<HTMLElement>('.workspace-mode main.site-page, .desktop-main main.site-page');
            if (main) { main.tabIndex = -1; main.focus({ preventScroll: true }); }
          }, { injector });
        }
      });
    this.auth.checkSession().subscribe((user) => {
      if (!user) {
        return;
      }
      this.profiles.getMySettings().subscribe({
        next: (settings) => this.theme.setPreference(settings.theme),
        error: () => undefined,
      });
    });
  }
}
