import { Component, Input } from '@angular/core';
const PATHS = {
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  broadcast: 'M3 9h5l11-5v16L8 15H3zm5 0v6m-3 0 2 6h4l-2-6m13-5v4',
  attach: 'M19 12 10 21A6 6 0 0 1 2 13L13 2a4 4 0 0 1 6 6L8 19a2 2 0 0 1-3-3L15 6',
  link: 'M9 15l6-6M7 11l-2 2a4.3 4.3 0 0 0 6 6l2-2M11 7l2-2a4.3 4.3 0 0 1 6 6l-2 2',
  send: 'M3 4l18 8-18 8 3-8zM6 12h14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  archive: 'M3 4h18v4H3zm2 4v12h14V8m-9 4h4',
  down: 'm6 9 6 6 6-6',
  chat: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2zM7 9h10M7 13h6',
  people: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2M17 4a4 4 0 0 1 0 8m2 3q3 1 3 5',
  board: 'M3 4h18v13H3zM12 17v4m-4 0h8M7 13l4-4 3 2 3-3',
  more: 'M5 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0M12.8 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0M20.6 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  hand: 'M6 12V6a1.6 1.6 0 0 1 3.2 0v5-7.4a1.6 1.6 0 0 1 3.2 0V11 4.8a1.6 1.6 0 0 1 3.2 0V11 7a1.6 1.6 0 0 1 3.2 0v8a7 7 0 0 1-12.5 4.3l-4-6a1.6 1.6 0 0 1 2.5-2L6 13',
  bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm4 3h6',
  plus: 'M12 4v16M4 12h16',
  refresh:
    'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-3l1 2M4 17l1 2a8 8 0 0 0 14-3',
  sidebar: 'M3 4h18v16H3zM9 4v16',
  explore: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M16 8l-2 6-6 2 2-6z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  clock: 'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  book: 'M12 5v16M3 3c4 0 7 0 9 2 2-2 5-2 9-2v16c-4 0-7 0-9 2-2-2-5-2-9-2z',
  folder: 'M3 7V4h6l2 3h10v13H3z',
  chart: 'M4 3v18h17M8 16v-4m5 4V8m5 8V5',
  wallet: 'M3 5h18v15H3zM3 5V3h15v2m-3 6h6v5h-6z',
  spark: 'm12 3 2 7 7 2-7 2-2 7-2-7-7-2 7-2z',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-3a8 8 0 0 1 16 0v3',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  help: 'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  search: 'm16 16 5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  logout: 'M9 3H3v18h6m6-14 5 5-5 5M8 12h12',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  moon: 'M20 14a8 8 0 0 1-10-10 9 9 0 1 0 10 10',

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
