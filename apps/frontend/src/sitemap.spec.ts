import { canonicalPath, isPublicPath, pagePath } from './app/features/content/public-urls';
import { createSitemap } from './sitemap';

describe('Public URLs', () => {
  const site = 'https://school.example';
  it('uses the published site URL without tracking or private parameters', () => {
    expect(canonicalPath('/about', '/pricing/?utm_source=example#section', site)).toBe('/pricing');
    expect(canonicalPath('/about', site + '/pages/read', site)).toBe('/pages/read');
    for (const value of ['//other.example/about', 'mailto:test@example.org', 'https://private@school.example/faq',
      'https://other.example/faq', '/account/settings', '/student/login', '/settings/../teacher/dashboard']) {
      expect(canonicalPath('/about', value, site)).toBe('/about');
    }
    expect(pagePath('home')).toBe('/');
    expect(pagePath('teacher-marketplace')).toBe('/teachers');
    expect(pagePath('learning-mathematics-online')).toBe('/resources/learning-mathematics-online');
    expect(pagePath('supplementary-copy')).toBe('/pages/supplementary-copy');
    expect(isPublicPath('/subjects/english')).toBeTrue();
    expect(isPublicPath('/locations/france')).toBeTrue();
    expect(isPublicPath('/locations/english')).toBeFalse();
    expect(isPublicPath('/subjects/unknown')).toBeFalse();
    expect(isPublicPath('/teachers/alice/book')).toBeFalse();
    expect(isPublicPath('/desktop/upcoming')).toBeFalse();
  });

  it('paginates both sources, excludes drafts and aliases, and coalesces refreshes', async () => {
    const first = '000000000000000000000001';
    const last = '000000000000000000000002';
    const get = spyOn(window, 'fetch').and.callFake(async input => {
      const url = new URL(String(input));
      expect(url.origin).toBe('https://api.example');
      if (url.pathname.endsWith('teachers/sitemap')) {
        return Response.json({data: url.searchParams.get('after') === first ?
          { ids:[last], next:null } : { ids:[first], next:first, guides:['mathematics', 'united-kingdom', 'unknown', '../account/billing'] }});
      }
      const page = Number(url.searchParams.get('page'));
      const published = { audience:'public', locale:'en', status:'published' };
      return Response.json({data:{ page, limit:2, total:4, items: page === 1 ? [
        { ...published, slug:'original' }, { ...published, slug:'alias', seo:{canonicalUrl:'/pages/original'} }
      ] : [
        { ...published, slug:'draft-copy', status:'draft' }, { ...published, slug:'terms' }
      ]}});
    });
    const map = createSitemap(site, 'https://api.example');
    const [xml, same] = await Promise.all([map('/sitemap.xml'),map('/sitemap.xml')]);
    expect(xml).toBe(same);
    expect(xml).toContain(site + '/teachers/' + first);
    expect(xml).toContain(site + '/teachers/' + last);
    expect(xml).toContain(site + '/subjects/mathematics');
    expect(xml).toContain(site + '/locations/united-kingdom');
    expect(xml).not.toMatch(/unknown|billing|chemistry|germany/);
    expect(xml).toContain(site + '/terms');
    expect(xml).toContain(site + '/pages/original');
    expect(xml).not.toMatch(/alias|draft-copy|privacy-policy|login|billing/);
    expect(await map('/sitemap-9.xml')).toBeUndefined();
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('rejects incomplete results without caching a broken sitemap', async () => {
    const get = spyOn(window, 'fetch').and.callFake(async () => new Response('', { status:503 }));
    const map = createSitemap(site, 'https://api.example');
    await expectAsync(map('/sitemap.xml')).toBeRejected();
    await expectAsync(map('/sitemap.xml')).toBeRejected();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('omits directory hubs, profiles and guides during a discovery pause', async () => {
    spyOn(globalThis, 'fetch').and.callFake(async input => String(input).includes('/cms/pages')
      ? Response.json({page: 1, limit: 100, total: 0, items: []})
      : Response.json({ids: [], next: null, guides: [], discoveryPaused: true}));
    const xml = await createSitemap(site, 'https://api.example')('/sitemap.xml');
    expect(xml).not.toMatch(/\/(teachers|subjects|locations)(\/|<)/);
    expect(xml).toContain(site + '/resources');
  });

  it('splits large directories into discoverable sitemap files', async () => {
    let count = 0;
    spyOn(window, 'fetch').and.callFake(async input => {
      if (String(input).includes('/cms/pages')) return Response.json({ page:1, limit:100, total:0, items:[] });
      const ids = Array.from({ length:1000 }, () => String(++count).padStart(24, '0'));
      return Response.json({ids, next: count < 40000 ? ids.at(-1) : null});
    });
    const map = createSitemap(site, 'https://api.example');
    const index = await map('/sitemap.xml');
    expect(index).toContain('<sitemapindex');
    expect(index).toContain(site + '/sitemap-2.xml');
    expect((await map('/sitemap-1.xml'))?.match(/<url>/g)?.length).toBe(40000);
    expect(await map('/sitemap-2.xml')).toContain(String(40000).padStart(24, '0'));
  });
});
