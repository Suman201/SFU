import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'sfu-finance-tabs',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive],
  template: `
    <label class="finance-section">Finance section<select [ngModel]="activePath()" (ngModelChange)="openSection($event)">
      @for (tab of tabs; track tab.path) { <option [value]="tab.path">{{ tab.label }}</option> }
    </select></label>
    <nav class="view-tabs" aria-label="Finance sections">
      @for (tab of tabs; track tab.path) {
        <a [routerLink]="tab.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: tab.exact }" ariaCurrentWhenActive="page">{{ tab.label }}</a>
      }
    </nav>
  `,
  styleUrl: './finance.scss',
  styles: [`.finance-section { display: none; } @media(max-width:700px) { .finance-section { display: grid; gap: 6px; font-size: 14px; color: var(--muted); } .finance-section select { min-height: 44px; padding: 10px 12px; border: 1px solid var(--field-border); border-radius: 6px; background: var(--field); color: var(--text); font: inherit; font-size: 16px; } :host .view-tabs { display: none; } }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanceTabs {
  private readonly router = inject(Router);
  private readonly currentUrl = toSignal(this.router.events.pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), map(event => event.urlAfterRedirects)), {initialValue: this.router.url});
  protected readonly activePath = computed(() => {
    const url = this.currentUrl().split(/[?#]/)[0]!;
    return this.tabs.find(tab => tab.exact ? tab.path === url : url === tab.path || url.startsWith(tab.path + '/'))?.path ?? '/finance';
  });
  protected openSection(path: string): void { if(this.tabs.some(tab => tab.path === path)) void this.router.navigateByUrl(path); }

  protected readonly tabs = [
    { label: 'Booking collections', path: '/finance', exact: true },
    { label: 'Payment overview', path: '/finance/overview', exact: true },
    { label: 'Class payments', path: '/finance/payments', exact: false },
    { label: 'Payouts', path: '/finance/payouts', exact: false },
    { label: 'Refunds & disputes', path: '/finance/refunds', exact: false },
    { label: 'Teacher earnings', path: '/finance/teachers', exact: false },
    { label: 'Ledger & reconciliation', path: '/finance/ledger', exact: false },
    { label: 'Settings', path: '/finance/settings', exact: false },
  ];
}
