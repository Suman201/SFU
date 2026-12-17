import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import AxeBuilder from '@axe-core/playwright';
import { board, createClassroomHarness, elementCount, enterStudentClassroom, enterTeacherClassroom, login } from './helpers/whiteboard-classroom';

async function peer(batchId: string) {
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!).asPromise();
  try {
    const db = connection.db!;
    const user = await db.collection('users').findOne({ email: 'student.one@example.com' });
    const enrollment = await db.collection('student_enrollments').findOne({ batchId });
    if (!user || !enrollment) throw new Error('Missing classroom fixture');
    const _id = new mongoose.Types.ObjectId();
    const email = randomUUID() + '@example.com';
    await db.collection('users').insertOne({ _id, name: 'Jamie', email, displayName: 'Jamie',
      roles: ['STUDENT'], status: 'active', permissions: user.permissions, disabled: false,
      passwordHash: user.passwordHash, refreshTokenIds: [] });
    const row = { ...enrollment, _id: randomUUID(), studentId: String(_id), studentName: 'Jamie', studentEmail: email };
    await db.collection<typeof row>('student_enrollments').insertOne(row);
    return { email, id: String(_id) };
  } finally { await connection.close(); }
}

async function draw(page: Page, points: number[][], practice = false) {
  const box = await page.locator((practice ? 'dialog[open] ' : '') + 'canvas.whiteboard-canvas').boundingBox();
  if (!box) throw new Error('Missing canvas');
  for (const [i, [x, y]] of points.entries()) {
    await page.mouse.move(box.x + 95 + x!, box.y + 75 + y!, { steps: i ? 10 : 1 });
    if (!i) await page.mouse.down();
  }
  await page.mouse.up();
}

async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

test('private answers, comparison, drawing assistance, replay and two PowerPoint formats', async ({}, info) => {
  test.setTimeout(280000);
  const { createConverter } = require(resolve('infra/docker/board-converter.cjs'));
  const { decks } = require(resolve('tests/operations/board-converter.test.cjs'));
  const converter: Server = createConverter();
  converter.listen(0, '127.0.0.1');
  await once(converter, 'listening');
  const prior = process.env.WHITEBOARD_CONVERTER_URL;
  process.env.WHITEBOARD_CONVERTER_URL = 'http://127.0.0.1:' + (converter.address() as AddressInfo).port;
  let room: Awaited<ReturnType<typeof createClassroomHarness>> | undefined;
  try {
    room = await createClassroomHarness({ frontendPort: 4591, backendPort: 3491, batchName: 'Practice ' + randomUUID(),
      teacherDevice: { hasTouch: true, viewport: { width: 1366, height: 900 } } });
    const { student, teacher, studentTokens, teacherTokens, fixture, stack, urlFor } = room;
    const errors: string[] = [];
    for (const page of [teacher, student]) page.on('pageerror', e => errors.push(e.message));
    const other = await peer(fixture.batchId);
    const second = await login(stack.nodeAUrl, other.email, 'Password@12345');
    await enterTeacherClassroom(teacher, urlFor('teacher'));
    await enterStudentClassroom(student, urlFor('student'));
    const endpoint = stack.nodeAUrl + '/api/v1/class-sessions/' + fixture.sessionId + '/whiteboard/';
    const request = (token: string, path: string, payload?: object, query = '') =>
      fetch(endpoint + path + '?batchId=' + fixture.batchId + query, {
        method: payload ? 'PUT' : 'GET', body: payload ? JSON.stringify(payload) : undefined,
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
      });
    const studentToken = studentTokens.accessToken;
    const teacherToken = teacherTokens.accessToken;
    const workspace = (page: Page) => page.locator('sfu-board-workspace dialog[open]');
    const close = async (page: Page) => {
      await workspace(page).getByRole('button', { name: 'Close workspace' }).click();
      await expect(workspace(page)).toHaveCount(0);
      await expect(page.locator('sfu-whiteboard')).toHaveCount(1);
    };
    const capture = async (page: Page, file: string) => {
      await page.mouse.move(1, 1);
      await page.screenshot({ path: info.outputPath(file + '.png'), animations: 'disabled' });
      const dimensions = await workspace(page).evaluate(el => el.scrollWidth - el.clientWidth);
      expect(dimensions).toBeLessThanOrEqual(1);
    };

    await menu(student, 'My board');
    const sheet = workspace(student);
    await expect(sheet.locator('canvas.whiteboard-canvas')).toBeVisible();
    await sheet.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    const saved = student.waitForResponse(r => r.url().includes('/whiteboard/practice?') && r.request().method() === 'PUT');
    await draw(student, [[0,0],[80,90],[140,0]], true);
    const response = await saved;
    expect(response.ok(), await response.text()).toBeTruthy();
    await expect(sheet.getByText('Saved', { exact: true })).toBeVisible();
    await capture(student, 'private-answer');
    await student.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(student.locator('sfu-whiteboard')).toHaveCount(1);
    expect(await elementCount(teacher)).toBe(0);
    expect(await elementCount(student)).toBe(0);
    const own = (await (await request(studentToken, 'practice')).json()).data;
    expect(own.elements).toBe(1);
    expect((await request(studentToken, 'practice', { revision: 0, snapshot: own.snapshot })).status).toBe(409);
    expect((await request(studentToken, 'practice', undefined, '&studentId=' + other.id)).status).toBe(403);
    expect((await request(studentToken, 'practice/roster')).status).toBe(403);
    expect((await request(studentToken, 'replay')).status).toBe(403);
    expect((await request(teacherToken, 'practice', { revision: 0, snapshot: own.snapshot })).status).toBe(403);
    const snapshot = structuredClone(own.snapshot);
    snapshot.pages[0].elements[0].points = [{x:20,y:120},{x:80,y:20},{x:140,y:120}];
    const peerSave = await request(second.accessToken, 'practice', { revision: 0, snapshot });
    expect(peerSave.ok, await peerSave.text()).toBeTruthy();
    await menu(teacher, 'Student boards');
    const monitor = workspace(teacher);
    await expect(monitor.locator('article')).toHaveCount(1);
    await monitor.locator('aside button[aria-pressed="false"]').first().click();
    await expect(monitor.locator('article')).toHaveCount(2);
    await expect(monitor.getByRole('heading', { name: 'Jamie' })).toBeVisible();
    await capture(teacher, 'comparison');
    const results = await new AxeBuilder({ page: teacher }).include('sfu-board-workspace dialog[open]').analyze();
    expect(results.violations.filter(v => ['critical','serious'].includes(v.impact ?? '')).map(v => [v.id, v.nodes.map(node => node.html)])).toEqual([]);
    await teacher.setViewportSize({ width: 1024, height: 768 });
    await teacher.evaluate(() => document.documentElement.dataset['theme'] = 'dark');
    await capture(teacher, 'comparison-tablet-dark');
    await teacher.setViewportSize({ width: 390, height: 844 });
    await capture(teacher, 'comparison-phone');
    await close(teacher);
    await teacher.setViewportSize({ width: 1366, height: 900 });
    await teacher.evaluate(() => document.documentElement.dataset['theme'] = 'light');
    await menu(student, 'My board');
    await expect(sheet.locator('canvas.whiteboard-canvas')).toBeVisible();
    await expect.poll(() => sheet.locator('sfu-whiteboard').evaluate(el =>
      (window as any).ng.getComponent(el).exportBoardState().pages[0].elements.length)).toBe(1);
    // Fail only the first practice write. The lesson socket stays live.
    let interrupted = false;
    await student.route('**/whiteboard/practice?*', async route => {
      if (!interrupted && route.request().method() === 'PUT') {
        interrupted = true;
        return route.abort('connectionreset');
      }
      return route.continue();
    });
    await sheet.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    await draw(student, [[0,115],[70,180],[140,115]], true);
    await expect(sheet.getByRole('alert')).toContainText('Could not save');
    await sheet.getByRole('button', { name: 'Retry' }).click();
    await expect(sheet.getByText('Saved', { exact: true })).toBeVisible();
    const recovered = (await (await request(studentToken, 'practice')).json()).data;
    expect(recovered.elements).toBe(2);
    const separateTab = await request(studentToken, 'practice', { snapshot: own.snapshot, revision: recovered.revision });
    expect(separateTab.ok).toBeTruthy();
    await draw(student, [[200,40],[230,90],[280,40]], true);
    await expect(sheet.getByRole('alert')).toContainText('newer answer');
    await sheet.getByRole('button', { name: 'Close workspace' }).click();
    await sheet.getByRole('button', { name: 'Close without saving' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(student.locator('sfu-whiteboard')).toHaveCount(1);
    expect((await (await request(studentToken, 'practice')).json()).data.elements).toBe(1);
    expect(await elementCount(student)).toBe(0);
    await menu(student, 'My board');
    await expect(sheet.locator('canvas.whiteboard-canvas')).toBeVisible();
    await student.setViewportSize({ width: 390, height: 844 });
    await capture(student, 'practice-phone');
    const studentAccessibility = await new AxeBuilder({ page: student }).include('sfu-board-workspace dialog[open]').analyze();
    expect(studentAccessibility.violations.filter(v => ['critical','serious'].includes(v.impact ?? '')).map(v => [v.id, v.nodes.map(node => node.html)])).toEqual([]);
    await close(student);
    await student.setViewportSize({ width: 1280, height: 820 });

    await teacher.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    for (const path of [[[10,0],[10,70]], [[42,35],[100,35]], [[71,5],[71,65]], [[134,0],[134,70]]]) await draw(teacher,path);
    await expect.poll(() => elementCount(student)).toBe(4);
    await menu(teacher, 'Convert handwriting');
    const review = teacher.getByRole('dialog', { name: 'Review handwriting' });
    await review.getByRole('button', { name: 'Equation', exact: true }).click();
    const input = review.getByRole('textbox');
    expect((await input.inputValue()).replaceAll(' ', '')).toBe('1+1');
    await input.fill('1+1=2');
    await teacher.screenshot({ path: info.outputPath('recognition.png') });
    await review.getByRole('button', { name: 'Replace ink' }).click();
    await expect.poll(() => elementCount(student)).toBe(1);
    expect((await board(student)).pages[0].elements[0]).toMatchObject({ type: 'equation', raw: '1+1=2' });
    await teacher.keyboard.press('Control+z');
    await expect.poll(() => elementCount(student)).toBe(4);
    await teacher.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    await teacher.getByRole('button', { name: 'Pen settings', exact: true }).click();
    await teacher.getByText('Smart shapes', { exact: true }).click();
    await teacher.keyboard.press('Escape');
    await draw(teacher, [[220,0],[356,3],[354,100],[220,98],[221,0]]);
    await expect.poll(() => elementCount(student)).toBe(5);
    expect((await board(student)).pages[0].elements.at(-1)).toMatchObject({ type: 'shape', shape: 'rectangle' });
    const live = await board(teacher);
    for (const page of [teacher, student]) {
      await menu(page, 'Replay lesson');
      const replay = workspace(page);
      await replay.getByRole('button', { name: 'Next', exact: true }).click();
      await expect(replay.getByRole('slider')).toHaveValue('1');
      await replay.getByRole('button', { name: 'Previous', exact: true }).click();
      await replay.getByRole('button', { name: 'Play', exact: true }).click();
      await expect.poll(async () => Number(await replay.getByRole('slider').inputValue())).toBeGreaterThan(1);
      await replay.getByRole('button', { name: 'Pause' }).click();
      // Move past setup commands to the last visible stroke and inspect the read-only frame.
      await replay.getByRole('slider').press('End');
      await expect.poll(() => replay.locator('sfu-whiteboard').evaluate(el =>
        (window as any).ng.getComponent(el).exportBoardState().pages[0].elements.length)).toBe(5);
      await capture(page, page === teacher ? 'teacher-replay' : 'student-replay');
      await close(page);
    }
    expect(await board(teacher)).toEqual(live);
    expect(await board(student)).toEqual(live);
    const files = await decks();
    const denied = new FormData();
    denied.append('files', new Blob([files.pptx]), 'fixture.pptx');
    expect((await fetch(endpoint + 'presentation?batchId=' + fixture.batchId, { method: 'POST', body: denied,
      headers: { authorization: 'Bearer ' + studentToken } })).status).toBe(403);
    for (const ext of ['ppt', 'pptx']) {
      const count = (await board(teacher)).pages.length;
      const chooser = teacher.waitForEvent('filechooser');
      await menu(teacher, 'Import PowerPoint');
      const converted = teacher.waitForResponse(r => r.url().includes('/whiteboard/presentation') && r.request().method() === 'POST');
      await (await chooser).setFiles({ name: 'fixture.' + ext, buffer: files[ext], mimeType: ext === 'ppt' ?
        'application/vnd.ms-powerpoint' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
      const pdf = await converted;
      expect(pdf.status(), pdf.ok() ? '' : await pdf.text()).toBeLessThan(300);
      await expect.poll(async () => (await board(teacher)).pages.length).toBe(count + 2);
      await expect.poll(async () => (await board(student)).pages.length).toBe(count + 2);
    }
    await teacher.screenshot({ path: info.outputPath('powerpoint.png') });
    expect(errors).toEqual([]);
  } finally {
    await room?.close();
    converter.close();
    if (prior === undefined) delete process.env.WHITEBOARD_CONVERTER_URL;
    else process.env.WHITEBOARD_CONVERTER_URL = prior;
  }
});
