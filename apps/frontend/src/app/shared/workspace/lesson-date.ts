import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A visual date marker beside the full, accessible local lesson time. */
@Component({
  selector: 'sfu-lesson-date',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `<span>{{ start() | date: 'MMM' }}</span><strong>{{ start() | date: 'd' }}</strong>`,
  styles: `
    :host {
      display: grid;
      flex: none;
      width: 56px;
      text-align: center;
      background: var(--panel);
      border-radius: 9px;
      box-shadow: inset 0 0 0 1px var(--line-soft);
    }
    span {
      padding: 3px;
      background: var(--accent);
      color: var(--on-accent);
      border-radius: 9px 9px 0 0;
      font-size: 12px;
      line-height: 1.4;
      font-weight: 700;
      letter-spacing: .05em;
      text-transform: uppercase;
    }
    strong { padding-block: 5px 7px; font-size: 23px; line-height: 1.2; }
    @media (max-width: 600px) {
      :host { width: 46px; }
      strong { font-size: 19px; }
    }
  `,
})
export class LessonDate {
  readonly start = input.required<string>();
}
