import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, Input, Output, computed, effect, forwardRef, inject, input, signal, untracked } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { SearchSelect } from '../../../../frontend/src/app/shared/search-select/search-select';
import { AdminLookupService, type AdminLookupOption, type AdminRecordKind } from '../core/services/admin-lookup.service';

/** Names are displayed locally; API requests and form values retain record IDs. */
@Component({
  selector: 'admin-record-picker', standalone: true, imports: [SearchSelect],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AdminRecordPicker), multi: true }],
  template: `
    <sfu-search-select [label]="label()" [emptyLabel]="emptyLabel()" [options]="choices()" [value]="selectedId()" [selectedName]="selectionLabel()"
      [disabled]="unavailable()" [remote]="true" [loading]="loading()"
      (opened)="search('')" (queryChange)="queueSearch($event)" (valueChange)="choose($event)" />
    @if (!allowed() && selectedId() && !disabled() && !formDisabled()) { <button type="button" (click)="choose('')">Clear selection</button> }
    @if (!allowed()) { <small class="picker-note">Your role cannot search {{ label().toLowerCase() }} records.</small> }
    @if (error()) { <small class="picker-error" role="alert">{{ error() }} <button type="button" (click)="search(lastQuery)">Retry</button></small> }
  `,
  styles: [`:host{display:block;min-width:0;--control-bg:var(--field);--accent-strong:var(--focus);--panel-muted:var(--hover)}.picker-note,.picker-error{display:block;margin-top:.35rem;font-size:12px;line-height:1.4;color:var(--muted)}.picker-error{color:var(--rose-ink)}button{font:inherit;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:.3rem .5rem;min-height:44px}`],
  host: { '(focusout)': 'touch()' }, changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminRecordPicker implements ControlValueAccessor {
  private readonly lookup = inject(AdminLookupService);
  private readonly destroyRef = inject(DestroyRef);
  readonly kind = input.required<AdminRecordKind>();
  readonly label = input.required<string>();
  readonly emptyLabel = input('All');
  readonly disabled = input(false);
  @Input() set value(value: string | null | undefined) { this.writeValue(value); }
  @Output() readonly valueChange = new EventEmitter<string>();
  @Output() readonly optionChange = new EventEmitter<AdminLookupOption | null>();
  protected readonly selectedId = signal('');
  protected readonly formDisabled = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly allowed = computed(() => this.lookup.canSearch(this.kind()));
  protected readonly unavailable = computed(() => this.disabled() || this.formDisabled() || !this.allowed());
  private readonly queryText = signal('');
  private readonly results = signal<AdminLookupOption[]>([]);
  private readonly selectedOption = signal<AdminLookupOption | null>(null);
  protected readonly selectionLabel = computed(() => {
    const option = this.selectedOption();
    return option?.id === this.selectedId() ? (option.sublabel ? `${option.label} · ${option.sublabel}` : option.label) : '';
  });
  protected readonly choices = computed(() => {
    const all = [...this.results(), ...(!this.queryText() && this.selectedOption() ? [this.selectedOption()!] : [])];
    return [...new Map(all.map(option => [option.id, { id: option.id, label: option.sublabel ? `${option.label} · ${option.sublabel}` : option.label }])).values()];
  });
  private readonly queries = new Subject<{ text: string; scope: string }>();
  private request?: Subscription;
  private resolution?: Subscription;
  private sequence = 0;
  private resolvedScope = '';
  protected lastQuery = '';
  private change: (id: string) => void = () => {};
  protected touch: () => void = () => {};

  constructor() {
    this.queries.pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef)).subscribe(query => { if (query.scope === this.lookup.scopeKey()) this.search(query.text); });
    effect(() => {
      this.lookup.scopeKey(); this.kind(); const id = this.selectedId();
      untracked(() => {
        this.sequence++; this.request?.unsubscribe(); this.resolution?.unsubscribe();
        this.results.set([]); this.queryText.set(''); this.error.set(''); this.loading.set(false);
        const scope = this.lookup.scopeKey();
        const retained = this.resolvedScope === scope && this.selectedOption()?.id === id;
        this.resolvedScope = scope;
        if (!retained) this.selectedOption.set(null);
        if (!id || !this.allowed() || retained) return;
        this.resolution = this.lookup.resolve(this.kind(), id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: option => { if (id === this.selectedId() && scope === this.lookup.scopeKey()) this.selectedOption.set(option); },
          error: () => {} // Deleted or inaccessible selections remain clearable without exposing an ID.
        });
      });
    });
  }

  writeValue(value: unknown): void { this.selectedId.set(typeof value === 'string' ? value : ''); }
  registerOnChange(change: (id: string) => void): void { this.change = change; }
  registerOnTouched(touch: () => void): void { this.touch = touch; }
  setDisabledState(disabled: boolean): void { this.formDisabled.set(disabled); }

  protected queueSearch(query: string): void {
    this.queryText.set(query);
    this.sequence++; this.request?.unsubscribe(); this.loading.set(true);
    this.queries.next({ text: query, scope: this.lookup.scopeKey() });
  }

  protected search(query: string): void {
    this.lastQuery = query;
    this.queryText.set(query);
    const sequence = ++this.sequence;
    this.request?.unsubscribe();
    this.error.set('');
    if (!this.allowed()) { this.loading.set(false); return; }
    this.loading.set(true);
    this.request = this.lookup.search(this.kind(), query).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: options => { if (sequence === this.sequence) { this.results.set(options); this.loading.set(false); } },
      error: () => { if (sequence === this.sequence) { this.loading.set(false); this.error.set('Names could not be loaded.'); } }
    });
  }

  protected choose(id: string): void {
    const option = this.results().find(row => row.id === id) ?? (this.selectedOption()?.id === id ? this.selectedOption() : null);
    this.queryText.set('');
    this.selectedOption.set(id ? option : null);
    this.selectedId.set(id); this.change(id); this.touch();
    this.valueChange.emit(id); this.optionChange.emit(id ? option : null);
  }
}
