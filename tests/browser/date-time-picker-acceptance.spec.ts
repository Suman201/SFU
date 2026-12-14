import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startAdminTestServer, startBuiltUiTestServer } from './helpers/admin-test-server';
import { settlePresentation } from './helpers/settle-presentation';
const { startBookingStack } = require('./helpers/booking-stack.cjs');
test.use({ actionTimeout: 15000 });

test('WTS selections reach real booking forms and admin date/time filters', async ({ browser, request }, info) => {
  test.setTimeout(180000);
  const stack = await startBookingStack();
  const ui = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const admin = await startAdminTestServer(stack.origin);
  const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
  const folder = path.resolve('reports/date-time-picker', info.project.name);
  await mkdir(folder, { recursive: true });
  const errors: string[] = [];
  const check = async (page: Page, name: string, width: number, mode: 'light' | 'dark') => {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), mode);
    await settlePresentation(page);
    const dialog = page.locator('.sfu-date-dialog');
    await expect(dialog).toBeVisible();
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(901);
    if (width <= 600) {
      const sizes = await page.locator('.sfu-date-input > input:visible').evaluateAll(inputs => inputs.map(input => parseFloat(getComputedStyle(input).fontSize)));
      expect(sizes.every(size => size >= 16)).toBe(true);
    }
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const results = await new AxeBuilder({ page }).include('.sfu-date-dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, message: n.failureSummary })) }))).toEqual([]);
    await page.screenshot({ path: path.join(folder, `${name}-${mode}-${width}.png`), animations: 'disabled' });
  };
  try {
    const login = async (name: string) => {
      const response = await request.post(stack.origin + '/api/v1/auth/login', { data: { email: stack.users[name].email, password: stack.password } });
      expect(response.ok()).toBe(true);
      const body = await response.json();
      return (body.data ?? body).accessToken as string;
    };
    const teacherToken = await login('teacher');
    const adminToken = await login('admin');
    const studentToken = await login('student');
    const offer = await request.post(stack.origin + '/api/v1/bookings/teacher/offers', {
      headers: { Authorization: 'Bearer ' + teacherToken },
      data: { title: 'Picker lesson', description: 'A scheduled lesson for date and time acceptance.', durationMinutes: 30, amountMinor: 2500, currency: 'EUR', active: true },
    });
    expect(offer.ok()).toBe(true);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Europe/London' });
    contexts.push(context);
    await context.addInitScript(token => sessionStorage.setItem('native-sfu.auth.accessToken', token), teacherToken);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(ui.origin + '/teacher/bookings/availability');
    const input = page.locator('input[name="localTime"]');
    const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    await input.fill(future + 'T09:30');
    await page.getByRole('button', { name: 'Choose Date and local time', exact: true }).click();
    let dialog = page.locator('.sfu-date-dialog');
    await dialog.getByRole('button', { name: 'Hour', exact: true }).click();
    await dialog.getByRole('option', { name: '11', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Hour', exact: true })).toBeFocused();
    await dialog.getByRole('button', { name: 'Minute', exact: true }).click();
    await expect(dialog.getByRole('option', { name: '32', exact: true })).toHaveCount(0);
    await dialog.getByRole('option', { name: '45', exact: true }).click();
    await check(page, 'teacher-datetime', 1440, 'light');
    await check(page, 'teacher-datetime', 390, 'dark');
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(input).toHaveValue(future + 'T11:45');
    const published = page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/bookings/teacher/slots'));
    await page.getByRole('button', { name: 'Publish available time', exact: true }).click();
    const response = await published;
    expect(response.ok(), await response.text()).toBe(true);
    const body = await response.json();
    // In December London is UTC; during summer it is UTC+1. Use the browser's zone.
    const expected = await page.evaluate(value => new Date(value).toISOString(), future + 'T11:45');
    expect((body.data ?? body).startsAt).toBe(expected);

    // Desktop uses this same lazy calendar component and shared picker adapter.
    await page.goto(ui.origin + '/desktop/calendar');
    const goTo = page.getByLabel('Go to date', { exact: true });
    await goTo.fill('2026-10-04');
    await page.getByRole('button', { name: 'Choose Go to date', exact: true }).click();
    await page.locator('.sfu-date-dialog button[data-date="2026-10-06"]').click();
    await check(page, 'desktop-calendar', 390, 'dark');
    await page.locator('.sfu-date-dialog').getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(goTo).toHaveValue('2026-10-06');

    const learner = await browser.newContext({ viewport: { width: 390, height: 900 } });
    contexts.push(learner);
    await learner.addInitScript(token => sessionStorage.setItem('native-sfu.auth.accessToken', token), studentToken);
    const studentPage = await learner.newPage();
    studentPage.on('pageerror', e => errors.push(e.message));
    await studentPage.goto(ui.origin + '/class-library');
    await studentPage.getByRole('button', { name: 'Filters', exact: true }).click();
    const from = studentPage.getByLabel('From', { exact: true });
    await from.fill('2026-10-04');
    await studentPage.getByRole('button', { name: 'Choose From', exact: true }).click();
    await studentPage.locator('.sfu-date-dialog button[data-date="2026-10-06"]').click();
    await check(studentPage, 'student-library', 390, 'light');
    await studentPage.locator('.sfu-date-dialog').getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(from).toHaveValue('2026-10-06');
    const searched = studentPage.waitForResponse(r => r.url().includes('class-library') && new URL(r.url()).searchParams.get('dateFrom') === '2026-10-06');
    await studentPage.getByRole('button', { name: 'Apply filters', exact: true }).click();
    expect((await searched).ok()).toBe(true);

    const staff = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    contexts.push(staff);
    await staff.addInitScript(token => sessionStorage.setItem('native-sfu.admin.auth.accessToken', token), adminToken);
    const adminPage = await staff.newPage();
    adminPage.on('pageerror', e => errors.push(e.message));
    await adminPage.goto(admin.origin + '/finance/payments');
    const date = adminPage.getByLabel('Created from', { exact: true });
    await date.fill('2026-10-04');
    await date.focus();
    await date.press('Alt+ArrowDown');
    dialog = adminPage.locator('.sfu-date-dialog');
    await dialog.locator('button[data-date="2026-10-06"]').click();
    await expect(dialog.locator('button[data-date="2026-10-06"]')).toBeFocused();
    await check(adminPage, 'admin-date', 1440, 'light');
    await check(adminPage, 'admin-date', 390, 'dark');
    await adminPage.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(date).toHaveValue('2026-10-04');
    await expect(date).toBeFocused();
    await adminPage.getByRole('button', { name: 'Choose Created from', exact: true }).click();
    await adminPage.locator('.sfu-date-dialog button[data-date="2026-10-06"]').click();
    await adminPage.locator('.sfu-date-dialog').getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(date).toHaveValue('2026-10-06');
    const filtered = adminPage.waitForResponse(r => r.url().includes('/finance/payments') && new URL(r.url()).searchParams.get('from') === '2026-10-06');
    await adminPage.locator('form').getByRole('button', { name: 'Apply', exact: true }).click();
    expect((await filtered).ok()).toBe(true);
    await adminPage.goto(admin.origin + '/batches');
    await adminPage.getByRole('button', { name: 'Create class group', exact: true }).click();
    const time = adminPage.getByLabel('Start time', { exact: true });
    await time.fill('09:15');
    await adminPage.getByRole('button', { name: 'Choose Start time', exact: true }).click();
    dialog = adminPage.locator('.sfu-date-dialog');
    await dialog.getByRole('button', { name: 'Hour', exact: true }).click();
    await check(adminPage, 'admin-time-options', 390, 'dark');
    await dialog.getByRole('option', { name: '14', exact: true }).click();
    await check(adminPage, 'admin-time', 390, 'dark');
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(time).toHaveValue('14:15');
    await adminPage.getByRole('button', { name: 'Choose Start time', exact: true }).click();
    await adminPage.locator('.sfu-date-dialog').getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(time).toHaveValue('');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    await admin.stop();
    await ui.stop();
    await stack.stop();
  }
});
