import { Component, DestroyRef, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';

let nextId = 0;

// Keep projected controls in their original form. The top layer avoids clipping
// in scrollable tables, and nested pickers keep their native dismissal order.
@Component({
  selector: 'sfu-filter-popover',
  standalone: true,
  template: `
    <button #trigger class="filter-trigger" type="button" [attr.popovertarget]="panelId" aria-haspopup="dialog"
      [attr.aria-controls]="panelId" [attr.aria-expanded]="open()" [attr.aria-label]="label()">
      <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
        <path d="M2 6h3m4 0h9M2 14h9m4 0h3"/><circle cx="7" cy="6" r="2"/><circle cx="13" cy="14" r="2"/>
      </svg>
      <span>{{ label() }}</span>
      @if (badge()) { <span class="applied" aria-hidden="true">{{ badge() }}</span> }
    </button>
    @for (chip of chips(); track chip.label) {
      <button type="button" class="active-chip" [disabled]="busy()" [title]="chip.label + ': ' + chip.value"
        [attr.aria-label]="'Remove ' + chip.label + ' filter: ' + chip.value" (click)="clear(chip.label)">
        <span>{{ chip.label }} · {{ chip.value }}</span><span aria-hidden="true">×</span>
      </button>
    }
    <div #panel class="filter-panel" [id]="panelId" popover="auto" role="dialog" [attr.aria-label]="label()"
      (beforetoggle)="beforeToggle($event)">
      <div class="filter-head">
        <strong>Refine results</strong>
        <button class="close-filters" type="button" aria-label="Close filters" (click)="close()">
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <ng-content />
      @if (submitParent() || values()) {
        <footer>
          @if (chips().length) {
            <button type="button" (click)="clear('')" [disabled]="busy()">Reset filters</button>
          }
          @if (submitParent()) {
            <button type="button" class="apply" [disabled]="busy()" (click)="apply()">Apply filters</button>
          } @else {
            <button type="button" class="apply" (click)="close()">Done</button>
          }
        </footer>
      }
    </div>
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
    button:disabled { cursor: wait; opacity: .65; }
    button.active-chip {
      min-width: 0; max-width: 100%; min-height: 34px; padding: 4px 9px;
      color: var(--ui-action-strong); background: var(--ui-action-soft); font-size: 13px;
    }
    .active-chip span:first-child { max-width: 30ch; overflow: hidden; text-overflow: ellipsis; }
    .active-chip span:last-child { font-size: 18px; line-height: 1; }
    button {
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      min-height: 40px; padding: 6px 12px; border-radius: 8px; cursor: pointer;
      color: var(--ui-text); background: var(--ui-surface); border: 1px solid var(--ui-line);
      font: inherit; font-weight: 600; font-size: 14px; white-space: nowrap;
    }
    button:hover, .filter-trigger[aria-expanded="true"] { color: var(--ui-action-strong); background: var(--ui-hover); }
    button:focus-visible { outline: 2px solid var(--ui-action); outline-offset: 2px; }
    .applied { border-radius: 10px; padding: 1px 6px; background: var(--ui-action-soft); color: var(--ui-action-strong); font-size: 12px; }
    .filter-panel {
      position: fixed; inset: auto; margin: 0; box-sizing: border-box; overflow: auto;
      overscroll-behavior: contain; width: min(460px, 100vw - 20px);
      max-height: calc(100dvh - 24px); border: 1px solid var(--ui-line);
      border-radius: 12px; padding: 0 14px 14px; color: var(--ui-text);
      background: var(--ui-surface); box-shadow: 0 12px 36px rgb(12 39 45 / 18%);
    }
    .filter-head, footer {
      display: flex; align-items: center; justify-content: space-between;
      padding-block: 6px; background: var(--ui-surface);
    }
    .filter-head { font-size: 15px; margin-bottom: 4px; border-bottom: 1px solid var(--ui-line-soft); }
    button.close-filters {
      min-width: 40px; min-height: 40px; padding: 0; border: 0; color: inherit;
      font-size: 22px; line-height: 1; font-weight: 400;
    }
    footer { justify-content: flex-end; gap: 8px; flex-wrap: wrap; padding: 12px 0 0; }
    @media (min-height: 580px) {
      .filter-panel { scroll-padding-block: 60px 70px; }
      .filter-head { position: sticky; top: 0; z-index: 2; }
      .filter-panel:has(> footer) { padding-bottom: 0; }
      footer { position: sticky; bottom: 0; z-index: 1; padding-bottom: 14px; }
    }
    .apply { background: var(--ui-action); color: var(--ui-on-action); border-color: transparent; }
    .apply:hover { background: var(--ui-action-hover); color: var(--ui-on-action); }
    @media (max-width: 640px) { button, button.active-chip { min-height: 44px; } }
  `
})
export class FilterPopover {
  readonly label = input('More filters');
  readonly count = input(0);
  // Existing list pages supply their own applied-filter bar. Smaller lists
  // can provide display values here, keeping IDs out of the chip labels.
  readonly values = input<Record<string, string | null | undefined>>();
  readonly removeFilter = output<string>();
  readonly busy = input(false);
  protected readonly chips = computed(() => Object.entries(this.values() ?? {})
    .flatMap(([label, raw]) => {
      const value = raw?.trim().replaceAll('_', ' ');
      return value ? [{ label, value }] : [];
    }));
  protected readonly badge = computed(() => this.count() || this.chips().length);
  readonly submitParent = input(false);
  protected readonly open = signal(false);
  protected readonly panelId = 'sfu-filters-' + ++nextId;
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  private events?: AbortController;
  private frame?: number;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearPositioning());
  }

  protected beforeToggle(event: Event): void {
    this.clearPositioning();
    const panel = this.panel().nativeElement;
    // Toggle events can be coalesced on rapid dismissal and reopening.
    // Wait for layout, then position before the first visible frame.
    panel.style.visibility = 'hidden';
    if ((event as ToggleEvent).newState !== 'open') return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      if (!panel.matches(':popover-open')) return;
      this.position();
      panel.style.visibility = 'visible';
      this.open.set(true);
      this.events = new AbortController();
      const { signal } = this.events;
      window.addEventListener('resize', () => this.position(), { signal });
      window.addEventListener('scroll', event => {
        if (!panel.contains(event.target as Node)) this.position();
      }, { capture: true, passive: true, signal });
      this.trigger().nativeElement.form?.addEventListener('submit', () => this.close(), { signal });
      panel.querySelector<HTMLElement>('input:not(:disabled, [type=hidden]), select:not(:disabled), [role=combobox]:not(:disabled)')?.focus({ preventScroll: true });
    });
  }

  private clearPositioning(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.events?.abort();
    this.open.set(false);
  }

  private position(): void {
    const anchor = this.trigger().nativeElement.getBoundingClientRect();
    const panel = this.panel().nativeElement;
    const edge = 10;
    const below = window.innerHeight - anchor.bottom - edge - 6;
    const above = anchor.top - edge - 6;
    const flip = below < panel.scrollHeight && above > below;
    // A long list can extend past its trigger on a short viewport. Use all
    // the available space before requiring a second scroll inside the panel.
    panel.style.maxHeight = Math.max(0, window.innerHeight - edge * 2) + 'px';
    const x = Math.min(anchor.left, window.innerWidth - panel.offsetWidth - edge);
    const y = flip ? anchor.top - panel.offsetHeight - 6 : anchor.bottom + 6;
    panel.style.left = Math.max(edge, x) + 'px';
    panel.style.top = Math.max(edge, Math.min(y, window.innerHeight - panel.offsetHeight - edge)) + 'px';
  }

  close(): void {
    this.panel().nativeElement.hidePopover();
    this.trigger().nativeElement.focus({ preventScroll: true });
  }

  protected clear(label: string): void {
    if (this.busy()) return;
    this.removeFilter.emit(label);
    this.close();
  }

  protected apply(): void {
    const form = this.trigger().nativeElement.form;
    if (!form || this.busy() || !form.reportValidity()) return;
    form.requestSubmit();
  }
}
