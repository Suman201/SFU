import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { WhiteboardCommandEvent } from '@native-sfu/contracts';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { io, type Socket } from 'socket.io-client';
import {
  assertBoardsEqual, createClassroomHarness, elementCount, enterStudentClassroom,
  enterTeacherClassroom, login, pointerStroke, seedClassroom, startAcceptanceStack, takeOffline, waitJoined
} from './helpers/whiteboard-classroom';

// Called only after startAcceptanceStack has verified the isolated test database.
async function enrollClass(batchId: string) {
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!).asPromise();
  try {
    const db = connection.db!;
    const student = await db.collection('users').findOne({ email: 'student.one@example.com' });
    const batch = await db.collection<{ _id: string; teacherId: string }>('batches').findOne({ _id: batchId });
    if (!student || !batch) throw new Error('Expected seeded classroom fixtures');
    const students = Array.from({ length: 30 }, (_, i) => ({
      _id: new mongoose.Types.ObjectId(), name: 'Class member ' + (i + 1),
      displayName: 'Class member ' + (i + 1), email: randomUUID() + '@example.com',
      roles: ['STUDENT'], permissions: student.permissions, status: 'active', disabled: false,
      passwordHash: student.passwordHash, refreshTokenIds: []
    }));
    await db.collection<typeof students[number]>('users').insertMany(students);
    const enrollments = students.map(user => ({
      _id: randomUUID(), studentId: String(user._id), studentName: user.name, studentEmail: user.email,
      batchId, teacherId: batch.teacherId, status: 'active', enrolledAt: new Date(), createdAt: new Date()
    }));
    await db.collection<typeof enrollments[number]>('student_enrollments').insertMany(enrollments);
    return students.map(student => student.email);
  } finally { await connection.close(); }
}

async function ack<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  const result = await socket.timeout(15000).emitWithAck(event, payload);
  if (!result?.ok) throw new Error(event + ' failed. ' + (result?.error?.message ?? 'No acknowledgement'));
  return result.data;
}

test('30 enrolled students receive ordered edits, including after a retry and rejoin', async ({}, info) => {
  test.setTimeout(180_000);
  const stack = await startAcceptanceStack({ frontendPort: 4596, backendPort: 3496 });
  const sockets: Socket[] = [];
  try {
    const { sessionId, batchId } = await seedClassroom({ enrollStudent: false, batchName: 'Shared board ' + randomUUID() });
    const emails = await enrollClass(batchId);
    const base = stack.nodeAUrl;
    const endpoint = base + '/api/v1/class-sessions/' + sessionId;
    const teacher = await login(base, 'teacher.one@example.com', 'Password@12345');
    const response = await fetch(endpoint + '/start', {
      method: 'POST', body: JSON.stringify({ batchId }), signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + teacher.accessToken, 'content-type': 'application/json' }
    });
    expect(response.ok).toBeTruthy();
    const { roomId } = (await response.json()).data;
    const join = async (token: string) => {
      const socket = io(base + '/sfu', { transports: ['websocket'], auth: { token }, reconnection: false });
      sockets.push(socket);
      const received: number[] = [];
      socket.on('whiteboard:command', (event: WhiteboardCommandEvent) => received.push(event.operationSeq!));
      const { participantId } = await ack<{ participantId: string }>(socket, 'room:join', { roomId });
      return { socket, received, token, participantId };
    };
    const host = await join(teacher.accessToken);
    const viewers: Awaited<ReturnType<typeof join>>[] = [];
    // Bound concurrent password verification and classroom admissions on small CI runners.
    for (let i = 0; i < emails.length; i += 5) {
      viewers.push(...await Promise.all(emails.slice(i, i + 5).map(async email =>
        join((await login(base, email, 'Password@12345')).accessToken))));
    }
    expect(new Set(viewers.map(viewer => viewer.participantId)).size).toBe(30);
    const expected: number[] = [];
    const ids: string[] = [];
    const times: number[] = [];
    const send = async (n: number) => {
      const element = {
        id: randomUUID(), type: 'stroke', color: '#073941', width: 3,
        points: Array.from({ length: 40 }, (_, x) => ({ x: 25 + x, y: 10 * n + x }))
      };
      const request = { roomId, operationId: randomUUID(), command: { type: 'upsert', pageId: 'page-1', element } };
      const start = performance.now();
      const event = await ack<WhiteboardCommandEvent>(host.socket, 'whiteboard:command', request);
      times.push(Math.round(performance.now() - start));
      expect(event.operationSeq).toBe(n);
      expected.push(n);
      ids.push(element.id);
      if (n === 6) {
        const replay = await ack<WhiteboardCommandEvent>(host.socket, 'whiteboard:command', request);
        expect(replay).toMatchObject({ idempotentReplay: true, operationSeq: n });
      }
    };
    for (let n = 1; n <= 10; n++) await send(n);
    await expect.poll(() => viewers.map(v => v.received)).toEqual(viewers.map(() => expected));
    const interrupted = viewers.pop()!;
    interrupted.socket.disconnect();
    for (let n = 11; n <= 20; n++) await send(n);
    const restored = await join(interrupted.token);
    const snapshot = await fetch(endpoint + '/whiteboard?batchId=' + batchId, {
      headers: { authorization: 'Bearer ' + interrupted.token }, signal: AbortSignal.timeout(15000)
    });
    expect(snapshot.ok).toBeTruthy();
    const memory = (await snapshot.json()).data;
    expect(memory.lastOperationSeq).toBe(20);
    expect(memory.snapshot.pages[0].elements.map((element: { id: string }) => element.id)).toEqual(ids);
    for (let n = 21; n <= 30; n++) await send(n);
    await expect.poll(() => viewers.map(v => v.received)).toEqual(viewers.map(() => expected));
    await expect.poll(() => restored.received).toEqual(expected.slice(20));
    expect(interrupted.received).toEqual(expected.slice(0, 10));
    await writeFile(info.outputPath('classroom-delivery.json'), JSON.stringify({
      enrolled: 30, operations: 30, duplicateRetries: 1, rejoined: 1, snapshotAfter: 20,
      localAckMs: times, mediaStreams: 0
    }, null, 2));
  } finally {
    for (const socket of sockets) socket.disconnect();
    await stack.stop();
  }
});

test('read the shared lesson by keyboard and recover from missing and delayed updates', async ({}, info) => {
  test.setTimeout(240_000);
  const room = await createClassroomHarness({
    frontendPort: 4597, backendPort: 3497, batchName: 'Accessible classroom ' + randomUUID(),
    teacherDevice: { hasTouch: true, viewport: { width: 1366, height: 900 } }
  });
  const { teacher, student, teacherContext, studentContext, urlFor } = room;
  const errors: string[] = [];
  let delayCommands = false;
  let dropped = 0;
  let delayed = 0;
  let failedReads = 0;
  let readsToFail = 0;
  const snapshots = /\/class-sessions\/[^/]+\/whiteboard\?/;
  try {
    for (const page of [teacher, student]) {
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (response.status() >= 400 && /\/chat(?:\/summary)?$/.test(new URL(response.url()).pathname)) {
          errors.push('Chat failed to recover (' + response.status() + ')');
        }
      });
    }
    // Forward real Socket.IO traffic, losing one update and delaying subsequent edits.
    await student.routeWebSocket(/\/socket\.io\//, client => {
      const server = client.connectToServer();
      server.onMessage(message => {
        if (delayCommands && typeof message === 'string' && message.includes('"whiteboard:command"')) {
          if (!dropped) { dropped++; return; }
          delayed++;
          setTimeout(() => client.send(message), 350);
        } else client.send(message);
      });
    });
    for (const page of [teacher, student]) await page.route(snapshots, async route => {
      if (route.request().method() === 'GET' && readsToFail > 0) {
        failedReads++;
        readsToFail--;
        return route.abort('connectionreset');
      }
      return route.continue();
    });
    await enterTeacherClassroom(teacher, urlFor('teacher'));
    await enterStudentClassroom(student, urlFor('student'));
    const tools = teacher.locator('sfu-whiteboard');
    const canvas = tools.locator('canvas.whiteboard-canvas');
    const viewer = student.locator('sfu-whiteboard');
    const studentCanvas = viewer.locator('canvas.whiteboard-canvas');
    const text = 'Subtract six from both sides.';
    await tools.getByRole('button', { name: 'Text', exact: true }).click();
    await canvas.click({ position: { x: 240, y: 140 } });
    const editor = tools.getByRole('textbox', { name: 'Whiteboard text' });
    await editor.fill(text);
    await editor.press('Enter');
    await tools.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    await expect.poll(() => elementCount(student)).toBe(1);

    const settings = tools.getByRole('button', { name: 'Pen settings' });
    await settings.click();
    await tools.getByRole('checkbox', { name: 'Stylus only for touchscreens' }).check();
    await teacher.screenshot({ path: info.outputPath('stylus-settings.png'), animations: 'disabled' });
    await settings.click();
    const bounds = (await canvas.boundingBox())!;
    const input = await teacher.context().newCDPSession(teacher);
    const point = { x: bounds.x + 220, y: bounds.y + 230 };
    try {
      await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x + 120 }] });
      await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      expect(await elementCount(teacher)).toBe(1);
      for (const [type, offset, force] of [['mousePressed', 0, 0.2], ['mouseMoved', 100, 0.8], ['mouseReleased', 100, 0]] as const) {
        await input.send('Input.dispatchMouseEvent', {
          type, x: point.x + offset, y: point.y, pointerType: 'pen', button: 'left', force,
          buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1
        });
      }
    } finally { await input.detach(); }
    await expect.poll(() => elementCount(student)).toBe(2);
    await assertBoardsEqual(teacher, student);

    const deckButton = tools.getByRole('button', { name: 'Slide Deck & Manager' });
    await deckButton.press('Enter');
    await tools.getByRole('button', { name: 'Read current slide' }).press('Enter');
    const reader = tools.getByRole('dialog', { name: 'Slide contents' });
    await expect(reader).toContainText(text);
    await expect(reader).toContainText('Editing enabled');
    await reader.getByRole('button', { name: 'Close' }).press('Enter');
    await expect(deckButton).toBeFocused();
    await expect(studentCanvas).toHaveAccessibleDescription(/Slide 1 of 1.*Read only.*Press Enter/);
    await studentCanvas.press('Enter');
    const dialog = viewer.getByRole('dialog', { name: 'Slide contents' });
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
    await expect(dialog).toContainText('1 pen stroke');
    expect(await dialog.ariaSnapshot()).toContain(text);
    for (const [theme, width] of [['light', 1024], ['dark', 390]] as const) {
      await student.setViewportSize({ width, height: 844 });
      await student.evaluate(value => document.documentElement.dataset['theme'] = value, theme);
      const scan = await new AxeBuilder({ page: student }).include('.slide-reader')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      await student.screenshot({ path: info.outputPath('reader-' + theme + '.png') });
      expect(scan.violations.map(v => [v.id, v.nodes.map(n => n.failureSummary)])).toEqual([]);
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    }
    await student.keyboard.press('Escape');
    await expect(studentCanvas).toBeFocused();
    await student.setViewportSize({ width: 1366, height: 900 });
    delayCommands = true;
    readsToFail = 1;
    for (const index of [0, 1, 2]) await pointerStroke(teacher, index);
    await expect.poll(() => failedReads).toBe(1);
    await expect.poll(() => elementCount(student)).toBe(5);
    expect(dropped).toBe(1);
    expect(delayed).toBeGreaterThanOrEqual(2);
    delayCommands = false;
    await assertBoardsEqual(teacher, student);

    await takeOffline(student, studentContext, 'student');
    await pointerStroke(teacher, 3);
    readsToFail = 3;
    await studentContext.setOffline(false);
    await waitJoined(student, 'student');
    const retry = student.getByRole('button', { name: 'Retry loading board' });
    await expect(retry).toBeVisible();
    expect(failedReads).toBe(4);
    const checkRetry = async (page: typeof student) => {
      const scan = await new AxeBuilder({ page }).include('.board-retry').withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(scan.violations.map(v => [v.id, v.nodes.map(n => n.failureSummary)])).toEqual([]);
    };
    await student.setViewportSize({ width: 390, height: 844 });
    await expect(student.locator('.student-session-shell')).toBeInViewport({ ratio: 0.99 });
    await student.screenshot({ path: info.outputPath('retry-student.png') });
    await checkRetry(student);
    await retry.click();
    await expect(retry).toBeHidden();
    await expect.poll(() => elementCount(student)).toBe(6);
    await assertBoardsEqual(teacher, student);
    await takeOffline(teacher, teacherContext, 'teacher');
    readsToFail = 3;
    await teacherContext.setOffline(false);
    await waitJoined(teacher, 'teacher');
    const teacherRetry = teacher.getByRole('button', { name: 'Retry loading board' });
    await expect(teacherRetry).toBeVisible();
    expect(failedReads).toBe(7);
    await expect(canvas).toHaveAccessibleName('Read-only class whiteboard');
    await expect(teacher.locator('.class-session-shell')).toBeInViewport({ ratio: 0.99 });
    await teacher.screenshot({ path: info.outputPath('retry-teacher.png') });
    await checkRetry(teacher);
    await teacherRetry.click();
    await expect(canvas).toHaveAccessibleName('Writable class whiteboard');
    await assertBoardsEqual(teacher, student);
    expect(errors).toEqual([]);
    await writeFile(info.outputPath('recovery.json'), JSON.stringify({ dropped, delayed, delayMs: 350, failedReads, finalElements: 6 }));
  } finally { await room.close(); }
});
