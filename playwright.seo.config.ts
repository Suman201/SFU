import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser', testMatch: 'seo-public.spec.ts',
  workers: 1, retries: 0, forbidOnly: Boolean(process.env.CI), timeout: 180000,
  expect: { timeout: 15000 },
  projects: (['chromium', 'firefox', 'webkit'] as const).map(browserName => ({ name: browserName, use: { browserName } })),
  use: { headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  outputDir: 'test-results/seo',
});
