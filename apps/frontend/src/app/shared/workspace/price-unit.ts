import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'sfu-price-unit',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (currency()) {
      <strong>Pricing currency · {{ currency() }}</strong>
    } @else {
      <span role="status">{{ message() || 'Loading pricing currency…' }}</span>
    }
    <a routerLink="/account/settings" [queryParams]="{ section: 'pricing' }">Change in Account settings</a>
  `,
  styles: `
    :host { display: grid; align-content: center; gap: 5px; font-size: 14px; color: var(--text); }
    a { color: var(--accent-strong); text-underline-offset: 3px; }
  `,
})
export class PriceUnit {
  readonly currency = input.required<string | null>();
  readonly message = input('');
}
