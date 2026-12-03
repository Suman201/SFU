import {
  afterEveryRender,
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  type Signal,
} from '@angular/core';
import { FormGroupDirective } from '@angular/forms';

let nextFeedbackId = 0;

/** Shared validation presentation; the owning form retains all validation and writes. */
@Component({
  selector: 'admin-form-feedback',
  standalone: true,
  template: `
    @if (visible()) {
      <section
        role="alert"
        [attr.aria-labelledby]="id + '-title'"
        tabindex="-1"
      >
        <strong [id]="id + '-title'">Check these details</strong>
        <ul>
          @for (issue of issues(); track issue.key) {
            <li>
              <button
                type="button"
                [id]="id + '-' + issue.key"
                (click)="focusField(issue.key)"
              >
                {{ issue.message }}
              </button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        grid-column: 1/-1;
      }
      :host([hidden]) {
        display: none;
      }
      section {
        padding: 14px 16px;
        border: 1px solid var(--feedback-error-line);
        border-radius: 8px;
        background: var(--feedback-error-bg);
        color: var(--feedback-error);
        font-size: 14px;
        line-height: 1.5;
      }
      ul {
        margin: 6px 0 0;
        padding-left: 20px;
      }
      button {
        display: inline-block;
        border: 0;
        background: transparent;
        padding: 4px 0;
        color: inherit;
        text-align: left;
        text-decoration: underline;
        text-underline-offset: 3px;
        font: inherit;
        min-height: 28px;
      }
    `,
  ],
  host: { '[hidden]': '!visible()' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AdminFormFeedback {
  readonly labels = input.required<Record<string, string>>();
  protected readonly id = `admin-form-feedback-${++nextFeedbackId}`;
  private readonly group = inject(FormGroupDirective);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroy = inject(DestroyRef);
  private readonly described = new Map<
    HTMLElement,
    { invalid: string | null; description: string | null }
  >();

  constructor() {
    afterNextRender(() => {
      const form = this.element.nativeElement.closest('form');
      const submitted = () => {
        if (!this.group.form.invalid) return;
        this.group.form.markAllAsTouched();
        afterNextRender(
          () => {
            const first = this.issues()[0];
            if (first) this.focusField(first.key);
          },
          { injector: this.injector },
        );
      };
      form?.addEventListener('submit', submitted);
      this.destroy.onDestroy(() =>
        form?.removeEventListener('submit', submitted),
      );
    });
    afterEveryRender(() => this.describeInvalidFields());
  }

  protected visible(): boolean {
    return this.group.submitted && this.group.form.invalid;
  }

  protected issues(): Array<{ key: string; message: string }> {
    return Object.entries(this.labels()).flatMap(([key, label]) => {
      const control = this.group.form.get(key);
      if (!control?.invalid) return [];
      const error = control.errors ?? {};
      let message = `Review ${label.toLowerCase()}.`;
      if (error['required']) message = `${label} is required.`;
      else if (error['minlength'])
        message = `${label} needs at least ${error['minlength'].requiredLength} characters.`;
      else if (error['maxlength'])
        message = `${label} must use ${error['maxlength'].requiredLength} characters or fewer.`;
      else if (error['min'])
        message = `${label} must be ${error['min'].min} or more.`;
      else if (error['max'])
        message = `${label} must be ${error['max'].max} or less.`;
      else if (error['email'] || error['pattern'])
        message = `Enter a valid ${label.toLowerCase()}.`;
      return [{ key, message }];
    });
  }

  protected focusField(key: string): void {
    const target = this.field(key);
    if (!target) {
      this.element.nativeElement.querySelector<HTMLElement>('section')?.focus();
      return;
    }
    for (
      let ancestor = target.parentElement;
      ancestor;
      ancestor = ancestor.parentElement
    ) {
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    }
    target.focus();
  }

  private field(key: string): HTMLElement | null {
    const form = this.element.nativeElement.closest('form');
    const name = CSS.escape(key);
    const host =
      form?.querySelector<HTMLElement>(`[formControlName="${name}"]`) ??
      form?.querySelector<HTMLElement>(
        `[formArrayName="${name}"] [formControlName].ng-invalid`,
      );
    const target = host?.matches('input,select,textarea')
      ? host
      : host?.querySelector<HTMLElement>('input,select,textarea');
    return target && !target.matches(':disabled') ? target : null;
  }

  private describeInvalidFields(): void {
    const current = new Map<HTMLElement, string>();
    if (this.visible())
      for (const issue of this.issues()) {
        const field = this.field(issue.key);
        if (field) current.set(field, `${this.id}-${issue.key}`);
      }
    for (const [field, previous] of this.described) {
      if (current.has(field)) continue;
      if (previous.invalid === null) field.removeAttribute('aria-invalid');
      else field.setAttribute('aria-invalid', previous.invalid);
      if (previous.description === null)
        field.removeAttribute('aria-describedby');
      else field.setAttribute('aria-describedby', previous.description);
      this.described.delete(field);
    }
    for (const [field, errorId] of current) {
      if (!this.described.has(field))
        this.described.set(field, {
          invalid: field.getAttribute('aria-invalid'),
          description: field.getAttribute('aria-describedby'),
        });
      const description = [this.described.get(field)!.description, errorId]
        .filter(Boolean)
        .join(' ');
      if (field.getAttribute('aria-invalid') !== 'true')
        field.setAttribute('aria-invalid', 'true');
      if (field.getAttribute('aria-describedby') !== description)
        field.setAttribute('aria-describedby', description);
    }
  }
}

/** Keep the inline creation panel in the keyboard's task sequence. */
export function manageInlineEditorFocus(open: Signal<boolean>): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const injector = inject(Injector);
  let wasOpen = false;
  effect(() => {
    const showing = open();
    if (!showing && !wasOpen) return;
    wasOpen = showing;
    afterNextRender(
      () => {
        const selector = showing
          ? '.create-panel input:not(:disabled), .create-panel select:not(:disabled), .create-panel textarea:not(:disabled)'
          : '[data-create-trigger]';
        host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
      },
      { injector },
    );
  });
}
