'use strict';
const { join } = require('node:path');
const { writeFile, readFile, mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { createConverter } = require('../../infra/docker/board-converter.cjs');
const run = require('node:util').promisify(require('node:child_process').execFile);

async function decks() {
  const dir = await mkdtemp(join(tmpdir(), 'board-fixture-'));
  try {
    const slides = ['Algebra', 'Geometry'].map(name =>
      '<draw:page draw:name="' + name + '" draw:master-page-name="Default">' +
      '<draw:rect svg:x="3cm" svg:y="3cm" svg:width="14cm" svg:height="5cm"><text:p>' + name +
      '</text:p></draw:rect></draw:page>').join('');
    const { zipSync, strToU8 } = require('fflate');
    const content = '<office:document-content ' +
      'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" ' +
      'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" ' +
      'office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.presentation">' +
      '<office:body><office:presentation>' + slides + '</office:presentation></office:body></office:document-content>';
    const type = 'application/vnd.oasis.opendocument.presentation';
    await writeFile(join(dir, 'fixture.odp'), zipSync({
      mimetype: strToU8(type), 'content.xml': strToU8(content),
      'META-INF/manifest.xml': strToU8('<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:media-type="' +
        type + '" manifest:full-path="/"/><manifest:file-entry manifest:media-type="text/xml" manifest:full-path="content.xml"/></manifest:manifest>')
    }, { level: 0 }));
    for (const ext of ['pptx', 'ppt']) {
      await run('soffice', ['--headless', '--norestore', '-env:UserInstallation=' + pathToFileURL(join(dir, 'profile')).href,
        '--convert-to', ext === 'pptx' ? 'pptx:Impress MS PowerPoint 2007 XML' : 'ppt:MS PowerPoint 97', '--outdir', dir, join(dir, 'fixture.odp')], { timeout: 30000 });
    }
    return { ppt: await readFile(join(dir, 'fixture.ppt')), pptx: await readFile(join(dir, 'fixture.pptx')) };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

module.exports = { decks };
if (require.main === module) {
  const assert = require('node:assert/strict');
  require('node:test')('PowerPoint conversion rejects malformed data and renders both PowerPoint formats', async () => {
    const server = createConverter();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const url = 'http://127.0.0.1:' + server.address().port + '/';
      assert.equal((await fetch(url + 'ppt', { method: 'POST', body: 'oops' })).status, 413);
      for (const [ext, body] of Object.entries(await decks())) {
        const response = await fetch(url + ext, { method: 'POST', body });
        assert.equal(response.status, 200);
        const result = Buffer.from(await response.arrayBuffer()).toString('latin1');
        assert.ok(result.startsWith('%PDF-'));
        assert.match(result, /\/Count\s+2\b/);
      }
    } finally { server.close(); }
  });
}
