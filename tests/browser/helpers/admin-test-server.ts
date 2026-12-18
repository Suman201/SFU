import { createServer, request } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
/** Serves the built admin app and proxies API calls to a real backend. */
export function startAdminTestServer(backend: string) {
  return startBuiltUiTestServer(
    backend,
    path.resolve('apps/admin-portal/dist/admin-portal/browser'),
  );
}

export async function startBuiltUiTestServer(
  backend: string,
  root: string,
  port = 0,
  renderer?: string,
) {
  // A versioned build keeps parallel audits independent of later rebuilds.
  if (root === path.resolve('apps/frontend/dist/frontend/browser') && process.env['SFU_FRONTEND_UI_DIST'])
    root = path.resolve(process.env['SFU_FRONTEND_UI_DIST']);
  if (root === path.resolve('apps/admin-portal/dist/admin-portal/browser') && process.env['SFU_ADMIN_UI_DIST'])
    root = path.resolve(process.env['SFU_ADMIN_UI_DIST']);
  // Production SSR builds keep the client entry separate from the server-rendered document.
  const index = path.join(root, existsSync(path.join(root, 'index.csr.html')) ? 'index.csr.html' : 'index.html');
  if (!existsSync(index))
    throw new Error(`Build the app before running acceptance tests: ${root}`);
  const server = createServer((req, res) => {
    if (req.url?.startsWith('/api/')) {
      const upstream = request(
        new URL(req.url, backend),
        {
          method: req.method,
          headers: { ...req.headers, host: new URL(backend).host },
        },
        (response) => {
          res.writeHead(response.statusCode || 500, response.headers);
          response.pipe(res);
        },
      );
      upstream.on('error', () => res.writeHead(502).end());
      req.pipe(upstream);
      return;
    }
    let file = path.resolve(
      root,
      '.' +
        decodeURIComponent(new URL(req.url || '/', 'http://local').pathname),
    );
    if (
      !file.startsWith(root + path.sep) ||
      !existsSync(file) ||
      !statSync(file).isFile()
    ) {
      if (renderer) {
        const upstream = request(renderer + req.url, { method: req.method }, response => {
          res.writeHead(response.statusCode || 502, response.headers);
          response.pipe(res);
        });
        upstream.on('error', () => res.writeHead(502).end());
        upstream.end();
        return;
      }
      file = index;
    }
    const types: Record<string, string> = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.mjs': 'application/javascript',
      '.css': 'text/css',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.woff2': 'font/woff2',
      '.ico': 'image/x-icon',
    };
    res.setHeader(
      'Content-Type',
      types[path.extname(file)] || 'application/octet-stream',
    );
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    origin: `http://127.0.0.1:${(server.address() as any).port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
