import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';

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
  readonly hideLabel = input(false);
  readonly allowEmpty = input(true);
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
  private readonly list = viewChild<ElementRef<HTMLDivElement>>('list');
  private readonly destroyRef = inject(DestroyRef);
  protected readonly selectedLabel = computed(() => this.options().find((option) => option.id === this.value())?.label ?? (this.value() ? this.selectedName() || 'Selection unavailable' : ''));
  protected readonly choices = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const empty = this.allowEmpty() ? [{ id: '', label: this.emptyLabel() }] : [];
    if (this.remote()) return this.loading() ? [] : [...(query ? [] : empty), ...this.options()];
    return [...empty, ...this.options()].filter((option) => !query || option.label.toLocaleLowerCase().includes(query));
  });

  constructor() {
    effect(() => { this.value(); untracked(() => this.close()); });
    effect(() => { this.options(); untracked(() => { this.active.set(-1); if (!this.remote()) this.close(); }); });
    effect(() => { if (this.disabled()) untracked(() => this.close()); });
    afterNextRender(() => {
      const view = this.control()?.nativeElement.ownerDocument.defaultView;
      if (!view) return;
      const reposition = () => { if (this.open()) this.position(); };
      const onScroll = (event: Event) => {
        const target = event.target as Node;
        if (this.open() && !this.list()?.nativeElement.contains(target) && target !== this.control()?.nativeElement) {
          const bounds = this.control()?.nativeElement.getBoundingClientRect();
          if (bounds && (bounds.bottom <= 0 || bounds.top >= view.innerHeight)) this.close();
          else this.position();
        }
      };
      view.addEventListener('resize', reposition);
      view.visualViewport?.addEventListener('resize', reposition);
      view.document.addEventListener('scroll', onScroll, true);
      this.destroyRef.onDestroy(() => {
        view.removeEventListener('resize', reposition);
        view.visualViewport?.removeEventListener('resize', reposition);
        view.document.removeEventListener('scroll', onScroll, true);
      });
    });
  }

  protected search(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.queryChange.emit(value);
    this.openList();
    this.active.set(-1);
  }

  protected show(): void {
    if (!this.open()) { this.query.set(''); this.active.set(-1); this.openList(); this.opened.emit(); }
  }

  protected toggle(): void {
    if (this.disabled()) return;
    this.query.set('');
    if (this.open()) this.close();
    else { this.openList(); this.opened.emit(); }
    this.active.set(-1);
    this.control()?.nativeElement.focus();
  }

  protected close(): void {
    this.list()?.nativeElement.hidePopover?.();
    this.open.set(false);
    this.query.set('');
    this.active.set(-1);
  }

  protected beforeToggle(event: Event): void {
    if (event.target !== this.list()?.nativeElement) return;
    const opening = (event as ToggleEvent).newState === 'open';
    this.open.set(opening);
    if (!opening) { this.query.set(''); this.active.set(-1); }
  }

  private openList(): void {
    this.position();
    this.list()?.nativeElement.showPopover();
    this.open.set(true);
  }

  private position(): void {
    const control = this.control()?.nativeElement;
    const list = this.list()?.nativeElement;
    const view = control?.ownerDocument.defaultView;
    if (!control || !list || !view) return;
    const bounds = control.getBoundingClientRect();
    const width = view.visualViewport?.width ?? view.innerWidth;
    const height = view.visualViewport?.height ?? view.innerHeight;
    const offsetTop = view.visualViewport?.offsetTop ?? 0;
    const offsetLeft = view.visualViewport?.offsetLeft ?? 0;
    const below = height + offsetTop - bounds.bottom - 18;
    const above = bounds.top - offsetTop - 18;
    const aboveTrigger = below < 180 && above > below;
    const maxHeight = Math.max(0, Math.min(280, aboveTrigger ? above : below));
    const panelWidth = Math.min(Math.max(bounds.width, 260), width - 24);
    Object.assign(list.style, {
      top: aboveTrigger ? 'auto' : `${bounds.bottom + 6}px`,
      bottom: aboveTrigger ? `${view.innerHeight - bounds.top + 6}px` : 'auto',
      left: `${Math.max(offsetLeft + 12, Math.min(bounds.left, offsetLeft + width - panelWidth - 12))}px`,
      width: `${panelWidth}px`, maxHeight: `${maxHeight}px`,
    });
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
      this.openList();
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
