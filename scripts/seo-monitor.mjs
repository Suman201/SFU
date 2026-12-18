import { parse } from 'parse5';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { pathToFileURL } from 'node:url';

const discovery = ['/teachers', '/subjects', '/locations'];
// Keep a mistaken crawl configuration from turning a daily probe into a bulk download.
const maxGuides = 32;
const guidePath = /^\/(subjects|locations)\/[a-z0-9-]{1,120}$/;
const publicPath = /^\/(?:about|how-it-works|for-teachers|classroom|pricing|lesson-delivery|contact-us|help|faq|terms|privacy-policy|refund-policy|download|teachers(?:\/[a-f0-9]{24})?|pages\/[a-z0-9-]+|(?:subjects|locations|resources)(?:\/[a-z0-9-]+)?)?$/;
const requireCheck = (condition, reason) => {
  if (!condition) throw new Error(reason);
};

export function siteOrigin(value) {
  const url = new URL(value);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  requireCheck((url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
    'Set SEO_MONITOR_URL to the canonical HTTPS origin or a local test server.');
  return url.origin;
}

export function parseSitemap(xml, site, allowIndex = true) {
  requireCheck(!/<!DOCTYPE|<!ENTITY/i.test(xml) && XMLValidator.validate(xml) === true, 'Invalid sitemap XML');
  const parsed = new XMLParser({ parseTagValue: false, processEntities: false }).parse(xml);
  const index = !!parsed.sitemapindex;
  requireCheck(!index || allowIndex, 'Nested sitemap index');
  const nodes = index ? parsed.sitemapindex.sitemap : parsed.urlset?.url;
  const paths = new Set();
  for (const row of [nodes].flat()) {
    const value = row?.loc;
    requireCheck(typeof value === 'string' && value.startsWith(site + '/'), 'Missing or external sitemap URL');
    const path = value.slice(site.length);
    requireCheck(index ? /^\/sitemap-[1-9]\d*\.xml$/.test(path) : publicPath.test(path),
      'Unexpected, filtered or private sitemap URL');
    requireCheck(!paths.has(path), 'Duplicate URL in sitemap');
    paths.add(path);
  }
  return { index, paths: [...paths] };
}

function elements(root, tag) {
  const found = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (node.tagName === tag) found.push(node);
    if (node.childNodes) stack.push(...node.childNodes);
  }
  return found;
}
const attr = (node, key) => node.attrs.find(item => item.name === key)?.value;
// Angular emits comment nodes alongside rendered headings.
const text = node => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(text).join('').trim();

export function checkDocument(html, url, excluded = false) {
  const doc = parse(html);
  const [head] = elements(doc, 'head');
  const tags = elements(head, 'meta');
  const meta = key => {
    const matches = tags.filter(tag => (attr(tag, 'name') ?? attr(tag, 'property')) === key);
    requireCheck(matches.length === 1 && attr(matches[0], 'content')?.trim(), 'Missing or duplicate ' + key);
    return attr(matches[0], 'content');
  };
  const links = elements(head, 'link').filter(tag => attr(tag, 'rel') === 'canonical');
  const schemas = elements(head, 'script').filter(tag => attr(tag, 'type') === 'application/ld+json');
  if (excluded) {
    requireCheck(/\bnoindex\b/i.test(meta('robots')) && !links.length && !schemas.length &&
      !tags.some(tag => /^og:|^twitter:/.test(attr(tag, 'name') ?? attr(tag, 'property'))), 'Indexable or shareable private/error page');
    return;
  }
  const titles = elements(head, 'title');
  const headings = elements(doc, 'main').flatMap(main => elements(main, 'h1'));
  requireCheck(titles.length === 1 && text(titles[0]) && headings.length === 1 && text(headings[0]), 'Missing or duplicate title or main H1');
  const title = text(titles[0]);
  const description = meta('description');
  requireCheck(/\bindex\b/i.test(meta('robots')) && !/\b(noindex|none)\b/i.test(meta('robots')), 'Public page blocked');
  requireCheck(links.length === 1 && attr(links[0], 'href') === url, 'Incorrect canonical');
  const image = meta('og:image');
  const { origin, pathname } = new URL(url);
  requireCheck(image.startsWith(origin + '/assets/brand/') && /^\/assets\/brand\/share-[a-z]+\.png$/.test(image.slice(origin.length)),
    'Unexpected share image');
  requireCheck(meta('og:url') === url && meta('og:title') === title && meta('og:description') === description &&
    meta('twitter:card') === 'summary_large_image' && meta('twitter:image') === image &&
    meta('twitter:title') === title && meta('twitter:description') === description, 'Social metadata mismatch');
  requireCheck(schemas.length === 1, 'Missing or duplicate JSON-LD');
  const data = JSON.parse(text(schemas[0]));
  const page = data['@graph']?.find(row => row['@id'] === url + '#page');
  requireCheck(data['@context'] === 'https://schema.org' && page?.url === url &&
    page.description === description && data['@graph'].some(row => row['@type'] === 'Organization'), 'Invalid page JSON-LD');
  if (pathname.startsWith('/teachers/')) {
    requireCheck(page['@type'] === 'ProfilePage' && page.mainEntity?.['@type'] === 'Person' && page.mainEntity.name, 'Missing teacher schema');
  }
  const guides = [];
  if (/^\/(subjects|locations)(\/|$)/.test(pathname)) {
    const crumbs = page.breadcrumb?.itemListElement;
    const items = page.mainEntity?.itemListElement;
    const targets = new Set(elements(doc, 'a').map(node => attr(node, 'href')));
    requireCheck(page['@type'] === 'CollectionPage' && crumbs?.at(-1)?.item === url &&
      page.mainEntity?.['@type'] === 'ItemList' && items?.length &&
      items.every(item => item.url?.startsWith(origin + '/') && targets.has(item.url.slice(origin.length))),
      'Guide links and JSON-LD disagree');
    if (pathname === '/subjects' || pathname === '/locations') {
      for (const { url: link } of items) {
        const path = link.slice(origin.length);
        requireCheck(guidePath.test(path) && path.startsWith(pathname + '/'), 'Unexpected guide link');
        guides.push(path);
      }
      requireCheck(guides.length <= maxGuides && new Set(guides).size === guides.length, 'Duplicate or excessive guide links');
    }
  }
  return { image, title, guides };
}

// Always cover the hubs and all published guides. Rotate the sample of profiles
// and large sitemap shards so the scheduled probe has bounded production cost.
export function samplePaths(paths, day) {
  const fixed = paths.filter(path => !path.includes('/', 1) || /^\/(subjects|locations)\//.test(path));
  const selected = new Set(fixed);
  for (const prefix of ['/teachers/', '/resources/', '/pages/']) {
    const pool = paths.filter(path => path.startsWith(prefix));
    for (let i = 0; i < Math.min(pool.length, 4); i++) selected.add(pool[(day * 4 + i) % pool.length]);
  }
  return [...selected];
}

export async function monitor(value, request = fetch, day = Math.floor(Date.now() / 86400000)) {
  const site = siteOrigin(value);
  const checked = [], failures = [], images = new Set(), paths = new Set();
  async function read(path, status, mime, maxBytes = 3_000_000) {
    const response = await request(site + path, {
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(10000),
      headers: { 'user-agent': 'Sapiovian-SEO-Monitor/1.0' }
    });
    checked.push({ path, status: response.status });
    requireCheck(response.status === status, path + ' returned HTTP ' + response.status);
    requireCheck(response.headers.get('content-type')?.includes(mime), path + ' has the wrong content type');
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      requireCheck(bytes <= maxBytes, path + ' is too large');
      chunks.push(chunk);
    }
    return { headers: response.headers, body: Buffer.concat(chunks) };
  }
  const check = async (label, action) => {
    try { await action(); }
    catch (error) { failures.push({ path: label, reason: error.message.slice(0, 190) }); }
  };
  await check('/robots.txt', async () => {
    const rules = (await read('/robots.txt', 200, 'text/plain')).body.toString();
    requireCheck(/^User-agent:\s*\*\s*$/im.test(rules) && !/^Disallow:\s*\/\s*$/im.test(rules) &&
      rules.split(/\r?\n/).includes('Sitemap: ' + site + '/sitemap.xml'), 'Robots directives or sitemap declaration changed');
  });
  let primary = ['/', '/resources', ...discovery];
  await check('/sitemap.xml', async () => {
    const sitemap = async (path, index) => parseSitemap((await read(path, 200, 'xml', 52_428_800)).body.toString(), site, index);
    const root = await sitemap('/sitemap.xml', true);
    if (root.index) {
      const rest = root.paths.slice(1);
      const parts = [root.paths[0], ...(rest.length ? [rest[day % rest.length]] : [])];
      for (const part of parts) {
        for (const path of (await sitemap(part, false)).paths) {
          requireCheck(!paths.has(path), 'Duplicate across sitemap shards');
          paths.add(path);
        }
      }
    } else root.paths.forEach(path => paths.add(path));
    // A release pause omits the entire directory, including profiles and guides.
    // A missing hub alone, ordinary outage, redirect or generic error still fails the probe.
    if (![...paths].some(path => /^\/(teachers|locations|subjects)(\/|$)/.test(path))) {
      for (const path of discovery) {
        const { headers, body } = await read(path, 503, 'text/html');
        const html = body.toString();
        requireCheck(/\bnoindex\b/i.test(headers.get('x-robots-tag')) && html.includes('<sfu-release-paused'),
          'Missing discovery pages without a verified release pause');
        checkDocument(html, site + path, true);
      }
      primary = ['/', '/resources'];
    }
    for (const primaryPath of primary) requireCheck(paths.has(primaryPath), 'Missing ' + primaryPath);
  });
  const titles = new Set();
  const linkedGuides = new Set();
  const listedGuides = new Set();
  for (const path of new Set([...primary, ...samplePaths([...paths], day)])) {
    if (/^\/(subjects|locations)\//.test(path)) {
      if (!guidePath.test(path) || listedGuides.size >= maxGuides) {
        failures.push({ path: '/sitemap.xml', reason: 'Invalid or excessive guide URLs' });
        break;
      }
      listedGuides.add(path);
    }
    await check(path, async () => {
      const { headers, body } = await read(path, 200, 'text/html');
      requireCheck(!/\b(noindex|none)\b/i.test(headers.get('x-robots-tag')), 'HTTP blocks indexing');
      const page = checkDocument(body.toString(), site + path);
      if (!path.startsWith('/teachers/')) {
        requireCheck(!titles.has(page.title), 'Duplicate page title');
        titles.add(page.title);
      }
      for (const guide of page.guides) linkedGuides.add(guide);
      images.add(page.image.slice(site.length));
    });
  }
  // A guide with no matching teachers is linked from its hub but excluded from the sitemap.
  // Check both directions so a lost sitemap entry cannot silently disappear from monitoring.
  for (const path of listedGuides) {
    if (!linkedGuides.has(path)) failures.push({ path, reason: 'Sitemap guide missing from its directory' });
  }
  for (const path of linkedGuides) {
    if (listedGuides.has(path)) continue;
    await check(path, async () => {
      const { headers, body } = await read(path, 200, 'text/html');
      requireCheck(/\bnoindex\b/i.test(headers.get('x-robots-tag')), 'Indexable guide missing from sitemap');
      checkDocument(body.toString(), site + path, true);
    });
  }
  for (const path of images) await check(path, async () => {
    const { body } = await read(path, 200, 'image/png');
    requireCheck(body.length >= 24 && body.readUInt32BE(0) === 0x89504e47 &&
      body.readUInt32BE(16) === 1200 && body.readUInt32BE(20) === 630, 'Invalid preview image');
  });
  for (const [path, status] of [['/student/login', 200], ['/account/billing', 200], ['/subjects/invalid-guide-check', 404]]) {
    await check(path, async () => {
      const { headers, body } = await read(path, status, 'text/html');
      requireCheck(/\bnoindex\b/i.test(headers.get('x-robots-tag')), 'Missing noindex header');
      checkDocument(body.toString(), site + path, true);
    });
  }
  return { site, checkedAt: new Date().toISOString(), sitemapUrlsInspected: paths.size, checked, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.SEO_MONITOR_URL) throw new Error('Set SEO_MONITOR_URL to the deployed canonical site origin.');
  const report = await monitor(process.env.SEO_MONITOR_URL);
  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length) process.exitCode = 1;
}
