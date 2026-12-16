import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { PAYMENT_CURRENCIES, isCurrencyCode, type CurrencyCode } from '@native-sfu/contracts';
import { CurrencyService } from '../../core/services/currency.service';

interface CurrencyChoice { code: CurrencyCode; name: string; symbol: string; }
let nextCurrencyId = 0;

@Component({
  selector: 'sfu-currency-selector',
  standalone: true,
  templateUrl: './currency-selector.html',
  styleUrl: './currency-selector.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.field-mode]': 'fieldMode()' },
})
export class CurrencySelector {
  protected readonly money = inject(CurrencyService);
  readonly label = input('Display currency');
  readonly value = input<CurrencyCode | undefined>(undefined);
  readonly currencies = input<readonly CurrencyCode[] | undefined>(undefined);
  readonly disabled = input(false);
  readonly valueChange = output<CurrencyCode>();
  protected readonly id = `currency-picker-${++nextCurrencyId}`;
  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly panelTop = signal(0);
  protected readonly panelLeft = signal(0);
  protected readonly panelHeight = signal(360);
  protected readonly panelWidth = signal(320);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLDivElement>>('panel');
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly fieldMode = computed(() => this.value() !== undefined);
  protected readonly activeCode = computed<CurrencyCode>(() => this.fieldMode() ? this.value()! : this.money.currency());
  protected readonly options = computed<CurrencyChoice[]>(() =>
    [...(this.currencies() ?? this.money.currencies)]
      .filter(isCurrencyCode)
      .sort()
      .map(code => ({ code, name: PAYMENT_CURRENCIES[code].name, symbol: PAYMENT_CURRENCIES[code].symbol }))
  );
  protected readonly selected = computed<CurrencyChoice>(() => {
    const code = this.activeCode();
    return this.options().find(option => option.code === code) ?? {
      code,
      name: PAYMENT_CURRENCIES[code].name,
      symbol: PAYMENT_CURRENCIES[code].symbol,
    };
  });
  protected readonly ariaLabel = computed(() => {
    const current = this.selected();
    return `${this.label()}: ${current.symbol !== current.code ? `${current.symbol} ` : ''}${current.code}`;
  });
  protected readonly choices = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    return this.options().filter(option => `${option.code} ${option.name} ${option.symbol}`.toLocaleLowerCase().includes(query));
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.host.ownerDocument.defaultView;
      if (!view) return;
      const reposition = () => {
        if (!this.open()) return;
        this.position();
        this.scrollAfterRender();
      };
      const onScroll = (event: Event) => {
        if (this.open() && !this.panel().nativeElement.contains(event.target as Node)) this.close(false);
      };
      view.addEventListener('resize', reposition);
      view.visualViewport?.addEventListener('resize', reposition);
      this.host.ownerDocument.addEventListener('scroll', onScroll, true);
      destroyRef.onDestroy(() => {
        view.removeEventListener('resize', reposition);
        view.visualViewport?.removeEventListener('resize', reposition);
        this.host.ownerDocument.removeEventListener('scroll', onScroll, true);
      });
    });
  }

  protected beforeToggle(event: Event): void {
    const opening = (event as ToggleEvent).newState === 'open';
    this.open.set(opening);
    if (!opening) return;
    this.query.set('');
    this.active.set(Math.max(0, this.options().findIndex(option => option.code === this.activeCode())));
    this.position();
  }

  protected afterToggle(event: Event): void {
    if ((event as ToggleEvent).newState !== 'open') return;
    this.searchInput().nativeElement.focus({ preventScroll: true });
    this.scrollAfterRender();
  }

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.active.set(0);
    this.panel().nativeElement.querySelector('.currency-options')?.scrollTo({ top: 0 });
    this.scrollAfterRender();
  }

  protected choose(option: CurrencyChoice): void {
    if (this.fieldMode()) this.valueChange.emit(option.code);
    else this.money.select(option.code);
    this.close(true);
  }

  protected close(restoreFocus: boolean): void {
    this.panel().nativeElement.hidePopover();
    this.open.set(false);
    if (restoreFocus) this.trigger().nativeElement.focus({ preventScroll: true });
  }

  protected focusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.panel().nativeElement.contains(next) && next !== this.trigger().nativeElement) this.close(false);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.escape(event);
      return;
    }
    const count = this.choices().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count) this.active.set((this.active() + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
    } else if (!this.query() && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      this.active.set(event.key === 'Home' ? 0 : Math.max(0, count - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = this.choices()[this.active()];
      if (option) this.choose(option);
    } else return;
    this.scrollAfterRender();
  }

  protected escape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  }

  private scrollAfterRender(): void {
    afterNextRender(() => {
      if (!this.open()) return;
      this.position(true);
      const list = this.panel().nativeElement.querySelector<HTMLElement>('.currency-options');
      const option = this.host.ownerDocument.getElementById(`${this.id}-option-${this.active()}`);
      if (!list || !option) return;
      const listBounds = list.getBoundingClientRect();
      const optionBounds = option.getBoundingClientRect();
      if (optionBounds.top < listBounds.top) list.scrollTop += optionBounds.top - listBounds.top;
      else if (optionBounds.bottom > listBounds.bottom) list.scrollTop += optionBounds.bottom - listBounds.bottom;
    }, { injector: this.injector });
  }

  private position(measure = false): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view) return;
    const bounds = this.trigger().nativeElement.getBoundingClientRect();
    const width = Math.min(view.innerWidth, view.visualViewport?.width ?? view.innerWidth);
    const height = Math.min(view.innerHeight, view.visualViewport?.height ?? view.innerHeight);
    const offsetTop = view.visualViewport?.offsetTop ?? 0;
    const offsetLeft = view.visualViewport?.offsetLeft ?? 0;
    const below = height + offsetTop - bounds.bottom - 16;
    const above = bounds.top - offsetTop - 16;
    const aboveTrigger = below < 220 && above > below;
    const available = Math.max(0, aboveTrigger ? above : below);
    // A short landscape menu can leave less than one option between search and
    // the payment hint. Let the popover overlap its trigger in that case.
    const minimumSpace = this.fieldMode() ? 160 : 270;
    const panelHeight = Math.min(360, available >= minimumSpace ? available : Math.max(0, height - 24));
    const actualHeight = measure ? Math.min(panelHeight, this.panel().nativeElement.getBoundingClientRect().height) : panelHeight;
    const panelWidth = Math.min(320, width - 24);
    this.panelHeight.set(panelHeight);
    this.panelWidth.set(panelWidth);
    const preferredLeft = this.fieldMode() ? bounds.left : bounds.right - panelWidth;
    this.panelLeft.set(Math.max(offsetLeft + 12, Math.min(preferredLeft, offsetLeft + width - panelWidth - 12)));
    const top = aboveTrigger ? bounds.top - actualHeight - 8 : bounds.bottom + 8;
    this.panelTop.set(Math.max(offsetTop + 12, Math.min(top, offsetTop + height - actualHeight - 12)));
    // Native popovers enter the top layer before Angular paints style bindings.
    // Commit the same coordinates now so reopening after a resize never flashes off-screen.
    Object.assign(this.panel().nativeElement.style, {
      left: `${this.panelLeft()}px`, top: `${this.panelTop()}px`,
      width: `${panelWidth}px`, maxHeight: `${panelHeight}px`,
    });
  }
}
