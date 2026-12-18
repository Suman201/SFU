import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDocument, monitor, parseSitemap, samplePaths, siteOrigin } from '../../scripts/seo-monitor.mjs';

const site = 'https://class.example';
const url = site + '/subjects/english';
const image = site + '/assets/brand/share-teachers.png';
const meta = {
  robots: 'index, follow', description: 'Practise a conversation.', 'og:url': url,
  'og:title': 'English', 'og:description': 'Practise a conversation.', 'og:image': image,
  'twitter:card': 'summary_large_image', 'twitter:title': 'English',
  'twitter:description': 'Practise a conversation.', 'twitter:image': image
};
const schema = {
  '@context': 'https://schema.org',
  '@graph': [{ '@type': 'Organization' }, {
    '@id': url + '#page', '@type': 'CollectionPage', url, description: meta.description,
    breadcrumb: { itemListElement: [{ item: url }] },
    mainEntity: { '@type': 'ItemList', itemListElement: [{ url: site + '/teachers/avery' }] }
  }]
};
const html = '<head><title>English</title><link rel="canonical" href="' + url + '">' +
  Object.entries(meta).map(([key, value]) => '<meta name="' + key + '" content="' + value + '">').join('') +
  '<script type="application/ld+json">' + JSON.stringify(schema) + '</script></head>' +
  '<body><main><h1><!--container--><span>Find a teacher</span></h1><a href="/teachers/avery">Profile</a></main></body>';

test('only a secure origin or local fixture can be monitored', () => {
  assert.equal(siteOrigin(site + '/'), site);
  assert.equal(siteOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
  for (const value of ['https://user:secret@public.example', 'http://public.example', site + '/login', site + '?token=test']) {
    assert.throws(() => siteOrigin(value));
  }
});

test('malformed, nested, private and cross-origin sitemap locations fail closed', () => {
  const sitemap = entries => '<urlset>' + entries.map(entry => '<url><loc>' + entry + '</loc></url>').join('') + '</urlset>';
  assert.deepEqual(parseSitemap(sitemap([url]), site), { index: false, paths: ['/subjects/english'] });
  const index = '<sitemapindex><sitemap><loc>' + site + '/sitemap-2.xml</loc></sitemap></sitemapindex>';
  assert.equal(parseSitemap(index, site).index, true);
  assert.throws(() => parseSitemap(index, site, false));
  for (const bad of [sitemap([url, url]), sitemap([site + '/account/settings']), sitemap([site + '/teachers?q=math']),
    sitemap([site + '.evil.test/teachers']), '<!DOCTYPE html>' + sitemap([url]), '<urlset></url>']) {
    assert.throws(() => parseSitemap(bad, site));
  }
});

test('the daily sample includes all guides and rotates large teacher directories', () => {
  const paths = ['/subjects', '/locations/italy', ...Array.from({ length: 10 }, (_, i) => '/teachers/' + i)];
  const today = samplePaths(paths, 0);
  assert.deepEqual(today.slice(0, 2), paths.slice(0, 2));
  assert.equal(today.length, 6);
  assert.notDeepEqual(today, samplePaths(paths, 1));
});

test('missing crawlable content or inconsistent metadata fails the monitor', () => {
  assert.equal(checkDocument(html, url).image, image);
  for (const broken of [
    html.replace('index, follow', 'noindex'), html.replace('canonical', 'alternate'),
    html.replace('twitter:image', 'removed'), html.replace('<h1>', '<p>'),
    html.replace('application/ld+json', 'text/plain'), html.replace('href="/teachers/avery"', 'href="/teachers"'),
    html.replace('</head>', '<title>Duplicate</title></head>')
  ]) assert.throws(() => checkDocument(broken, url));
  assert.throws(() => checkDocument(html, url, true));
  checkDocument('<meta name="robots" content="noindex, follow">', site + '/student/login', true);
});

test('guide directories only provide bounded links within the same section', () => {
  const hub = site + '/subjects';
  const directory = html.replaceAll(url, hub).replaceAll('/teachers/avery', '/subjects/english');
  assert.deepEqual(checkDocument(directory, hub).guides, ['/subjects/english']);
  for (const path of ['/locations/france', '/student/login', '/subjects/../account', '/subjects/english?q=abc']) {
    assert.throws(() => checkDocument(directory.replaceAll('/subjects/english', path), hub), /Unexpected guide link/);
  }
});

test('a guide linked by a directory cannot disappear silently from the sitemap', async () => {
  const hub = site + '/subjects';
  const directory = html.replaceAll(url, hub).replaceAll('/teachers/avery', '/subjects/english');
  const report = await monitor(site, async target => {
    if (target === hub || target === url) return new Response(target === hub ? directory : html, {
      headers: { 'content-type': 'text/html' }
    });
    return new Response('unavailable', { status: 503 });
  });
  assert.ok(report.failures.some(issue => issue.path === '/subjects/english' && /missing from sitemap/.test(issue.reason)));
});

test('the monitor records independent failures without following links off the site', async () => {
  const calls = [];
  const report = await monitor(site, async (target, options) => {
    calls.push(target);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    if (target.endsWith('sitemap.xml')) return new Response('<urlset><url><loc>https://elsewhere.example/</loc></url></urlset>', {
      headers: { 'content-type': 'application/xml' }
    });
    return new Response('unavailable', { status: 503 });
  });
  assert.ok(calls.every(path => path.startsWith(site + '/')));
  assert.ok(report.failures.some(issue => issue.path === '/sitemap.xml' && /external/.test(issue.reason)));
  assert.ok(report.failures.some(issue => issue.path === '/teachers' && /503/.test(issue.reason)));
});

test('a missing directory requires a confirmed pause on every hub', async () => {
  for (const mode of ['paused', 'outage', 'missing-header', 'partial']) {
    const report = await monitor(site, async target => {
      if (target.endsWith('/sitemap.xml')) return new Response(
        '<urlset><url><loc>' + site + '/</loc></url><url><loc>' + site + '/resources</loc></url></urlset>',
        { headers: { 'content-type': 'application/xml' } });
      if (['/teachers', '/locations', '/subjects'].includes(new URL(target).pathname)) {
        const verified = mode !== 'outage' && !(mode === 'partial' && target.endsWith('/locations'));
        return new Response('<meta name="robots" content="noindex">' +
          (verified ? '<sfu-release-paused></sfu-release-paused>' : 'unavailable'), {
          status: 503, headers: { 'content-type': 'text/html', 'x-robots-tag': mode === 'missing-header' ? '' : 'noindex' }
        });
      }
      return new Response('unavailable', { status: 503 });
    });
    assert.equal(report.failures.some(issue => issue.path === '/sitemap.xml'), mode !== 'paused', mode);
  }
});
