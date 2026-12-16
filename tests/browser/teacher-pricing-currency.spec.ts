import { expect, test } from '@playwright/test';
import path from 'node:path';
import { settlePresentation } from './helpers/settle-presentation';
import { startAdminTestServer, startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('teacher pricing is account-owned for classes and offers, including admin-created classes', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const admin = await startAdminTestServer(stack.origin);
  const context = await browser.newContext({ viewport: { width: 1440, height: 940 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const tokens: Record<string, string> = {};
  const api = async (who: string, method: string, route: string, data?: unknown, failure?: number) => {
    const response = await request.fetch(stack.origin + '/api/v1/' + route, {
      method, data, headers: tokens[who] ? { authorization: 'Bearer ' + tokens[who] } : {},
    });
    if (failure) { expect(response.status(), route).toBe(failure); return; }
    expect(response.ok(), route + ' ' + (await response.text())).toBe(true);
    const result = await response.json();
    return result.data ?? result;
  };
  const pricing = 'account/pricing-currency';
  const offers = 'bookings/teacher/offers';
  const classes = 'teacher/batches';
  const capture = async (name: string) => {
    await settlePresentation(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  };
  try {
    for (const role of ['student', 'teacher', 'secondTeacher', 'admin']) {
      tokens[role] = (await api(role, 'POST', 'auth/login', {
        email: stack.users[role].email, password: stack.password,
      })).accessToken;
    }
    await api('student', 'PATCH', pricing, { currency: 'USD' }, 403);
    await api('student', 'GET', pricing, undefined, 403);
    await api('teacher', 'PATCH', pricing, { currency: 'ZZZ' }, 400);
    await api('teacher', 'PATCH', pricing, { currency: 'CAD' }, 400);
    const defaults = await api('secondTeacher', 'GET', pricing);
    await api('teacher', 'PATCH', 'currencies/preference', { currency: 'JPY' });
    expect((await api('teacher', 'GET', pricing)).currency).toBe(defaults.currency);
    await context.addInitScript(({ teacher, admin }) => {
      sessionStorage.setItem('native-sfu.auth.accessToken', teacher);
      sessionStorage.setItem('native-sfu.admin.auth.accessToken', admin);
    }, tokens);
    await page.goto(web.origin + '/account/settings');
    await expect(page.getByRole('heading', { name: 'Account settings', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: /^Pricing/ }).click();
    const picker = page.getByRole('combobox', { name: 'Pricing currency', exact: true });
    await expect(picker).toBeVisible();
    await picker.selectOption('KWD');
    await page.getByRole('button', { name: 'Save pricing currency' }).click();
    await expect(page.getByText('New classes and lesson offers will be priced in KWD.')).toBeVisible();
    await capture('pricing-account');
    await page.goto(web.origin + '/account/settings?section=pricing');
    await expect(picker).toHaveValue('KWD');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('combobox', { name: 'Account settings section' })).toHaveValue('pricing');
    await capture('pricing-phone');
    expect((await api('teacher', 'GET', 'currencies/preference')).currency).toBe('JPY');
    expect((await api('secondTeacher', 'GET', pricing)).currency).toBe(defaults.currency);
    await page.goto(web.origin + '/teacher/dashboard');
    await expect(page.getByRole('heading', { name: 'No class groups yet' })).toBeVisible();
    await page.getByRole('button', { name: 'Create a class group', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'New class group' });
    await expect(drawer.locator('sfu-price-unit')).toContainText('KWD');
    await expect(drawer.locator('input[name=feeAmount]')).toHaveAttribute('step', '0.001');
    await expect(drawer.locator('select[name=feeCurrency]')).toHaveCount(0);
    await capture('pricing-class-phone');
    await drawer.getByRole('link', { name: 'Change in Account settings' }).click();
    await expect(picker).toHaveValue('KWD');

    const batch = { name: 'Account currency', year: new Date().getUTCFullYear() + 1, maxCapacity: 8, feeAmount: 1.234,
      schedule: [{ dayOfWeek: 'THURSDAY', startTime: '15:00' }] };
    const group = await api('teacher', 'POST', classes, batch);
    expect(group).toMatchObject({ feeCurrency: 'KWD', feeMinor: 1234 });
    await api('teacher', 'POST', classes, { ...batch, name: 'Wrong unit', feeCurrency: 'USD' }, 409);
    await api('teacher', 'PATCH', classes + '/' + group.id, { feeCurrency: 'USD', feeAmount: 2 }, 409);

    await page.goto(web.origin + '/teacher/bookings/availability');
    const lesson = page.locator('#lesson-offer');
    await expect(lesson.locator('sfu-price-unit')).toContainText('KWD');
    await expect(lesson.locator('select[name=currency]')).toHaveCount(0);
    await expect(lesson.locator('input[name=amount]')).toHaveAttribute('step', '0.001');
    await lesson.getByLabel('Lesson title').fill('Algebra practice');
    await lesson.getByLabel('Description').fill('Practice solving equations');
    await lesson.locator('input[name=amount]').fill('1.234');
    await capture('pricing-offer-phone');
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/' + offers) && r.request().method() === 'POST'),
      lesson.getByRole('button', { name: 'Publish lesson', exact: true }).click(),
    ]);
    expect(response.ok()).toBe(true);
    const raw = await response.json();
    const offer = raw.data ?? raw;
    expect(offer).toMatchObject({ price: { currency: 'KWD' }, netMinor: 1234 });

    const teacherId = stack.users.teacher.id;
    const staffBatch = { ...batch, teacherId, name: 'Admin class', schedule: [{ dayOfWeek: 'MONDAY', startTime: '09:00' }] };
    const staffPath = 'admin/courses/course-pricing/batches';
    await api('admin', 'POST', staffPath, { ...staffBatch, feeCurrency: 'EUR' }, 409);
    const assigned = await api('admin', 'POST', staffPath, staffBatch);
    expect(assigned).toMatchObject({ feeCurrency: 'KWD', feeMinor: 1234 });
    await api('admin', 'PATCH', 'admin/batches/' + assigned.id, { feeCurrency: 'USD', feeMinor: 200 }, 409);
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.goto(admin.origin + '/batches');
    await page.getByRole('button', { name: 'Create class group', exact: true }).click();
    const panel = page.locator('.create-panel');
    await panel.getByRole('combobox', { name: 'Teacher', exact: true }).fill(stack.users.teacher.email);
    await page.getByRole('option').filter({ hasText: ' · ' + stack.users.teacher.email }).click();
    await expect(panel).toContainText('Teacher pricing currency · KWD');
    await expect(panel.getByLabel('Fee', { exact: true })).toHaveAttribute('step', '0.001');
    await expect(panel.locator('select[formControlName=feeCurrency]')).toHaveCount(0);
    await capture('pricing-admin');
    await page.goto(admin.origin + '/batches/' + assigned.id);
    await page.locator('.edit-summary').click();
    await expect(page.getByText('Original pricing currency · KWD')).toBeVisible();
    await expect(page.locator('select[formControlName=feeCurrency]')).toHaveCount(0);

    await api('teacher', 'PATCH', pricing, { currency: 'JPY' });
    const data = { title: offer.title, description: offer.description, active: false, amountMinor: 1234, durationMinutes: 50 };
    await api('teacher', 'POST', offers, { ...data, currency: 'KWD' }, 409);
    await api('teacher', 'PATCH', offers + '/' + offer.id, { ...data, version: 0, currency: 'JPY' }, 409);
    const paused = await api('teacher', 'PATCH', offers + '/' + offer.id, { ...data, version: 0 });
    expect(paused).toMatchObject({ active: false, price: offer.price });
    expect(await api('teacher', 'GET', classes + '/' + group.id)).toMatchObject({ feeCurrency: 'KWD', feeMinor: 1234 });
    // Avoid a schedule conflict with the KWD class before price validation.
    await api('teacher', 'POST', classes, {
      ...batch, name: 'Fractional yen', feeAmount: 1.23,
      schedule: [{ dayOfWeek: 'WEDNESDAY', startTime: '11:00' }],
    }, 400);
    expect(await api('teacher', 'POST', offers, data)).toMatchObject({ price: { currency: 'JPY' } });
    await page.goto(web.origin + '/teacher/bookings/availability');
    await expect(lesson.locator('input[name=amount]')).toHaveAttribute('step', '1');
    await page.goto(web.origin + '/teacher/dashboard');
    await page.getByRole('button', { name: 'Create a class group', exact: true }).click();
    await expect(drawer.locator('sfu-price-unit')).toContainText('JPY');
    await capture('pricing-class');
    expect(errors).toEqual([]);
  } catch (error) {
    await page.screenshot({ path: info.outputPath('failure.png') }).catch(() => {});
    throw error;
  } finally {
    await context.close();
    await admin.stop(); await web.stop(); await stack.stop();
  }
});
