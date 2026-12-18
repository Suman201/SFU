import { SFU_PROTOCOL_HEADER, SFU_PROTOCOL_VERSION, type CmsPageListResponse } from '@native-sfu/contracts';
import { canonicalPath, guideKeys, guidePath, information, pagePath } from './app/features/content/public-urls';
import { RESOURCE_INDEX, resourceUrl } from './app/features/content/resource-index';

const pageSize = 40000;
const xml = (tag: string, values: string[]) => {
  const entry = tag === 'urlset' ? 'url' : 'sitemap';
  const nodes = values.map(url => '<' + entry + '><loc>' +
    url.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
    '</loc></' + entry + '>').join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<' + tag +
    ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + nodes + '\n</' + tag + '>';
};

async function collect(site: string, apiOrigin: string) {
  const signal = AbortSignal.timeout(20000);
  async function read<T>(path: string): Promise<T> {
    const response = await fetch(apiOrigin + '/api/v1/' + path, {
      signal, redirect: 'error', headers: { [SFU_PROTOCOL_HEADER]: String(SFU_PROTOCOL_VERSION) }
    });
    if (!response.ok) throw new Error('Public index source unavailable (' + response.status + ')');
    const row = await response.json() as { data?: T };
    return row.data ?? (row as T);
  }

  const paths = new Set(['/', '/teachers', '/subjects', '/locations', '/download', ...information.map(pagePath),
    ...RESOURCE_INDEX.map(item => resourceUrl(item.slug))]);
  // Include policies only when actually published. Prefer built-in paths over /pages aliases.
  const seen = new Map<string, string>();
  for (let page = 1; ; page++) {
    const result = await read<CmsPageListResponse>('cms/pages?locale=en&limit=100&page=' + page);
    if (!Number.isInteger(result.total) || result.page !== page || !Array.isArray(result.items)) {
      throw new Error('Incomplete CMS index');
    }
    for (const item of result.items) {
      if (!['public', 'all'].includes(item.audience) || item.status !== 'published' ||
        item.locale !== 'en' || !/^[a-z0-9-]{1,120}$/.test(item.slug)) continue;
      const path = pagePath(item.slug);
      if (seen.has(path) && item.audience !== 'all') continue;
      seen.set(path, canonicalPath(path, item.seo?.canonicalUrl, site));
    }
    if (page * result.limit >= result.total) break;
    if (!result.items.length || page >= 10000) throw new Error('Incomplete CMS pagination');
  }
  for (const [path, target] of seen) {
    if (target !== path) paths.delete(path);
    else paths.add(path);
  }

  let cursor: string | null = null;
  do {
    const result: { ids: string[]; next: string | null; guides?: unknown; discoveryPaused?: boolean } = await read('teachers/sitemap' + (cursor ? '?after=' + cursor : ''));
    if (!Array.isArray(result.ids) || result.ids.some(id => !/^[a-f0-9]{24}$/.test(id)) ||
      (result.next !== null && (!result.next || result.next !== result.ids.at(-1) || (cursor && result.next <= cursor)))) {
      throw new Error('Invalid public teacher index');
    }
    if (result.discoveryPaused) {
      for (const path of ['/teachers', '/subjects', '/locations']) paths.delete(path);
    }
    if (!cursor && result.guides !== undefined) {
      const guides = result.guides;
      if (!Array.isArray(guides)) throw new Error('Invalid teacher guides');
      for (const key of guideKeys) if (guides.includes(key)) paths.add(guidePath(key));
    }
    for (const id of result.ids) paths.add('/teachers/' + id);
    cursor = result.next;
  } while (cursor);

  const urls = Array.from(paths, path => site + path);
  const pages = new Map<string, string>();
  if (urls.length <= pageSize) return pages.set('/sitemap.xml', xml('urlset', urls));
  for (let i = 0; i < urls.length; i += pageSize) {
    pages.set('/sitemap-' + (pages.size + 1) + '.xml', xml('urlset', urls.slice(i, i + pageSize)));
  }
  return pages.set('/sitemap.xml', xml('sitemapindex', Array.from(pages.keys(), part => site + part)));
}

export function createSitemap(site: string, apiOrigin: string) {
  let cache: Map<string, string> | undefined;
  let pending: Promise<Map<string, string>> | undefined;
  let expires = 0;
  return async (path: string) => {
    if (!cache || expires <= Date.now()) {
      pending ??= collect(site, apiOrigin).finally(() => { pending = undefined; });
      cache = await pending;
      expires = Date.now() + 300000;
    }
    return cache.get(path);
  };
}
