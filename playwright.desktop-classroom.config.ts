import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'desktop-classroom-acceptance.spec.ts',
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 900000,
  expect: { timeout: 20000 },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  use: { headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  outputDir: 'test-results/desktop-classroom',
  reporter: [['line'], ['html', { outputFolder: 'reports/desktop-classroom', open: 'never' }]],
});
