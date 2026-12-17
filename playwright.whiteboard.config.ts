import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser', testMatch: ['whiteboard-classroom-acceptance.spec.ts', 'whiteboard-ui-acceptance.spec.ts', 'whiteboard-shapes-acceptance.spec.ts', 'whiteboard-selection-acceptance.spec.ts', 'whiteboard-follow.spec.ts', 'whiteboard-turns.spec.ts', 'whiteboard-study.spec.ts', 'whiteboard-resilience.spec.ts', 'whiteboard-workspace.spec.ts', 'whiteboard-studio.spec.ts'],
  workers: 1, retries: 0, forbidOnly: Boolean(process.env.CI), timeout: 900000,
  expect: { timeout: 20000 }, projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  use: { headless: true, actionTimeout: 15000, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  outputDir: 'test-results/p0-whiteboard',
  reporter: [['line'], ['html', { outputFolder: 'reports/p0-whiteboard/browser', open: 'never' }], ['junit', { outputFile: 'reports/p0-whiteboard/browser-results.xml' }]],
});
