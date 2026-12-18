import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, REQUEST, RESPONSE_INIT, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { canonicalPath } from './public-urls';
import { structuredData, type GuideEntry, type TeacherDetails } from './structured-data';

const cards = {
  learning: 'Sapiovian — Live online learning',
  teachers: 'Sapiovian — Find your teacher',
  resources: 'Sapiovian — Learning guides'
};

@Injectable()
export class PublicPageMetadata {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly response = inject(RESPONSE_INIT, { optional: true });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.clear();
      this.title.setTitle('Sapiovian — Online classes and teachers');
      this.meta.removeTag('name="description"');
    });
  }

  private clear() {
    this.doc.head.querySelector('link[rel="canonical"]')?.remove();
    this.doc.head.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"], #public-schema')
      .forEach(node => node.remove());
    this.meta.updateTag({ name: 'robots', content: 'noindex, follow' });
  }

  set(title: string, description: string, path: string, preferred?: string,
      details?: { teacher?: TeacherDetails; entries?: GuideEntry[] }) {
    const { teacher, entries } = details ?? {};
    const origin = this.request ? new URL(this.request.url).origin :
      this.doc.querySelector('meta[name="site-origin"]')?.getAttribute('content') || this.doc.location?.origin;
    const heading = title.trim() + ' | Sapiovian';
    const summary = description.replace(/\s+/g, ' ').trim() || title;
    this.title.setTitle(heading);
    this.meta.updateTag({ name: 'description', content: summary });
    if (!origin || !/^https?:/.test(origin)) return;
    this.meta.updateTag({ name: 'robots', content: 'index, follow' });
    const link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]') || this.doc.createElement('link');
    link.rel = 'canonical';
    const url = origin + canonicalPath(path, preferred, origin);
    link.setAttribute('href', url);
    if (!link.parentNode) this.doc.head.appendChild(link);

    const article = path.startsWith('/resources/');
    const card = entries || teacher || path === '/teachers' || path === '/for-teachers' ? 'teachers' :
      article || path === '/resources' ? 'resources' : 'learning';
    const image = origin + '/assets/brand/share-' + card + '.png';
    const og = {
      type: teacher ? 'profile' : article ? 'article' : 'website',
      site_name: 'Sapiovian', url, title: heading, description: summary, image,
      'image:type': 'image/png', 'image:width': '1200', 'image:height': '630', 'image:alt': cards[card]
    };
    for (const [key, content] of Object.entries(og)) this.meta.updateTag({ property: 'og:' + key, content });
    const twitter = { card: 'summary_large_image', title: heading, description: summary, image, 'image:alt': cards[card] };
    for (const [key, content] of Object.entries(twitter)) this.meta.updateTag({ name: 'twitter:' + key, content });

    const schema = this.doc.head.querySelector<HTMLScriptElement>('#public-schema') || this.doc.createElement('script');
    schema.id = 'public-schema';
    schema.type = 'application/ld+json';
    schema.textContent = structuredData(url, title.trim(), summary, teacher, entries);
    if (!schema.parentNode) this.doc.head.appendChild(schema);
  }

  exclude(status = 200) {
    this.clear();
    if (this.response) this.response.status = status;
  }

  unavailable(status: 404 | 503) {
    this.exclude(status);
    this.title.setTitle((status === 404 ? 'Page not found' : 'Page temporarily unavailable') + ' | Sapiovian');
    this.meta.removeTag('name="description"');
  }
}
