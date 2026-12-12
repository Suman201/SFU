import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BrandMark } from './brand-mark';

let nextSwooshId = 0;

/**
 * The Sapiovian lockup shared by every web and desktop surface: the Folded compass mark,
 * the handwritten wordmark and the brush stroke beneath it in the leaf colours.
 */
@Component({
  selector: 'sfu-brand-logo',
  standalone: true,
  imports: [BrandMark],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<sfu-brand-mark aria-hidden="true" /><span class="brand-copy">
      <span class="wordmark"
        >Sapiovian<svg class="swoosh" viewBox="0 0 400 26" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient [attr.id]="swooshId" x1="0" x2="1">
              <stop class="stop-teal" offset="0" />
              <stop class="stop-coral" offset="0.55" />
              <stop class="stop-amber" offset="1" />
            </linearGradient>
          </defs>
          <path d="M2 20 C 90 9 230 3 398 6 C 240 9 105 16 6 25 Q 0 24 2 20 Z" [attr.fill]="'url(#' + swooshId + ')'" />
        </svg>
      </span>
      @if (tagline()) {
        <span class="tagline">Your curiosity. Their calling.</span>
      }
    </span>`,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        white-space: nowrap;
      }
      sfu-brand-mark {
        flex: 0 0 var(--brand-mark-width, 38px);
        width: var(--brand-mark-width, 38px);
        height: var(--brand-mark-height, 38px);
      }
      .brand-copy {
        display: grid;
        gap: 2px;
      }
      .wordmark {
        position: relative;
        display: inline-block;
        justify-self: start;
        padding: 0 0.1em 0.14em 0;
        color: var(--text, #203438);
        font-family: 'Dancing Script', 'Brush Script MT', cursive;
        font-size: var(--brand-wordmark-size, 34px);
        font-weight: 700;
        letter-spacing: 0;
        line-height: 1.1;
      }
      .swoosh {
        position: absolute;
        left: 4%;
        bottom: 0;
        width: 100%;
        height: 0.2em;
        overflow: visible;
      }
      .stop-teal {
        stop-color: #14897f;
      }
      .stop-coral {
        stop-color: #f27a44;
      }
      .stop-amber {
        stop-color: #ffb43f;
      }
      :host-context([data-theme='dark']) .stop-teal {
        stop-color: #3cc2b5;
      }
      .tagline {
        color: var(--muted, #52665e);
        font-family: 'Newsreader', Georgia, 'Times New Roman', serif;
        font-size: 12px;
        font-style: italic;
        font-weight: 400;
        letter-spacing: 0;
        line-height: 1.2;
      }
      @media (max-width: 360px) {
        :host {
          gap: 8px;
        }
        sfu-brand-mark {
          flex-basis: var(--brand-mark-width, 32px);
          width: var(--brand-mark-width, 32px);
          height: var(--brand-mark-height, 32px);
        }
        .wordmark {
          font-size: var(--brand-wordmark-size, 30px);
        }
        .tagline {
          font-size: 11px;
        }
      }
    `,
  ],
})
export class BrandLogo {
  readonly tagline = input(true);
  /** Each instance needs its own gradient id because several logos can share a page. */
  protected readonly swooshId = `sfu-brand-swoosh-${nextSwooshId++}`;
}
