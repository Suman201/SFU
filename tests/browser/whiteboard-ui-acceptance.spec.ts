import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createClassroomHarness, enterTeacherClassroom, login, waitJoined } from './helpers/whiteboard-classroom';
import { runtimeUrl } from './helpers/local-ui-stack';

// Real HTTP/database fixture; no API or component mocks.
test('named filters, course creation and classroom materials work with keyboard, touch and both themes', async ({}, testInfo) => {
  const harness = await createClassroomHarness({ batchName: `UI classroom ${randomUUID()}`, teacherDevice: { viewport: { width: 1024, height: 1366 }, hasTouch: true } });
  const { teacher, student, stack, fixture, teacherTokens } = harness;
  const evidence = path.resolve('reports/p0-whiteboard/ui-evidence');
  await mkdir(evidence, { recursive: true });
  const navigate = (page: Page, route: string) => page.goto(runtimeUrl(stack.frontendBaseUrl, stack.nodeAUrl, route));
  const api = async (token: string, route: string) => {
    const response = await fetch(`${stack.nodeAUrl}/api/v1${route}`, { headers: { authorization: `Bearer ${token}` } });
    expect(response.ok).toBe(true);
    const body = await response.json(); return body.data ?? body;
  };
  const choose = async (page: Page, label: string, name: string) => {
    const input = page.getByRole('combobox', { name: label, exact: true });
    await expect(input).toBeEnabled();
    await input.fill(name);
    await expect(page.getByRole('option', { name, exact: true })).toBeVisible();
    await input.press('ArrowDown'); await input.press('Enter');
    await expect(input).toHaveValue(name);
  };
  const audit = async (selector: string) => {
    await expect(teacher.locator(selector)).toBeVisible();
    const result = await new AxeBuilder({ page: teacher }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.target) }))).toEqual([]);
  };
  try {
    // Establish names and a forbidden course, independent of paginated search results.
    const connection = await mongoose.createConnection(process.env.MONGODB_URI!).asPromise();
    try {
      await connection.db!.collection('batches').updateOne({ _id: fixture.batchId as any }, { $set: { courseId: 'ui-calculus', courseName: 'UI Calculus' } });
      await connection.db!.collection('batches').insertOne({ _id: randomUUID() as any, name: `Private foreign batch ${randomUUID()}`, courseId: 'foreign-course', courseName: 'Private foreign course', teacherId: 'different-teacher', updatedAt: new Date() });
    } finally { await connection.close(); }
    await test.step('permission-scoped names and keyboard filters', async () => {
      const teacherOptions = await api(teacherTokens.accessToken, '/class-library/filter-options?includeStudents=true');
      expect(teacherOptions.courses.some((course: any) => course.id === 'foreign-course')).toBe(false);
      const studentTokens = await login(stack.nodeAUrl, 'student.one@example.com', 'Password@12345');
      const studentOptions = await api(studentTokens.accessToken, '/class-library/filter-options?includeStudents=true');
      expect(studentOptions.students).toBeUndefined();
      expect(studentOptions.courses.some((course: any) => course.id === 'foreign-course')).toBe(false);
      await navigate(teacher, '/teacher/analytics');
      await choose(teacher, 'Course', 'UI Calculus');
      const rosterName = teacherOptions.students[0].label;
      await choose(teacher, 'Student', rosterName);
      const request = teacher.waitForRequest((request) => request.url().includes('/teacher/analytics?') && request.url().includes('courseId=ui-calculus'));
      await teacher.getByRole('button', { name: 'Apply', exact: true }).click();
      expect(new URL((await request).url()).searchParams.get('studentId')).toBe(teacherOptions.students[0].id);
      await expect(teacher.getByRole('button', { name: 'Apply', exact: true })).toBeEnabled();
      await audit('.analytics-filters');
      const course = teacher.getByRole('combobox', { name: 'Course', exact: true });
      await course.click(); await audit('.analytics-filters');
      await course.fill('No matching course'); await audit('.analytics-filters');
      await course.press('Escape');
      await expect(course).toHaveValue('UI Calculus');
      await teacher.screenshot({ path: path.join(evidence, 'named-analytics.png'), fullPage: true });
      await navigate(student, '/class-library');
      await choose(student, 'Course', 'UI Calculus');
      await student.getByLabel('Type', { exact: true }).selectOption('qna');
      await expect(student.getByLabel('Status', { exact: true }).locator('option')).toHaveText(['All statuses', 'Answered', 'Unanswered']);
      const search = student.waitForRequest((request) => request.url().includes('/class-library/search?') && request.url().includes('courseId=ui-calculus'));
      await student.getByRole('button', { name: 'Search', exact: true }).click();
      await search;
      await expect(student.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue('UI Calculus');
    });
    await test.step('create a named course and choose it for a subsequent batch', async () => {
      await navigate(teacher, '/teacher/dashboard');
      await teacher.getByRole('button', { name: 'Create a class group', exact: true }).first().click();
      const dialog = teacher.getByRole('dialog', { name: 'New batch', exact: true });
      await dialog.getByLabel('Batch name', { exact: true }).fill(`UI new batch ${randomUUID()}`);
      await dialog.getByRole('button', { name: 'New course', exact: true }).click();
      const courseName = `UI Science ${randomUUID().slice(0, 8)}`;
      await dialog.getByLabel('New course name', { exact: true }).fill(courseName);
      await dialog.getByRole('checkbox', { name: 'Sunday', exact: true }).check();
      await dialog.getByLabel('Sunday start time', { exact: true }).fill('20:00');
      const saved = teacher.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/teacher/batches'));
      await dialog.getByRole('button', { name: /Create batch|Save batch/i }).click();
      const response = await saved; expect(response.ok()).toBe(true);
      const body = await response.json(); const batch = body.data ?? body;
      expect(batch.courseName).toBe(courseName);
      expect(batch.courseId).toMatch(/^[0-9a-f-]{36}$/);
      await navigate(teacher, '/teacher/dashboard');
      await teacher.getByRole('button', { name: 'Create a class group', exact: true }).first().click();
      await choose(teacher, 'Course', courseName);
      await expect(dialog.getByLabel('Course ID', { exact: true })).toHaveCount(0);
      await dialog.screenshot({ path: path.join(evidence, 'course-picker.png') });
      await dialog.getByRole('button', { name: 'Close add batch form' }).click();
    });
    await test.step('material contrast follows the selected app theme, with keyboard upload and touch targets', async () => {
      await navigate(teacher, '/account/settings');
      await teacher.getByLabel(/Appearance/).selectOption('dark');
      await teacher.getByRole('button', { name: 'Save preferences', exact: true }).click();
      await expect(teacher.getByText('Preferences saved.', { exact: true })).toBeVisible();
      await teacher.emulateMedia({ colorScheme: 'light' });
      await enterTeacherClassroom(teacher, harness.urlFor('teacher'));
      const materials = teacher.locator('sfu-session-materials');
      await expect(teacher.locator('html')).toHaveAttribute('data-theme', 'dark');
      await materials.getByRole('button', { name: 'Add link', exact: true }).click();
      await materials.getByLabel('Link title', { exact: true }).fill('Accessible lesson notes');
      await materials.getByLabel('Link URL', { exact: true }).fill('https://example.com/lesson');
      await materials.getByRole('button', { name: 'Attach', exact: true }).click();
      await expect(materials.getByRole('button', { name: 'Archive Accessible lesson notes' })).toHaveCount(1);
      await audit('sfu-session-materials');
      const upload = materials.locator('input[type=file]');
      await upload.focus(); await expect(upload).toBeFocused();
      const chooser = teacher.waitForEvent('filechooser');
      await upload.press('Enter');
      await (await chooser).setFiles({ name: 'keyboard-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Accessible keyboard lesson notes') });
      await expect(materials.getByRole('button', { name: 'Archive keyboard notes' })).toHaveCount(1);
      const targets = await materials.locator('button:visible, .upload-button').evaluateAll((elements) => elements.map((element) => ({ name: element.textContent?.trim(), width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height })));
      expect(targets.filter((target) => target.width < 43 || target.height < 43)).toEqual([]);
      await teacher.screenshot({ path: path.join(evidence, 'materials-tablet-dark.png'), fullPage: true });
      await teacher.setViewportSize({ width: 390, height: 844 });
      await materials.getByRole('button', { name: 'Refresh', exact: true }).scrollIntoViewIfNeeded();
      await expect(materials.getByRole('button', { name: 'Refresh', exact: true })).toBeInViewport();
      await audit('sfu-session-materials');
      const archive = materials.getByRole('button', { name: 'Archive keyboard notes' });
      await archive.scrollIntoViewIfNeeded(); await expect(archive).toBeInViewport();
      await teacher.screenshot({ path: path.join(evidence, 'materials-phone-dark.png'), fullPage: true });
      await navigate(teacher, '/account/settings');
      await teacher.getByLabel(/Appearance/).selectOption('light');
      await teacher.getByRole('button', { name: 'Save preferences', exact: true }).click();
      await expect(teacher.getByText('Preferences saved.', { exact: true })).toBeVisible();
      await teacher.emulateMedia({ colorScheme: 'dark' });
      await teacher.goto(harness.urlFor('teacher'));
      const enter = teacher.getByRole('button', { name: 'Enter Live Class', exact: true });
      await expect(enter).toBeEnabled(); await enter.click();
      await expect(teacher.locator('.teacher-preflight-backdrop')).toHaveCount(0);
      await waitJoined(teacher, 'teacher');
      await expect(teacher.locator('html')).toHaveAttribute('data-theme', 'light');
      await expect(materials.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
      await expect(materials.getByRole('button', { name: 'Archive keyboard notes' })).toHaveCount(1);
      await audit('sfu-session-materials');
      await teacher.screenshot({ path: path.join(evidence, 'materials-phone-light.png'), fullPage: true });
    });
    await testInfo.attach('UI evidence directory', { body: evidence, contentType: 'text/plain' });
  } finally { await harness.close(); }
});
