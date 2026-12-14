import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface SettingsSection { id: string; label: string; description?: string; }

@Component({
  selector: 'sfu-section-navigation',
  standalone: true,
  template: `
    <label class="mobile-section">{{ label() }}
      <select (change)="activeChange.emit($any($event.target).value)">
        @for (item of items(); track item.id) { <option [value]="item.id" [selected]="active() === item.id">{{ item.label }}</option> }
      </select>
    </label>
    <nav [attr.aria-label]="label()" role="tablist" aria-orientation="vertical" (keydown)="navigate($event)">
      @for (item of items(); track item.id) {
        <button type="button" role="tab" [id]="prefix() + '-tab-' + item.id"
          [attr.aria-controls]="prefix() + '-panel-' + item.id" [attr.aria-selected]="active() === item.id"
          [tabIndex]="active() === item.id ? 0 : -1" (click)="activeChange.emit(item.id)">
          <span>{{ item.label }}</span>@if (item.description) { <small>{{ item.description }}</small> }
        </button>
      }
    </nav>
  `,
  styleUrl: './section-navigation.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionNavigation {
  readonly items = input.required<readonly SettingsSection[]>();
  readonly active = input.required<string>();
  readonly prefix = input.required<string>();
  readonly label = input('Settings section');
  readonly activeChange = output<string>();
  protected navigate(event: KeyboardEvent): void {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role=tab]'));
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    event.preventDefault();
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    this.activeChange.emit(this.items()[index]!.id);
    buttons[index]!.focus();
  }
}
