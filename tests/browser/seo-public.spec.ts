import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import path from 'node:path';
import { MARKET_GUIDES, SUBJECT_GUIDES } from '@native-sfu/contracts';
import mongoose from 'mongoose';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

async function measureMobile(browser: Browser, origin: string, info: TestInfo) {
  const samples = [];
  for (let run = 0; run < 3; run++) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.route('https://**/*', route => route.abort());
      await page.addInitScript(() => {
        const metrics = { lcp: 0, cls: 0, slowestInteraction: 0 };
        Object.assign(window, { lab: metrics });
        let first = 0, previous = 0, windowScore = 0;
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) metrics.lcp = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number };
            if (shift.hadRecentInput) continue;
            if (!first || shift.startTime - previous >= 1000 || shift.startTime - first >= 5000) {
              first = shift.startTime;
              windowScore = 0;
            }
            previous = shift.startTime;
            windowScore += shift.value;
            metrics.cls = Math.max(metrics.cls, windowScore);
          }
        }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if ((entry as PerformanceEntry & { interactionId?: number }).interactionId) {
              metrics.slowestInteraction = Math.max(metrics.slowestInteraction, entry.duration);
            }
          }
        }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit);
      });
      await page.goto(origin + '/', { waitUntil: 'networkidle' });
      const menu = page.locator('sfu-header button.menu-toggle');
      await menu.click();
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await menu.click();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const sample = await page.evaluate(() => {
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        return {
          ...(window as unknown as {lab: {lcp:number; cls:number; slowestInteraction:number}}).lab,
          fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
          scriptBytes: resources.filter(entry => entry.name.endsWith('.js')).reduce((total, item) => total + item.decodedBodySize, 0),
          apiCalls: resources.filter(entry => entry.name.includes('/api/v1/')).map(entry => new URL(entry.name).pathname)
        };
      });
      samples.push(sample);
      expect(sample.cls).toBeLessThanOrEqual(0.1);
      expect(sample.scriptBytes).toBeGreaterThan(0);
      expect(sample.scriptBytes).toBeLessThan(850000);
      expect(sample.apiCalls).not.toContain('/api/v1/teachers');
      expect(sample.apiCalls).not.toContain('/api/v1/bookings/previews');
      expect(sample.lcp).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  }
  await info.attach('mobile-lab.json', { body: JSON.stringify(samples, null, 2), contentType: 'application/json' });
  console.log('Mobile lab', JSON.stringify(samples));
}

test('public HTML, CMS publication, teacher visibility and private routes agree before and after JavaScript', async ({ browser, request }, info) => {
  // Includes the sitemap crawl, responsive accessibility checks and the standalone HTTP monitor.
  test.setTimeout(360000);
  const api = await startBookingStack();
  const root = path.resolve(process.env.SFU_FRONTEND_UI_DIST || 'apps/frontend/dist/frontend/browser');
  const renderer = 'http://127.0.0.1:4581';
  const web = await startBuiltUiTestServer(api.origin, root, 4580, renderer);
  const app = spawn(process.execPath, [path.resolve(root, '../server/server.mjs')], {
    env: { ...process.env, SEO_API_ORIGIN: api.origin, SEO_SITE_ORIGIN: web.origin, SEO_PORT: '4581' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  app.stderr.on('data', chunk => logs += chunk);
  app.stdout.on('data', chunk => logs += chunk);
  try {
    const { origin } = web;
    const get = (url: string) => request.get(origin + url);
    await expect.poll(async () => (await get('/robots.txt')).status()).toBe(200);
    expect(await (await get('/robots.txt')).text()).toContain('Sitemap: ' + origin + '/sitemap.xml');
    if (info.project.name === 'chromium') await measureMobile(browser, origin, info);
    const login = await request.post(api.origin + '/api/v1/auth/login', { data: { email: api.users.admin.email, password: api.password } });
    const auth = await login.json();
    const headers = { authorization: 'Bearer ' + (auth.data ?? auth).accessToken };
    const publish = async (slug: string, canonicalUrl?: string, draft = false) => {
      const url = api.origin + '/api/v1/admin/cms/pages';
      const created = await request.post(url, { headers, data: {
        slug, title: 'Teaching guide ' + slug, summary: 'An introduction to algebra and fractions.', bodyMarkdown: 'A worked example for the next lesson.',
        pageType: 'page', locale: 'en', audience: 'public',
        seo: { metaTitle: 'Online learning ' + slug, metaDescription: 'Discover algebra, fractions and more with a teacher.', canonicalUrl }
      } });
      expect(created.ok(),await created.text()).toBeTruthy();
      const body = await created.json();
      const row = body.data ?? body;
      if (!draft) {
        const result = await request.post(url + '/' + row.pageId + '/publish', { headers, data: { expectedRevision: row.revision } });
        expect(result.ok(),await result.text()).toBeTruthy();
      }
    };
    await publish('math-guide');
    await publish('math-alias', origin + '/pages/math-guide?ref=test#intro');
    await publish('hidden-guide', undefined, true);
    await publish('external', 'https://example.org/foreign');
    const teacherSignIn = await request.post(api.origin + '/api/v1/auth/login', {
      data: { email: api.users.teacher.email, password: api.password }
    });
    const teacherAuth = await teacherSignIn.json();
    const schedule = async (path: string, data: object) => {
      const response = await request.post(api.origin + '/api/v1/bookings/teacher/' + path, {
        headers: { authorization: 'Bearer ' + (teacherAuth.data ?? teacherAuth).accessToken }, data
      });
      expect(response.ok(), await response.text()).toBe(true);
      const body = await response.json();
      return body.data ?? body;
    };
    const offer = await schedule('offers', {
      title: 'Work through algebra', description: 'Practice with worked examples.', amountMinor: 2500,
      currency: 'EUR', durationMinutes: 30, active: true
    });
    await schedule('slots', {
      offerId: offer.id, startsAt: new Date(Math.ceil((Date.now() + 96 * 3600000) / 300000) * 300000).toISOString()
    });
    const id = api.users.teacher.id;
    const profile = '/teachers/' + id;
    const hidden = '/teachers/' + api.users.secondTeacher.id;
    const users = api.connection.db.collection('users');
    await users.updateOne({ _id: new mongoose.Types.ObjectId(id) }, {
      $set: { skills: ['Mathematics', 'Python'], teachingCountries: ['GB'], location: 'Germany', bio: 'I help students who also study chemistry.' }
    });
    await users.updateOne({ _id: new mongoose.Types.ObjectId(api.users.secondTeacher.id) }, {
      $set: { publicProfileEnabled: false, skills: ['Chemistry'], teachingCountries: ['DE'] }
    });
    const subject = '/subjects/mathematics';
    const location = '/locations/united-kingdom';
    expect((await get('/api/v1/teachers?guide=unknown')).status()).toBe(400);
    const sitemap = await get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()['content-type']).toContain('application/xml');
    const xml = await sitemap.text();
    await info.attach('sitemap.xml', { body: xml, contentType:'application/xml' });
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of ['/', '/about', '/pricing', '/teachers', '/subjects', '/locations', subject, location, '/subjects/python', '/subjects/coding', profile, '/resources/learning-mathematics-online', '/pages/math-guide', '/pages/external', '/download']) {
      expect(urls).toContain(origin + url);
    }
    for (const url of [hidden, '/subjects/chemistry', '/locations/germany', '/teacher/dashboard', '/student/login', '/terms', '/pages/hidden-guide', '/pages/math-alias']) {
      expect(urls).not.toContain(origin + url);
    }
    const anonymous = await browser.newContext({ javaScriptEnabled: false, reducedMotion: 'reduce', viewport: { width: 1320, height: 850 } });
    const crawler = await anonymous.newPage();
    await crawler.route('https://**/*', route => route.abort());
    const canonical = (page: Page) => page.locator('link[rel="canonical"]');
    const robots = (page: Page) => page.locator('meta[name="robots"]');
    const schema = (page: Page) => page.locator('head script[type="application/ld+json"]');
    const socialTags = 'meta[property^="og:"],meta[name^="twitter:"],#public-schema';
    const previews = new Set<string>();
    const checkShare = async (page: Page, url: string, type: string) => {
      const og = (key: string) => page.locator('meta[property="og:' + key + '"]');
      const twitter = (key: string) => page.locator('meta[name="twitter:' + key + '"]');
      await expect(og('url')).toHaveAttribute('content', url);
      await expect(og('type')).toHaveAttribute('content', type);
      await expect(og('title')).toHaveAttribute('content', await page.title());
      await expect(twitter('card')).toHaveAttribute('content', 'summary_large_image');
      for (const field of ['image', 'image:alt', 'title', 'description']) {
        const value = await og(field).getAttribute('content');
        expect(value?.trim()).toBeTruthy();
        await expect(twitter(field)).toHaveAttribute('content', value!);
      }
      const image = (await og('image').getAttribute('content'))!;
      expect(image.startsWith(origin + '/assets/brand/share-')).toBe(true);
      if (!previews.has(image)) {
        const png = await request.get(image);
        expect(png.status()).toBe(200);
        expect(png.headers()['content-type']).toContain('image/png');
        const bytes = await png.body();
        expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
        expect(bytes.length).toBeLessThan(150000);
        previews.add(image);
      }
      const parsed = JSON.parse((await schema(page).textContent())!);
      expect(parsed['@context']).toBe('https://schema.org');
      expect(parsed['@graph']).toContainEqual(expect.objectContaining({
        '@type': 'Organization', name: 'Sapiovian', url: origin + '/', logo: origin + '/assets/brand/sapiovian-mark.png'
      }));
      expect(parsed['@graph']).toContainEqual(expect.objectContaining({ '@id': url + '#page', url }));
      return parsed['@graph'].find((node: Record<string, string>) => node['@id'] === url + '#page');
    };
    for (const url of urls) {
      const response = await crawler.goto(url!, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), url).toBe(200);
      await expect(canonical(crawler)).toHaveAttribute('href', url!);
      await expect(robots(crawler)).toHaveAttribute('content', 'index, follow');
      await expect(crawler.locator('main h1').first()).toBeVisible();
      await expect(crawler.locator('body')).not.toContainText('<link rel="stylesheet"');
      await expect(crawler.locator('meta[name="description"]')).toHaveAttribute('content', /\S.{20}/);
      const data = await checkShare(crawler, url!, url === origin + profile ? 'profile' :
        url!.startsWith(origin + '/resources/') ? 'article' : 'website');
      await expect(crawler.locator('link[rel="preload"][as="font"]')).toHaveCount(url === origin + '/' ? 3 : 0);
      if (url === origin + '/') {
        await expect(crawler.locator('main h1')).toContainText('Make sense of it.');
        await crawler.screenshot({path:info.outputPath('home-no-js.png')});
      }
      if (url === origin + subject || url === origin + location) {
        expect(data['@type']).toBe('CollectionPage');
        expect(data.breadcrumb.itemListElement.map((entry: {item: string}) => entry.item))
          .toEqual([origin + '/', origin + (url === origin + subject ? '/subjects' : '/locations'), url]);
        expect(data.mainEntity['@type']).toBe('ItemList');
        expect(data.mainEntity.itemListElement).toMatchObject([{ name: 'Avery Morgan', url: origin + profile }]);
        await expect(crawler.locator('sfu-teacher-card')).toHaveCount(1);
        await expect(crawler.locator('sfu-teacher-card a[href="' + profile + '"]')).toBeVisible();
        await expect(crawler.locator('sfu-teacher-card')).toContainText('€30.00 EUR');
        await crawler.screenshot({ path: info.outputPath((url === origin + subject ? 'subject' : 'location') + '-ssr.png') });
      }
      if (url === origin + profile) {
        await expect(crawler).toHaveTitle(/Avery Morgan.*Mathematics/);
        expect(data['@type']).toBe('ProfilePage');
        expect(data.mainEntity).toMatchObject({ '@type': 'Person', name: 'Avery Morgan', url });
        expect(data.mentions).toContainEqual(expect.objectContaining({
          '@type': 'Service', name: offer.title, provider: { '@id': data.mainEntity['@id'] },
          offers: { '@type': 'Offer', price: offer.price.amountMinor / 100, priceCurrency: 'EUR', url }
        }));
        await expect(crawler.getByRole('heading', { name: offer.title })).toBeVisible();
        await crawler.screenshot({path:info.outputPath('profile-no-js.png')});
      }
      if (url === origin + '/teachers') {
        await expect(crawler.locator('main a[href="' + profile + '"]').first()).toBeAttached();
        await crawler.screenshot({path:info.outputPath('directory-no-js.png')});
      }
    }
    expect(previews.size).toBe(3);
    await crawler.goto(origin + '/pages/math-alias');
    await expect(canonical(crawler)).toHaveAttribute('href', origin + '/pages/math-guide');
    await expect(crawler).toHaveTitle('Online learning math-alias | Sapiovian');
    await checkShare(crawler, origin + '/pages/math-guide', 'website');
    const excludedUrls = ['/student/login', '/teacher/dashboard', '/class-session', '/bookings', '/account/billing', '/desktop/login', '/reset-password?token=private-token', '/terms'];
    for (const url of excludedUrls) {
      const response = await get(url);
      expect(response.status(),url).toBe(200);
      expect(response.headers()['x-robots-tag'],url).toContain('noindex');
      const html = await response.text();
      expect(html).not.toMatch(/rel="canonical"|private-token|property="og:|name="twitter:|application\/ld\+json/);
      // The unfinalized policy is a public noindex page with a currency selector.
      if (url !== '/terms') expect(html).not.toContain('publicDiscovery');
      expect(html).toContain('content="noindex, follow"');
    }
    for (const url of [hidden, '/subjects/germany', '/locations/mathematics', '/subjects/unknown', '/pages/hidden-guide', '/teachers/not-a-valid-id', '/resources/missing', '/nothing-here']) {
      const response = await crawler.goto(origin + url);
      expect(response?.status(),url).toBe(404);
      await expect(robots(crawler)).toHaveAttribute('content', /noindex/);
      await expect(crawler.locator(socialTags)).toHaveCount(0);
      await expect(canonical(crawler)).toHaveCount(0);
    }
    for (const path of ['/subjects/chemistry', '/locations/germany']) {
      const response = await crawler.goto(origin + path);
      expect(response?.status()).toBe(200);
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      await expect(crawler.locator('main')).toContainText('No teachers currently list');
      await expect(crawler.locator(socialTags)).toHaveCount(0);
      await expect(canonical(crawler)).toHaveCount(0);
    }
    await anonymous.close();
    const interactive = await browser.newContext({ viewport: {width: 390, height: 844}, reducedMotion: 'reduce' });
    const page = await interactive.newPage();
    await page.route('https://**/*', route => route.abort());
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/not-a-route');
    await expect(page.getByRole('heading', { name:'Page not found' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path:info.outputPath('missing-mobile.png')});
    const audit = await new AxeBuilder({page}).include('main').analyze();
    expect(audit.violations.filter(v=>['serious','critical'].includes(v.impact || ''))).toEqual([]);
    await page.locator('main a[href="/teachers"]').click();
    await expect(canonical(page)).toHaveAttribute('href',origin + '/teachers');
    await page.locator('main a[href="' + profile + '"]').first().click();
    await expect(page).toHaveTitle(/Avery Morgan/);
    await expect(canonical(page)).toHaveAttribute('href',origin + profile);
    await expect.poll(() => schema(page).textContent()).toContain(offer.title);
    await checkShare(page, origin + profile, 'profile');
    await page.screenshot({path:info.outputPath('profile-mobile.png')});
    await page.setViewportSize({width:1400,height:920});
    await page.goto(origin + '/pages/math-alias');
    await expect(page.locator('sfu-public-cms-page main')).toHaveAttribute('aria-busy', 'false');
    await expect(canonical(page)).toHaveAttribute('href', origin + '/pages/math-guide');
    await expect(page).toHaveTitle('Online learning math-alias | Sapiovian');
    for (const [path, name] of [['/subjects', 'subjects'], [subject, 'math'], ['/locations', 'locations'], [location, 'uk']] as const) {
      await page.goto(origin + path + '?utm_source=review');
      await expect(canonical(page)).toHaveAttribute('href', origin + path);
      await expect(page.locator('sfu-teacher-guide')).toBeVisible();
      if (path === location || path === subject) await expect(page.locator('sfu-teacher-card time')).toBeVisible();
      if (info.project.name === 'chromium') {
        for (const [theme, width] of [['light', 1366], ['dark', 390], ['light', 320]] as const) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
          await page.evaluate(async () => {
            await document.fonts.ready;
            await Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
          });
          await page.mouse.move(1, 1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
          await page.screenshot({ path: info.outputPath(name + '-' + width + '.png'), fullPage: true });
          if (width !== 320) {
            const result = await new AxeBuilder({page}).include('main').analyze();
            expect(result.violations.filter(v => ['critical', 'serious'].includes(v.impact || ''))).toEqual([]);
          }
        }
      }
    }
    await page.setViewportSize({width: 1400, height: 920});
    await page.getByRole('link', { name: 'Compare teachers' }).click();
    await expect(page).toHaveURL(origin + '/teachers?guide=united-kingdom');
    await expect(page.getByRole('button', { name: 'Remove filter: United Kingdom' })).toBeVisible();
    await expect(page.locator('sfu-teacher-card')).toHaveCount(1);
    await page.locator('main a[href="/subjects"]').first().click();
    await page.locator('main a[href="' + subject + '"]').first().click();
    await expect(page.locator('main h1')).toHaveText('Online mathematics teachers');
    await page.locator('main a[href="/subjects/chemistry"]').click();
    await expect(page.locator('main')).toContainText('No teachers currently list');
    await expect(page.locator(socialTags)).toHaveCount(0);
    await page.route('**/api/v1/teachers?*', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await page.locator('main a[href="/subjects/python"]').click();
    await expect(page.getByRole('alert').filter({ hasText: 'couldn’t load the teacher directory' })).toBeVisible();
    await expect(page.locator(socialTags)).toHaveCount(0);
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(canonical(page)).toHaveAttribute('href', origin + '/subjects/python');
    await expect(schema(page)).toHaveCount(1);
    await page.getByRole('link', { name: 'View profile for Avery Morgan' }).click();
    await expect(canonical(page)).toHaveAttribute('href', origin + profile);
    await page.goto(origin + '/teachers?q=math&utm_source=test');
    await expect(canonical(page)).toHaveAttribute('href',origin + '/teachers');
    await page.locator('sfu-header a[href="/student/login"],sfu-header a[href="/login"]').first().click();
    await expect(robots(page)).toHaveAttribute('content', /noindex/);
    await expect(canonical(page)).toHaveCount(0);
    await expect(page.locator(socialTags)).toHaveCount(0);
    await page.goto(origin + '/rooms/demo');
    await expect(page).toHaveURL(/student\/login/);
    await expect(page.locator(socialTags)).toHaveCount(0);
    await page.evaluate(token => sessionStorage.setItem('native-sfu.auth.accessToken', token),
      (teacherAuth.data ?? teacherAuth).accessToken);
    await page.goto(origin + '/rooms/demo');
    await expect(page.locator('sfu-room')).toBeAttached();
    await expect(page.locator(socialTags)).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(logs).not.toMatch(/Sapiovian error|rendering failed|ReferenceError/);
    if (info.project.name === 'chromium') {
      const stdout = await promisify(execFile)(process.execPath, ['scripts/seo-monitor.mjs'], {
        env: { ...process.env, SEO_MONITOR_URL: origin }, timeout: 80000
      }).then(result => result.stdout, error => {
        if (!error.stdout) throw error;
        return error.stdout as string;
      });
      await info.attach('seo-monitor.json', { body: stdout, contentType: 'application/json' });
      const report = JSON.parse(stdout);
      expect(report.failures).toEqual([]);
      console.log('SEO monitor checked ' + report.checked.length + ' responses and ' + report.sitemapUrlsInspected + ' sitemap entries');
      expect(report.sitemapUrlsInspected).toBe(urls.length);
      expect(report.checked).toContainEqual({ path: subject, status: 200 });
      expect(report.checked).toContainEqual({ path: location, status: 200 });
      expect(report.checked).toContainEqual({ path: '/subjects/chemistry', status: 200 });
      expect(report.checked).toContainEqual({ path: '/locations/germany', status: 200 });
      await users.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { publicProfileEnabled: false } });
      const removed = await get(subject);
      expect(removed.headers()['x-robots-tag']).toContain('noindex');
      expect(await removed.text()).not.toContain('Avery Morgan');
      // Check the live sitemap source independently of the five-minute XML cache.
      const directoryIndex = async () => {
        const response = await get('/api/v1/teachers/sitemap');
        expect(response.status()).toBe(200);
        const body = await response.json();
        return body.data ?? body;
      };
      expect(await directoryIndex()).toMatchObject({ ids: [], guides: [] });
      await users.updateOne({ _id: new mongoose.Types.ObjectId(id) }, {
        $set: { publicProfileEnabled: true, skills: [...SUBJECT_GUIDES], teachingCountries: Object.values(MARKET_GUIDES) }
      });
      const allGuides = [...SUBJECT_GUIDES, ...Object.keys(MARKET_GUIDES)];
      const published = await directoryIndex();
      expect(published.ids).toEqual([id]);
      expect(published.guides.sort()).toEqual(allGuides.sort());
      for (const key of allGuides) {
        const path = (Object.hasOwn(MARKET_GUIDES, key) ? '/locations/' : '/subjects/') + key;
        const guide = await get(path);
        expect(guide.status(), path).toBe(200);
        expect(guide.headers()['x-robots-tag'], path).toBeUndefined();
        const html = await guide.text();
        expect(html, path).toContain('href="' + origin + path + '"');
        expect(html, path).toContain('href="' + profile + '"');
      }
    }
    await interactive.close();
  } finally {
    if (app.exitCode === null && app.signalCode === null) {
      const done = once(app, 'exit');
      app.kill('SIGTERM');
      await done;
    }
    await info.attach('renderer.log', { body: logs, contentType:'text/plain' });
    await web.stop();
    await api.stop();
  }
});
