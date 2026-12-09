'use strict';
const assert = require('node:assert/strict');
const { source } = require('axe-core');

// Run against the rendered DOM in an isolated JS world. Application promise
// scheduling must not participate in the audit. Native screens contain no
// child frames; fail explicitly if that changes instead of skipping them.
async function auditNativePage(page, onPhase) {
  const session = await page.context().newCDPSession(page);
  onPhase?.('connected');
  try {
    const { frameTree } = await session.send('Page.getFrameTree');
    assert.equal(frameTree.childFrames?.length ?? 0, 0, 'Native audit requires frame coverage for any embedded content.');
    const { executionContextId } = await session.send('Page.createIsolatedWorld', {
      frameId: frameTree.frame.id,
      worldName: 'sfu-desktop-accessibility',
    });
    onPhase?.('isolated world ready');
    const injected = await session.send('Runtime.evaluate', { expression: source, contextId: executionContextId });
    if (injected.exceptionDetails) throw Error(injected.exceptionDetails.text);
    onPhase?.('engine loaded');
    const options = {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
      // All styles are already loaded in the native bundle. No asset fetching
      // or cross-frame messaging is needed for these same-origin screens.
      preload: false,
      iframes: false,
      resultTypes: ['violations'],
    };
    const result = await session.send('Runtime.evaluate', {
      expression: `axe.run(document, ${JSON.stringify(options)}).then(result => JSON.stringify(result.violations))`,
      contextId: executionContextId,
      awaitPromise: true,
      returnByValue: true,
    });
    onPhase?.('rules finished');
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return JSON.parse(result.result.value);
  } finally { await session.detach(); }
}
module.exports = { auditNativePage };
