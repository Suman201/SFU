import { Component, Input } from '@angular/core';
const PATHS = {
  'arrow-right': 'M5 12h14m-6-6 6 6-6 6',
  'arrow-left': 'M19 12H5m6-6-6 6 6 6',
  'arrow-down': 'M12 5v14m-6-6 6 6 6-6',
  external: 'M7 17 17 7M7 7h10v10',
  filter: 'M4 7h16M7 12h10m-7 5h4',
  close: 'm6 6 12 12M18 6 6 18',
  video: 'M14 9 20 6v12l-6-3M3 5h11v14H3z',
} as const;
@Component({
  selector: 'sfu-ui-icon',
  standalone: true,
  template:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path [attr.d]="path()" /></svg>',
  styles:
    ':host{display:inline-flex;width:18px;height:18px;flex-shrink:0;align-items:center;justify-content:center;vertical-align:middle}svg{display:block;width:100%;height:100%}',
})
export class UiIcon {
  @Input() name: keyof typeof PATHS = 'arrow-right';
  protected path(): string {
    return PATHS[this.name];
  }
}
