import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', testMatch: ['public-entry-pages-acceptance.spec.ts', 'enterprise-ui-acceptance.spec.ts', 'account-billing-acceptance.spec.ts', 'booking-reservations.spec.ts', 'product-usability-acceptance.spec.ts', 'public-content-acceptance.spec.ts', 'discovery-ui-acceptance.spec.ts', 'workspace-ui-acceptance.spec.ts'], workers: 1, retries: 0, forbidOnly: Boolean(process.env.CI), timeout: 240000, expect: { timeout: 20000 },
  projects: ['chromium', 'firefox', 'webkit'].map(name => ({ name, use: { browserName: name as 'chromium' | 'firefox' | 'webkit' } })),
  use: { headless: true, actionTimeout: 20000, trace: 'retain-on-failure', screenshot: 'only-on-failure' }, outputDir: 'test-results/account',
  reporter: [['line'], ['html', { outputFolder: 'reports/account/browser', open: 'never' }], ['junit', { outputFile: 'reports/account/browser-results.xml' }]],
});
