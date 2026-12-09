import { expect, type Page } from '@playwright/test';

export async function selectAccountSection(page: Page, id: string): Promise<void> {
  const tab = page.locator('#account-tab-' + id);
  await expect(page.locator('sfu-section-navigation')).toBeVisible();
  if (await tab.isVisible()) await tab.click();
  else await page.getByRole('combobox', { name: 'Account settings section', exact: true }).selectOption(id);
  await expect(page.locator('#account-panel-' + id)).toBeVisible();
}
