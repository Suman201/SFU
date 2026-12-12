import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Canonical product mark (the Folded compass), shared by the website and desktop app.
 * Light and dark artwork are separate vector files so the leaves stay in full colour on
 * every surface; the active theme decides which one is shown.
 */
@Component({
  selector: 'sfu-brand-mark',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img class="mark-light" src="/assets/brand/sapiovian-mark.svg" alt="" width="100" height="100" /><img
      class="mark-dark"
      src="/assets/brand/sapiovian-mark-dark.svg"
      alt=""
      width="100"
      height="100"
    />`,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      .mark-dark {
        display: none;
      }
      :host-context([data-theme='dark']) .mark-light {
        display: none;
      }
      :host-context([data-theme='dark']) .mark-dark {
        display: block;
      }
    `,
  ],
})
export class BrandMark {}
