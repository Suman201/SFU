import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RELEASE_FEATURES, type ReleaseFeature } from '@native-sfu/contracts';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';
import { PublicPageMetadata } from './public-page-metadata';

@Component({
  selector: 'sfu-release-paused',
  imports: [Header, Footer, RouterLink],
  providers: [PublicPageMetadata],
  template: `
    <sfu-header />
    <main class="public-page site-page">
      <h1>{{ name }} is temporarily paused</h1>
      <p>Try again later. You can still sign in to access your account and existing lessons.</p>
      <a routerLink="/">Go to homepage</a> · <a routerLink="/help">Get help</a>
    </main>
    <sfu-footer />
  `,
  styles: ['main { padding-block: 5rem; min-height: 50vh; } a { color: var(--accent-strong); }']
})
export class Paused {
  protected readonly name = RELEASE_FEATURES[inject(ActivatedRoute).snapshot.data['feature'] as ReleaseFeature][0];
  constructor() { inject(PublicPageMetadata).unavailable(503); }
}
