import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, input, output, signal, untracked, viewChild } from '@angular/core';

export interface SearchSelectOption { id: string; label: string; }
let nextId = 0;

/** Editable combobox: typing searches names; only selecting an option changes its ID. */
@Component({
  selector: 'sfu-search-select',
  standalone: true,
  templateUrl: './search-select.html',
  styleUrl: './search-select.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SearchSelect {
  readonly label = input.required<string>();
  readonly options = input<SearchSelectOption[]>([]);
  readonly value = input('');
  readonly emptyLabel = input('All');
  readonly selectedName = input('');
  readonly disabled = input(false);
  readonly remote = input(false);
  readonly loading = input(false);
  readonly queryChange = output<string>();
  readonly opened = output<void>();
  readonly valueChange = output<string>();
  protected readonly controlId = `search-select-${++nextId}`;
  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly active = signal(-1);
  private readonly control = viewChild<ElementRef<HTMLInputElement>>('control');
  protected readonly selectedLabel = computed(() => this.options().find((option) => option.id === this.value())?.label ?? (this.value() ? this.selectedName() || 'Selection unavailable' : ''));
  protected readonly choices = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    if (this.remote()) return this.loading() ? [] : [...(query ? [] : [{ id: '', label: this.emptyLabel() }]), ...this.options()];
    return [{ id: '', label: this.emptyLabel() }, ...this.options()].filter((option) => !query || option.label.toLocaleLowerCase().includes(query));
  });

  constructor() {
    effect(() => { this.value(); untracked(() => this.close()); });
    effect(() => { this.options(); untracked(() => { this.active.set(-1); if (!this.remote()) this.close(); }); });
    effect(() => { if (this.disabled()) untracked(() => this.close()); });
  }

  protected search(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.queryChange.emit(value);
    this.open.set(true);
    this.active.set(-1);
  }

  protected show(): void {
    if (!this.open()) { this.query.set(''); this.open.set(true); this.active.set(-1); this.opened.emit(); }
  }

  protected toggle(): void {
    if (this.disabled()) return;
    this.query.set('');
    this.open.update((open) => !open);
    if (this.open()) this.opened.emit();
    this.active.set(-1);
    this.control()?.nativeElement.focus();
  }

  protected close(): void {
    this.open.set(false);
    this.query.set('');
    this.active.set(-1);
  }

  protected select(option: SearchSelectOption): void {
    this.valueChange.emit(option.id);
    this.close();
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.open()) { event.preventDefault(); event.stopPropagation(); this.close(); }
      return;
    }
    if (event.key === 'Tab') { this.close(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.open()) { this.query.set(''); this.opened.emit(); }
      this.open.set(true);
      const count = this.choices().length;
      if (count) this.active.set(this.active() < 0 ? (event.key === 'ArrowDown' ? 0 : count - 1) : (this.active() + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
    } else if (this.open() && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      const count = this.choices().length;
      this.active.set(count ? (event.key === 'Home' ? 0 : count - 1) : -1);
    } else if (this.open() && event.key === 'Enter') {
      event.preventDefault();
      const option = this.choices()[this.active()] ?? (this.choices().length === 1 ? this.choices()[0] : undefined);
      if (option) this.select(option);
    } else { return; }
    this.control()?.nativeElement.ownerDocument.getElementById(`${this.controlId}-option-${this.active()}`)?.scrollIntoView({ block: 'nearest' });
  }
}
