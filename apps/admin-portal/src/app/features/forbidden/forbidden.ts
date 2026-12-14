import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'sfu-admin-forbidden',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="state-page">
      <section>
        <p class="eyebrow">Access limited</p>
        <h1>
          {{
            signedIn()
              ? 'Access to this page is limited'
              : 'Admin access required'
          }}
        </h1>
        <p>
          {{
            signedIn()
              ? 'Your account is signed in, but your assigned access role does not include this page. Ask a super administrator to review your permissions.'
              : 'Sign in with an administrator account to use this workspace.'
          }}
        </p>
        @if (landingPath(); as path) {
          <a class="primary" [routerLink]="path">Return to your workspace</a>
        }
        @if (signedIn()) {
          <button
            type="button"
            [class.primary]="!landingPath()"
            (click)="logout()"
          >
            Use another account
          </button>
        }
        @if (!signedIn()) {
          <a class="primary" routerLink="/login">Back to login</a>
        }
      </section>
    </main>
  `,
  styles: [
    `
      .state-page {
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: var(--bg);
      }

      section {
        width: min(100%, 440px);
        display: grid;
        gap: 12px;
        padding: 26px;
        border: 1px solid var(--line);
        border-radius: 8px;
        background: var(--panel-elevated);
        box-shadow: var(--shadow-md);
      }

      h1,
      p {
        margin: 0;
      }

      h1 {
        color: var(--text);
      }

      p {
        color: var(--muted);
      }

      .eyebrow {
        color: var(--rose-ink);
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      button,
      a {
        width: fit-content;
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        border-radius: 10px;
        font-weight: 600;
      }

      button.primary,
      a.primary {
        border: 0;
        padding: 0 14px;
        color: var(--on-action);
        background: var(--action);
        cursor: pointer;
      }
      a.primary {
        text-decoration: none;
      }
      button:not(.primary) {
        border: 1px solid var(--line);
        padding: 0 14px;
        color: var(--text);
        background: var(--panel);
        cursor: pointer;
      }

      a {
        color: var(--green-ink);
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AdminForbidden {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly signedIn = computed(() =>
    this.auth.hasAdminAccess(this.auth.user()),
  );
  protected readonly landingPath = computed(() => {
    const path = this.auth.redirectPath();
    return this.signedIn() && path !== '/forbidden' ? path : null;
  });

  protected logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
