import { REQUEST, REQUEST_CONTEXT, RESPONSE_INIT } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { isMainModule } from '@angular/ssr/node';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import bootstrap from './main.server';
import { routes } from './app/app.routes';
import { isPublicPath } from './app/features/content/public-urls';
import { createSitemap } from './sitemap';

function origin(value: string | undefined, name: string): string {
  if (!value) throw new Error('Missing ' + name);
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
    parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error('Invalid origin for ' + name);
  return parsed.origin;
}

function matchesRoute(path: string) {
  const parts = path.slice(1).split('/');
  return routes.some(route => {
    if (!route.path || route.path === '**') return false;
    const segments = route.path.split('/');
    return (segments.length === parts.length || (route.loadChildren && segments.length < parts.length))
      && segments.every((key, i) => key.startsWith(':') ? !!parts[i] : key === parts[i]);
  });
}

// Nginx serves all assets and installer downloads. This process handles only web documents.
export function webHandler() {
  const site = origin(process.env['SEO_SITE_ORIGIN'], 'SEO_SITE_ORIGIN');
  const apiOrigin = origin(process.env['SEO_API_ORIGIN'], 'SEO_API_ORIGIN');
  const directory = dirname(fileURLToPath(import.meta.url));
  const html = readFileSync(join(directory, 'index.server.html'), 'utf8')
    .replace('</head>', '<meta name="site-origin" content="' + site + '"></head>');
  // The hero and wordmark use all three faces above the fold. Other routes
  // can load their own fonts normally without competing with the page content.
  const heroFonts = [
    'newsreader/newsreader-latin-regular', 'newsreader/newsreader-latin-italic',
    'dancing-script/dancing-script-latin-700'
  ].map(file => '<link rel="preload" href="/assets/fonts/' + file +
    '.woff2" as="font" type="font/woff2" crossorigin>').join('');
  const homeHtml = html.replace('</title>', '</title>' + heroFonts);
  const sitemap = createSitemap(site, apiOrigin);
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: string, type = 'text/html', cache = 'no-store') => {
      res.statusCode = status;
      res.setHeader('Content-Type', type + '; charset=utf-8');
      res.setHeader('Cache-Control', cache);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (status >= 400 || (type === 'text/html' && body.includes('content="noindex'))) {
        res.setHeader('X-Robots-Tag', 'noindex, follow');
      }
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return send(405, 'Method not allowed', 'text/plain');
    }
    try {
      const path = (req.url ?? '/').split(/[?#]/, 1)[0]!.replace(/\/+$/, '') || '/';
      if (path === '/robots.txt') {
        return send(200, 'User-agent: *\nAllow: /\nSitemap: ' + site + '/sitemap.xml\n', 'text/plain', 'public, max-age=3600');
      }
      if (/^\/sitemap(?:-\d+)?\.xml$/.test(path)) {
        const data = await sitemap(path);
        return data ? send(200, data, 'application/xml', 'public, max-age=60') : send(404, 'Sitemap not found', 'text/plain');
      }
      const isPublic = isPublicPath(path);
      const malformedPublic = /^\/(?:subjects|locations)\//.test(path) || /^\/(?:teachers|pages|resources)\/[^/]+$/.test(path);
      if (!isPublic && !malformedPublic && matchesRoute(path)) return send(200, html);
      const url = site + (isPublic ? path : '/page-not-found');
      const response: ResponseInit = {};
      const body = await renderApplication(bootstrap, {
        document: path === '/' ? homeHtml : html, url, allowedHosts: [new URL(site).hostname],
        platformProviders: [
          { provide: REQUEST, useValue: new Request(url) },
          { provide: REQUEST_CONTEXT, useValue: { apiOrigin } },
          { provide: RESPONSE_INIT, useValue: response }
        ]
      });
      return send(isPublic ? response.status ?? 200 : 404, body);
    } catch (error) {
      console.error('Public page rendering failed', error);
      res.setHeader('Retry-After', '60');
      return send(503, 'Temporarily unavailable', 'text/plain');
    }
  };
}

if (isMainModule(import.meta.url)) {
  createServer(webHandler()).listen(Number(process.env['SEO_PORT'] || 4000), '127.0.0.1');
}
