import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  testMatch: ['product-experience-acceptance.spec.ts', 'portal-ui-fixes.spec.ts', 'portal-navigation-accessibility.spec.ts'],
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 720000,
  expect: { timeout: 20000 },
  projects: ['chromium', 'firefox', 'webkit'].map((name) => ({
    name,
    use: {
      browserName: name as 'chromium' | 'firefox' | 'webkit',
      ...(name === 'chromium'
        ? {
            launchOptions: {
              args: [
                '--use-fake-device-for-media-stream',
                '--use-fake-ui-for-media-stream',
              ],
            },
          }
        : {}),
    },
  })),
  use: {
    headless: true,
    actionTimeout: 20000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  outputDir: 'test-results/experience',
  reporter: [
    ['line'],
    ['html', { outputFolder: 'reports/experience/browser', open: 'never' }],
    ['junit', { outputFile: 'reports/experience/browser-results.xml' }],
  ],
});
