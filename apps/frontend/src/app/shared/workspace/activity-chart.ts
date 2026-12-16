import { Component, computed, input } from '@angular/core';

export interface ActivityPoint {
  label: string;
  value: number;
  capacity?: number;
  detail?: string;
}

/** The same labelled values serve as a text alternative and a precise readout. */
@Component({
  selector: 'sfu-activity-chart',
  standalone: true,
  template: `
    <figure [class.timeline]="timeline()" [attr.aria-label]="heading()">
      <figcaption>
        <strong>{{ heading() }}</strong>
        <span>{{ caption() }}</span>
      </figcaption>
      @if (maximum()) {
        <ul>
          @for (point of points(); track $index) {
            <li [title]="point.detail || point.label">
              <span>{{ point.label }}</span>
              <div class="track" aria-hidden="true"><i [style.--share]="percent(point) + '%'"></i></div>
              <b>{{ point.value }}@if (point.capacity) {<small> / {{ point.capacity }}</small>}</b>
            </li>
          }
        </ul>
      } @else {
        <p>{{ empty() }}</p>
      }
    </figure>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    figure {
      display: grid; grid-template-columns: minmax(160px, 27%) minmax(0, 1fr);
      align-items: center; gap: 12px 28px; margin: 0; padding: 13px var(--work-inset);
      background: var(--ui-surface); color: var(--ui-text);
      border: 1px solid var(--ui-line-soft); border-radius: var(--work-radius); box-shadow: var(--work-shadow);
      font-size: 13px; line-height: 1.4;
    }
    figcaption { display: grid; gap: 3px; }
    strong { font-size: 15px; letter-spacing: -.02em; font-weight: 650; }
    figcaption span, small, p { color: var(--ui-muted); font-size: 13px; font-weight: 400; margin: 0; }
    ul { display: grid; gap: 6px; list-style: none; padding: 0; margin: 0; }
    li { display: grid; grid-template-columns: minmax(90px, 31%) 1fr minmax(65px,auto); align-items: center; gap: 12px; }
    li span { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
    b { font-weight: 650; font-variant-numeric: tabular-nums; text-align: right; }
    .track { height: 8px; border-radius: 4px; background: var(--ui-hover); }
    i { display: block; border-radius: inherit; width: var(--share); height: 100%; background: var(--ui-action); }
    .timeline ul { grid-template-columns: repeat(7,minmax(0,1fr)); gap: 6px; }
    .timeline li { display: flex; flex-direction: column-reverse; gap: 3px; }
    .timeline .track { height: 40px; display: flex; align-items: end; width: clamp(14px, 3vw, 34px); }
    .timeline i { width: 100%; height: var(--share); }
    .timeline li span { color: var(--ui-muted); font-size: 12px; }
    @media (max-width: 700px) {
      figure { grid-template-columns: minmax(0, 1fr); }
      li { grid-template-columns: minmax(80px, 38%) 1fr auto; gap: 8px; }
    }
    @media (forced-colors: active) { i { background: Highlight; forced-color-adjust: none; } }
  `
})
export class ActivityChart {
  readonly heading = input.required<string>();
  readonly caption = input.required<string>();
  readonly points = input.required<ActivityPoint[]>();
  readonly timeline = input(false);
  readonly empty = input('No activity recorded yet.');
  protected readonly maximum = computed(() => Math.max(0, ...this.points().map(p => p.capacity ?? p.value)));
  protected percent(point: ActivityPoint): number {
    return Math.max(0, Math.min(100, 100 * point.value / (point.capacity || this.maximum() || 1)));
  }
}
