import { ClassroomLocaleService } from '../../core/services/classroom-locale.service';
import { ClassroomLanguageComponent } from '../classroom-locale/classroom-language';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

export type ClassroomWhiteboardSource = 'classroom' | 'device';

/** The same source picker is used by the website and installed classroom. */
@Component({
  selector: 'sfu-whiteboard-source', standalone: true, imports: [ClassroomLanguageComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="source-row">
      <label><span>{{ i18n.text('whiteboardSource') }}</span><select [attr.aria-label]="i18n.text('whiteboardSource')" [value]="source()" [disabled]="disabled() || busy()" (change)="sourceChange.emit($any($event.target).value)"><option value="classroom">{{ i18n.text('classroomWhiteboard') }}</option><option value="device">{{ i18n.text('deviceWhiteboard') }}</option></select></label>
      <sfu-classroom-language />
      @if (source() === 'device') {
        @if (sharing()) { <button type="button" [disabled]="busy()" (click)="stop.emit()">Stop device sharing</button> }
        @else if (student() && !canShare()) {
          <button type="button" [disabled]="disabled() || busy()" (click)="requestPending() ? cancelRequest.emit() : request.emit()">{{ requestPending() ? 'Cancel sharing request' : 'Request device sharing' }}</button>
        } @else { <button type="button" class="primary" [disabled]="disabled() || busy()" (click)="share.emit()">{{ busy() ? 'Starting share…' : 'Share device whiteboard' }}</button> }
      }
      @if (presenter()) { <span class="presenter" role="status">{{ presenter() }} · Device whiteboard · viewing only</span> }
    </div>
    @if (source() === 'device' && !sharing()) { <p class="hint">{{ student() && !canShare() ? (requestPending() ? 'Waiting for your teacher to allow sharing.' : 'Ask your teacher before presenting your device whiteboard.') : 'Open your device’s whiteboard software, then choose its window or screen. Everyone sees it as video; its drawing tools stay on your device.' }}</p> }
    @if (notice()) { <p class="hint" role="status">{{ notice() }}</p> }
  `,
  styles: [`
    :host {
      display: block;
      padding: var(--whiteboard-source-padding, 6px 12px);
      border-bottom: 1px solid var(--line-soft);
      background: var(--panel);
      color: var(--text);
    }
    .source-row, label { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .source-row { flex-wrap: wrap; }
    label { font-size: 13px; font-weight: 600; }
    label span, .hint, .presenter { color: var(--muted); font-size: 12px; line-height: 1.45; }
    select, button {
      box-sizing: border-box;
      min-height: 36px;
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 6px 10px;
      background: var(--control-bg, var(--panel));
      color: inherit;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    select { padding-right: 26px; max-width: 100%; text-overflow: ellipsis; }
    .primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
    button:disabled, select:disabled { opacity: .6; cursor: not-allowed; }
    .hint { margin: 6px 0 0; max-width: 80ch; }
    button:focus-visible, select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    @media (max-width: 900px) {
      label span { display: none; }
      label { flex: 1 1 150px; }
      select { width: 100%; }
      select, button { min-height: 40px; }
      .source-row:has(button) label { flex: 1 1 calc(100% - 110px); }
    }
  `]
})
export class WhiteboardSourceControl {
  protected readonly i18n = inject(ClassroomLocaleService);
  readonly source = input<ClassroomWhiteboardSource>('classroom');
  readonly student = input(false);
  readonly disabled = input(false);
  readonly busy = input(false);
  readonly sharing = input(false);
  readonly canShare = input(true);
  readonly requestPending = input(false);
  readonly presenter = input('');
  readonly notice = input('');
  readonly sourceChange = output<ClassroomWhiteboardSource>();
  readonly share = output<void>();
  readonly stop = output<void>();
  readonly request = output<void>();
  readonly cancelRequest = output<void>();
}
