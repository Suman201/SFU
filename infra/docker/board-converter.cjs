'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const run = require('node:util').promisify(require('node:child_process').execFile);

function createConverter() {
  let busy = false;
  return http.createServer({ requestTimeout: 60000 }, async (req, res) => {
    const size = Number(req.headers['content-length']);
    if (req.method !== 'POST' || !['/ppt', '/pptx'].includes(req.url)) return res.writeHead(404).end();
    if (!Number.isSafeInteger(size) || size < 8 || size > 50 * 1024 ** 2) return res.writeHead(413).end();
    if (busy) return res.writeHead(503, { 'Retry-After': '8' }).end();
    busy = true;
    let dir;
    try {
      dir = await fs.mkdtemp(join(tmpdir(), 'lesson-'));
      const source = join(dir, 'lesson.' + req.url.slice(1));
      const file = await fs.open(source, 'wx', 0o600);
      try { for await (const chunk of req) await file.writeFile(chunk); }
      finally { await file.close(); }
      // One ephemeral user profile per job. No persisted trust, shell or client-supplied paths.
      await run('soffice', ['--headless', '--norestore', '--nodefault', '--nologo',
        '-env:UserInstallation=' + pathToFileURL(join(dir, 'profile')).href,
        '--convert-to', 'pdf:impress_pdf_Export', '--outdir', dir, source],
        { cwd: dir, timeout: 45000, killSignal: 'SIGKILL', env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, LANG: 'C.UTF-8' } });
      const pdf = join(dir, 'lesson.pdf');
      const stat = await fs.stat(pdf);
      if (stat.size > 25 * 1024 ** 2) return res.writeHead(413).end();
      const data = await fs.readFile(pdf);
      if (!data.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('Conversion failed');
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 2 });
      dir = undefined;
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': data.length,
        'Cache-Control': 'no-store' }).end(data);
    } catch {
      if (!res.headersSent) res.writeHead(422).end();
    } finally {
      if (dir) await fs.rm(dir, { recursive: true, force: true, maxRetries: 2 }).catch(() => console.warn('Check temporary storage'));
      busy = false;
    }
  });
}

module.exports = { createConverter };
if (require.main === module) createConverter().listen(8090, '0.0.0.0');
