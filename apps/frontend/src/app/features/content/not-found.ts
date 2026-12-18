import { Releases as ReleaseState } from '../../core/services/releases';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Header } from '../../shared/header/header';
import { Footer } from '../../shared/footer/footer';
import { LessonSketch } from '../landing/lesson-sketch';
import { PublicPageMetadata } from './public-page-metadata';

@Component({
  selector: 'sfu-not-found',
  imports: [Header, Footer, RouterLink, LessonSketch],
  providers: [PublicPageMetadata],
  template: `
    <sfu-header />
    <main id="main-content" class="site-page public-page" tabindex="-1">
      <section>
        <p class="eyebrow public-kicker">Error 404</p>
        <h1 class="public-title">Page not found</h1>
        <p>The link may be out of date. Check the address or use one of these links to continue.</p>
        <nav aria-label="Continue exploring">
          <a class="home" routerLink="/">Go to homepage</a>
          @if (releases.allowed('teacherDiscovery')) { <a routerLink="/teachers">Find a teacher</a> }
          <a routerLink="/help">Visit the help center</a>
        </nav>
      </section>
      <sfu-lesson-sketch scene="guides" />
    </main>
    <sfu-footer />
  `,
  styles: [`
    main { display: flex; align-items: center; justify-content: space-between; min-height: 57vh; gap: 24px; padding-block: clamp(36px, 8vw, 110px); }
    section { max-width: 548px; }
    sfu-lesson-sketch { width: min(36%, 370px); }
    h1 { margin-block: 10px 16px; }
    p:not(.eyebrow) { font-size: 17px; color: var(--muted); line-height: 1.6; max-width: 46ch; }
    nav { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; margin-top: 24px; }
    nav a { display: inline-flex; min-height: 44px; align-items: center; color: var(--accent-strong); font-weight: 600; }
    nav a.home { background: var(--accent); color: var(--on-accent); padding: 0 18px; border-radius: var(--radius); text-decoration: none; }
    .home:hover { background: var(--accent-strong); }
    @media (max-width: 740px) { sfu-lesson-sketch { display: none; } }
  `],
})
export class NotFoundPage {
  protected readonly releases = inject(ReleaseState);
  constructor() { inject(PublicPageMetadata).unavailable(404); }
}
