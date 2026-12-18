import { Directive, DestroyRef, ElementRef, HostListener, afterNextRender, inject } from '@angular/core';
import { WtsDateTimePicker, type WtsDateTimePickerEventDetail } from 'wts-date-time-picker';

/** Keeps native/Angular form contracts; WTS owns the calendar and time selection. */
@Directive({ selector: 'input[sfuDateTime]', standalone: true })
export class DateTimePicker {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private wrapper?: HTMLSpanElement;
  private trigger?: HTMLButtonElement;
  private dialog?: HTMLDivElement;
  private picker?: WtsDateTimePicker;
  private observer?: MutationObserver;
  private calendarObserver?: MutationObserver;
  private dialogEvents?: AbortController;
  private draft = '';

  constructor() {
    afterNextRender(() => this.mount());
    inject(DestroyRef).onDestroy(() => {
      this.observer?.disconnect();
      this.disposeDialog();
      if (this.wrapper?.parentNode) {
        this.wrapper.replaceWith(this.input);
      }
    });
  }

  private label(): string {
    const labelledBy = this.input.getAttribute('aria-labelledby');
    return this.input.getAttribute('aria-label') ||
      (labelledBy ? labelledBy.split(/\s+/).map(id => this.input.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').trim() : '') ||
      Array.from(this.input.labels ?? []).map(label => label.textContent?.trim() ?? '').join(' ').replace(/\s+/g, ' ').trim() ||
      (this.input.type === 'time' ? 'time' : this.input.type === 'date' ? 'date' : 'date and time');
  }

  private mount(): void {
    const doc = this.input.ownerDocument;
    const label = this.label();
    const wrapper = this.wrapper = doc.createElement('span');
    wrapper.className = 'sfu-date-input';
    this.input.before(wrapper);
    wrapper.append(this.input);
    const trigger = this.trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.className = 'sfu-date-input__trigger';
    trigger.setAttribute('aria-label', `Choose ${label}`);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    // Local SVG, with no font or external asset dependency.
    trigger.innerHTML = this.input.type === 'time'
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2m4 0h2"/></svg>';
    trigger.addEventListener('click', event => {
      // A trigger nested in a label must not activate the input a second time.
      event.preventDefault();
      this.show();
    });
    wrapper.append(trigger);
    this.input.setAttribute('aria-keyshortcuts', 'Alt+ArrowDown');
    this.observer = new MutationObserver(() => {
      this.syncDisabled();
      if (this.dialog?.matches(':popover-open')) {
        if (this.blocked()) this.close();
        else {
          this.picker?.setOptions(this.constraints());
          const apply = this.dialog.querySelector<HTMLButtonElement>('.sfu-date-dialog__apply');
          if (apply) apply.disabled = !this.picker?.valid || !this.allowed(this.draft);
          this.dialog.toggleAttribute('data-invalid', !!this.draft && !!apply?.disabled);
        }
      }
    });
    this.observer.observe(this.input, { attributes: true, attributeFilter: ['disabled', 'readonly', 'min', 'max', 'step', 'required'] });
    for (let parent = this.input.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'FIELDSET') this.observer.observe(parent, { attributes: true, attributeFilter: ['disabled'] });
    }
    this.syncDisabled();
  }

  private syncDisabled(): void {
    if (this.trigger) this.trigger.disabled = this.blocked();
  }

  private blocked(): boolean { return this.input.matches(':disabled') || this.input.readOnly; }

  @HostListener('keydown', ['$event'])
  protected keydown(event: KeyboardEvent): void {
    if ((event.altKey && event.key === 'ArrowDown') || event.key === 'F4') {
      event.preventDefault();
      this.show();
    }
  }

  @HostListener('click', ['$event'])
  protected click(event: MouseEvent): void {
    event.preventDefault();
    this.show();
  }

  private constraints() {
    return {
      min: this.input.min || null,
      max: this.input.max || null,
      // Native time steps are seconds; the WTS API uses minutes.
      step: this.input.type === 'date' ? 1 : Math.max(1, Number(this.input.step || 60) / 60 || 1),
      required: this.input.required,
    };
  }

  private show(): void {
    if (this.blocked() || this.dialog?.matches(':popover-open')) return;
    this.disposeDialog();
    const doc = this.input.ownerDocument;
    const dialog = this.dialog = doc.createElement('div');
    dialog.className = 'sfu-date-dialog';
    dialog.popover = 'auto';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', `Choose ${this.label()}`);
    const mount = doc.createElement('div');
    mount.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target : null;
      const day = target?.closest<HTMLButtonElement>('button[data-date]')?.dataset['date'];
      const timeButton = target?.closest('.wts-date-time-picker__dropdown-option')?.closest('.wts-date-time-picker__time-field')?.querySelector<HTMLButtonElement>('.wts-date-time-picker__dropdown-button');
      if (!day && !timeButton) return;
      // WTS replaces day/option buttons when selecting. Keep focus in the dialog.
      // A real pointer event can run microtasks between capture and target
      // listeners. Wait until WTS has completed its target listener and redraw.
      requestAnimationFrame(() => {
        if (!dialog.matches(':popover-open')) return;
        (day ? mount.querySelector<HTMLButtonElement>(`button[data-date="${day}"]`) : timeButton)?.focus();
      });
    }, { capture: true });
    const actions = doc.createElement('div');
    actions.className = 'sfu-date-dialog__actions';
    const clear = this.button('Clear', () => this.commit(''));
    const cancel = this.button('Cancel', () => this.close());
    const apply = this.button('Apply', () => this.commit(this.draft));
    apply.className = 'sfu-date-dialog__apply';
    actions.append(clear, cancel, apply);
    dialog.append(mount, actions);
    // A nested date picker must not light-dismiss the surrounding filters.
    (this.input.closest('[popover], dialog') ?? doc.body).append(dialog);
    this.draft = this.input.value;
    const update = (detail: WtsDateTimePickerEventDetail) => {
      this.draft = detail.value;
      apply.disabled = !detail.valid || !this.allowed(detail.value);
      dialog.toggleAttribute('data-invalid', !!detail.value && apply.disabled);
      this.calendarSemantics(mount);
    };
    this.picker = new WtsDateTimePicker(mount, {
      ...this.constraints(),
      value: this.input.value || null,
      datePicker: this.input.type !== 'time',
      timePicker: this.input.type !== 'date',
      timeFormat: 24,
      locale: 'en-GB',
      inputDateFormat: 'yyyy-MM-dd',
      outputDateFormat: 'yyyy-MM-dd',
      ariaLabel: this.label(),
      openMode: 'inline',
      defaultOpen: true,
      injectStyles: false,
      clickOutsideToClose: false,
      escapeToClose: false,
      selectionEndToClose: false,
      onChange: update,
    });
    // Native popover stays attached to the field without making the page modal.
    const panel = mount.querySelector('.wts-date-time-picker__panel');
    panel?.setAttribute('role', 'group');
    panel?.removeAttribute('aria-modal');
    this.calendarObserver = new MutationObserver(() => {
      this.calendarSemantics(mount);
      this.positionDialog();
    });
    this.calendarObserver.observe(mount, { childList: true, subtree: true });
    this.calendarSemantics(mount);
    apply.disabled = !this.allowed(this.draft);
    dialog.toggleAttribute('data-invalid', !!this.draft && apply.disabled);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.close();
    });
    // Do not let Escape close an underlying form dialog as well.
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.close(); }
    });
    dialog.addEventListener('toggle', event => {
      if (event.newState === 'closed' && this.dialog === dialog) {
        this.trigger?.setAttribute('aria-expanded', 'false');
        this.disposeDialog();
      }
    });
    dialog.showPopover();
    this.positionDialog();
    this.dialogEvents = new AbortController();
    doc.defaultView?.addEventListener('resize', () => this.positionDialog(), { signal: this.dialogEvents.signal });
    doc.addEventListener('scroll', event => {
      if (event.target instanceof Node && !dialog.contains(event.target)) this.positionDialog();
    }, { capture: true, signal: this.dialogEvents.signal });
    this.trigger?.setAttribute('aria-expanded', 'true');
    const first = mount.querySelector<HTMLElement>('.wts-date-time-picker__day[aria-selected="true"]:not(:disabled)') ??
      mount.querySelector<HTMLElement>('.wts-date-time-picker__day:not([data-muted]):not(:disabled), .wts-date-time-picker__dropdown-button:not(:disabled)');
    (first ?? cancel).focus();
  }

  private positionDialog(): void {
    const dialog = this.dialog;
    const view = this.input.ownerDocument.defaultView;
    if (!dialog?.matches(':popover-open') || !view) return;
    const anchor = this.input.getBoundingClientRect();
    const { width, height } = dialog.getBoundingClientRect();
    const gutter = 12;
    const left = Math.max(gutter, Math.min(anchor.left, view.innerWidth - width - gutter));
    const below = anchor.bottom + 6;
    const top = below + height <= view.innerHeight - gutter ? below : Math.max(gutter, anchor.top - height - 6);
    dialog.style.left = `${Math.max(gutter, left)}px`;
    dialog.style.top = `${Math.max(gutter, Math.min(top, view.innerHeight - height - gutter))}px`;
  }

  private button(text: string, action: () => void): HTMLButtonElement {
    const button = this.input.ownerDocument.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', action);
    return button;
  }

  private allowed(value: string): boolean {
    // Retain required, min/max and native step-base rules without firing invalid
    // events on the live form while the user is still choosing a draft.
    const probe = this.input.cloneNode() as HTMLInputElement;
    probe.value = value;
    return (!value || probe.value === value) && probe.checkValidity();
  }

  private calendarSemantics(mount: HTMLElement): void {
    // WTS 1.1.0 places gridcells directly under the grid. Supply semantic rows
    // after each calendar render so screen readers can navigate the weeks.
    for (const grid of mount.querySelectorAll<HTMLElement>('.wts-date-time-picker__grid')) {
      const days = Array.from(grid.querySelectorAll<HTMLButtonElement>(':scope > button[data-date]'));
      if (!days.length) continue;
      const focused = this.input.ownerDocument.activeElement as HTMLElement | null;
      const restoreFocus = !!focused && grid.contains(focused);
      grid.setAttribute('aria-label', 'Calendar dates');
      for (let offset = 0; offset < days.length; offset += 7) {
        const row = this.input.ownerDocument.createElement('div');
        row.setAttribute('role', 'row');
        row.className = 'sfu-date-dialog__week';
        for (const day of days.slice(offset, offset + 7)) {
          // Include native date-step rules in addition to WTS min/max bounds.
          if (this.input.type === 'date' && !this.allowed(day.dataset['date'] ?? '')) day.disabled = true;
          day.setAttribute('aria-label', new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' }).format(new Date(day.dataset['date'] + 'T12:00:00')));
          row.append(day);
        }
        grid.append(row);
      }
      if (restoreFocus) focused?.focus();
    }
  }

  private commit(value: string): void {
    if (this.blocked() || (value && !this.allowed(value))) return;
    this.input.value = value;
    this.input.dispatchEvent(new Event('input', { bubbles: true }));
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
    this.close();
  }

  private close(): void {
    if (this.dialog?.matches(':popover-open')) this.dialog.hidePopover();
    this.trigger?.setAttribute('aria-expanded', 'false');
    this.disposeDialog();
    if (this.input.isConnected && !this.input.disabled) this.input.focus();
  }

  private disposeDialog(): void {
    this.dialogEvents?.abort();
    this.dialogEvents = undefined;
    this.calendarObserver?.disconnect();
    this.calendarObserver = undefined;
    this.picker?.destroy();
    this.picker = undefined;
    this.dialog?.remove();
    this.dialog = undefined;
  }
}
