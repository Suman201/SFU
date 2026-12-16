import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { startAdminTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('admin name search supports keyboard selection, new courses and private permission boundaries', async ({ browser, request }, info) => {
  test.setTimeout(180000);
  const stack = await startBookingStack();
  const ui = await startAdminTestServer(stack.origin);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
  const folder = path.resolve('reports/admin-ci/name-picker-evidence');
  await mkdir(folder, { recursive: true });
  let token = '';
  const api = async (method: string, endpoint: string, data?: any) => {
    const response = await request.fetch(stack.origin + '/api/v1/' + endpoint, { method, headers: token ? { authorization: 'Bearer ' + token } : {}, data });
    expect(response.ok(), await response.text()).toBe(true);
    const body = await response.json(); return body.data ?? body;
  };
  try {
    token = (await api('POST', 'auth/login', { email: stack.users.admin.email, password: stack.password })).accessToken;
    const original = (await stack.bookings.users.findById(stack.users.teacher.id).select('+passwordHash')).toObject();
    const lastTeacherObjectId = new mongoose.Types.ObjectId();
    const lastTeacherId = lastTeacherObjectId.toHexString();
    await stack.bookings.users.insertMany(Array.from({ length: 60 }, (_, index) => ({ ...original, _id: index === 59 ? lastTeacherObjectId : new mongoose.Types.ObjectId(), name: index === 59 ? 'Zara Lastpage' : `Avery ${String(index).padStart(2, '0')}`, displayName: index === 59 ? 'Zara Lastpage' : `Avery ${String(index).padStart(2, '0')}`, email: `picker-${index}@example.test` })));
    await context.addInitScript(access => { sessionStorage.setItem('native-sfu.admin.auth.accessToken', access); localStorage.setItem('native-sfu-theme', 'light'); }, token);
    const page = await context.newPage();
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(ui.origin + '/batches');
    await page.getByRole('button', { name: 'Create class group', exact: true }).click();
    const form = page.locator('.create-panel');
    await form.getByRole('button', { name: 'New course', exact: true }).click();
    await form.getByLabel('New course name', { exact: true }).fill('Readable Science');
    await form.getByLabel('Class group name', { exact: true }).fill('Science workshop');
    const teacher = form.getByRole('combobox', { name: 'Teacher', exact: true });
    await teacher.fill('Zara');
    const option = page.getByRole('option', { name: 'Zara Lastpage · picker-59@example.test', exact: true });
    await expect(option).toBeVisible();
    // A clickable result must be reachable above all surrounding form/table surfaces.
    await option.click({ trial: true });
    await teacher.press('ArrowDown'); await teacher.press('Enter');
    await expect(teacher).toHaveValue('Zara Lastpage · picker-59@example.test');
    const audit = await new AxeBuilder({ page }).include('.create-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
    const saved = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/admin/courses/') && response.url().endsWith('/batches'));
    await form.getByRole('button', { name: 'Create', exact: true }).click();
    const response = await saved; expect(response.ok()).toBe(true);
    const payload = response.request().postDataJSON();
    expect(payload.teacherId).toBe(lastTeacherId);
    expect(payload.courseName).toBe('Readable Science');
    const body = await response.json(); const batch = body.data ?? body;
    expect(batch.courseId).toMatch(/^[0-9a-f-]{36}$/);
    await stack.connection.db.collection('class_sessions').insertOne({ _id: 'picker-lesson', batchId: batch.id, teacherId: lastTeacherId, title: 'Quantum (A+B).*', sessionNumber: 1, scheduledAt: new Date(), durationMinutes: 60, status: 'completed', startedAt: new Date(), completedAt: new Date(), roomId: 'picker-room', createdAt: new Date(), updatedAt: new Date() });
    const lessons = await api('GET', 'admin/class-sessions?search=' + encodeURIComponent('Quantum (A+B).*'));
    expect(lessons.items.map((row: any) => row.sessionId)).toEqual(['picker-lesson']);
    const excluded = await api('GET', 'admin/class-sessions?search=Quantum&courseId=another-course');
    expect(excluded.items).toEqual([]);
    await page.getByText('More filters', { exact: false }).click();
    const course = page.getByRole('combobox', { name: 'Course', exact: true });
    await expect(course).toHaveValue('Readable Science');
    await course.fill('Readable');
    await page.getByRole('option', { name: 'Readable Science · 1 class group', exact: true }).click();
    await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(page.locator('.active-filters-bar')).toContainText('Readable Science');
    await expect(page.locator('.active-filters-bar')).not.toContainText(batch.courseId);
    await page.screenshot({ path: path.join(folder, info.project.name + '-named-course.png'), fullPage: true });
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'More filters', exact: true }).click();
    await course.fill('Readable');
    const result = page.getByRole('option', { name: 'Readable Science · 1 class group', exact: true });
    await result.scrollIntoViewIfNeeded(); await result.click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const darkAudit = await new AxeBuilder({ page }).include('admin-record-picker').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(darkAudit.violations.map(({ id }) => id)).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(folder, info.project.name + '-picker-phone-dark.png'), fullPage: true });
    await course.press('Escape');
    // A staff account with teaching-only access must never load the people directory.
    const reviewer = await stack.bookings.users.create({ name: 'Teaching reviewer', displayName: 'Teaching reviewer', email: 'picker-reviewer@example.test', passwordHash: original.passwordHash, roles: ['ADMIN'], permissions: [], status: 'active', disabled: false });
    const role = await api('POST', 'admin/staff/roles', { name: 'Name picker teaching reader', description: 'Synthetic permission acceptance profile.', status: 'active', permissions: ['admin:teaching:read'] });
    await api('POST', 'admin/staff/members/' + reviewer.id + '/role', { roleId: role.id, expectedRoleId: null, reason: 'Verify name-search permissions.' });
    const reviewerToken = (await api('POST', 'auth/login', { email: reviewer.email, password: stack.password })).accessToken;
    const restricted = await browser.newContext();
    try {
      await restricted.addInitScript(access => sessionStorage.setItem('native-sfu.admin.auth.accessToken', access), reviewerToken);
      const limited = await restricted.newPage(); const forbidden: string[] = [];
      limited.on('request', req => { if (req.url().includes('/admin/users')) forbidden.push(req.url()); });
      await limited.goto(ui.origin + '/batches');
      await limited.getByText('More filters', { exact: false }).click();
      await expect(limited.getByRole('combobox', { name: 'Teacher', exact: true })).toBeDisabled();
      await expect(limited.getByRole('combobox', { name: 'Course', exact: true })).toBeEnabled();
      expect(forbidden).toEqual([]);
    } finally { await restricted.close(); }
    expect(errors).toEqual([]);
  } finally { await context.close(); await ui.stop(); await stack.stop(); }
});
