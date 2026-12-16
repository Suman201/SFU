import { expect, test } from '@playwright/test';
import { assertBoardsEqual, createClassroomHarness, elementCount, enterStudentClassroom } from './helpers/whiteboard-classroom';

test('live lesson keeps both boards and classroom controls usable at compact widths', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium synthetic media devices');
  test.setTimeout(180_000);
  const room = await createClassroomHarness({
    frontendPort: 4581, backendPort: 3481, batchName: 'Geometry workshop',
  });
  const { teacher, student, urlFor } = room;
  const errors: string[] = [];
  try {
    for (const page of [teacher, student]) {
      page.on('pageerror', e => errors.push(e.message));
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    await teacher.goto(urlFor('teacher'));
    const start = teacher.getByRole('button', { name: 'Start Live Class', exact: true });
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await start.click();
    await expect(teacher.locator('.teacher-preflight-backdrop')).toHaveCount(0, { timeout: 45_000 });
    await expect(teacher.getByRole('button', { name: /^(?:Writing Pen|Pen: solid)$/ })).toBeEnabled({ timeout: 20_000 });
    await enterStudentClassroom(student, urlFor('student'));
    await expect(student.locator('video.stage-video')).toBeVisible({ timeout: 30_000 });
    for (const [width, height] of [[1440, 900], [1280, 720], [820, 1024], [390, 844], [320, 640]]) {
      for (const [role, page] of [['teacher', teacher], ['student', student]] as const) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        const board = page.locator('sfu-whiteboard');
        await expect(board).toBeVisible();
        await expect.soft(board).toBeInViewport();
        const drawer = page.locator('#lesson-panel');
        await expect(drawer).toBeHidden();
        await expect.poll(async () => {
          const bounds = await board.boundingBox();
          return bounds && bounds.x <= 1 && bounds.width >= width - 2 && bounds.height > height * .70;
        }, { message: role + ' full-width board at ' + width }).toBe(true);
        for (const button of await page.locator('.lesson-actions button:visible').all()) {
          await expect(button).toBeInViewport({ ratio: 1 });
          await expect(button).toHaveAccessibleName(/.+/);
          const bounds = (await button.boundingBox())!;
          expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(38);
        }
        await page.screenshot({ path: info.outputPath(role + '-' + width + '.png'), animations: 'disabled' });
        if (width === 1440 || width === 390) {
          if (role === 'student') {
            const camera = page.getByRole('button', { name: 'Teacher camera', exact: true });
            const preview = page.locator('.teacher-pip video');
            await expect(preview).toBeInViewport({ ratio: 1 });
            await expect.poll(() => preview.evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);
            await expect(board).toBeVisible();
            await camera.click();
            await expect(preview).toHaveCount(0);
            await camera.click();
            await expect(preview).toBeInViewport({ratio: 1});
          }
          const original = await board.boundingBox();
          const tools = page.getByRole('navigation', { name: 'Classroom panels' });
          const panels = [
            ['chat', 'Class chat', '.chat-panel'],
            ['people', /^Participants \(/, '.participant-list'],
            ['materials', 'Open class materials', 'sfu-session-materials'],
            ['settings', 'Class settings', 'sfu-whiteboard-source'],
            ...(role === 'teacher' ? [['history', 'Board history', '.whiteboard-memory-panel']] as const : [])
          ] as const;
          for (const [panel, name, content] of panels) {
            const trigger = tools.getByRole('button', { name, exact: true });
            await trigger.click();
            await expect(trigger).toHaveAttribute('aria-expanded', 'true');
            await expect(tools.locator('button[aria-expanded=true]')).toHaveCount(1);
            await expect(drawer.locator(content)).toBeVisible();
            await expect(drawer).toBeInViewport({ ratio: .99 });
            expect(await board.boundingBox()).toEqual(original);
            expect(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
            if (width >= 1000) expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(360);
            if (panel === 'chat') {
              const composer = (await drawer.locator('.chat-composer').boundingBox())!;
              const history = (await drawer.locator('.message-list').boundingBox())!;
              expect(history.y - (await drawer.boundingBox())!.y).toBeLessThanOrEqual(role === 'teacher' ? 100 : 58);
              expect(composer.height).toBeLessThanOrEqual(68);
              expect(await drawer.locator('.chat-panel').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
            }
            if (panel === 'people' && role === 'teacher') {
              const moderation = drawer.locator('.participant-controls button');
              await expect(moderation.first()).toBeVisible();
              for (const action of await moderation.all()) {
                const box = (await action.boundingBox())!;
                expect(box.x + box.width).toBeLessThanOrEqual(width);
                await expect(action).toHaveAccessibleName(/.+/);
              }
            }
            if (panel === 'settings' && role === 'student') {
              const rows = await drawer.locator('.room-settings > *:visible').evaluateAll(nodes =>
                nodes.map(n => { const { top, bottom } = n.getBoundingClientRect(); return { top, bottom }; }));
              for (let i = 1; i < rows.length; i++) expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom);
            }
            await page.screenshot({ path: info.outputPath(role + '-' + panel + '-' + width + '.png'), animations: 'disabled' });
          }
          const last = tools.locator('button[aria-expanded=true]');
          const name = await last.getAttribute('aria-label');
          await page.keyboard.press('Escape');
          await expect(drawer).toBeHidden();
          await expect(tools.getByRole('button', { name: name!, exact: true })).toBeFocused();
          const chat = tools.getByRole('button', { name: 'Class chat', exact: true });
          await chat.click();
          await drawer.getByRole('button', { name: 'Collapse chat' }).click();
          await expect(drawer).toBeHidden();
          await expect(chat).toBeFocused();
          expect(await board.boundingBox()).toEqual(original);
        }
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), role + ' at ' + width).toBe(true);
      }
    }
    await student.getByRole('button', { name: 'Close whiteboard', exact: true }).click();
    for (const [width, height] of [[320, 640], [390, 844], [844, 390], [1440, 900]]) {
      await student.setViewportSize({ width, height });
      const buttons = student.locator('.lesson-actions > *');
      for (const button of await buttons.all()) await expect.soft(button).toBeInViewport({ ratio: 1 });
      const frame = await student.locator('.video-frame').boundingBox();
      const controls = await student.locator('.live-media-controls').boundingBox();
      expect.soft(frame!.y + frame!.height).toBeLessThanOrEqual(controls!.y + 1);
      expect(frame!.width).toBeGreaterThanOrEqual(width - 2);
      await expect(student.locator('#lesson-panel')).toBeHidden();
      expect.soft(frame!.height).toBeGreaterThan(height * .4);
      await student.screenshot({ path: info.outputPath('video-' + width + '.png'), animations: 'disabled' });
    }
    // Keep a real lesson in progress while the teacher checks a request and the learner asks a question.
    await teacher.setViewportSize({ width: 1440, height: 900 });
    await student.locator('.student-whiteboard-button').click();
    const board = teacher.locator('sfu-whiteboard');
    await board.getByRole('button', { name: 'Menu', exact: true }).click();
    await board.locator('.menu-dropdown').getByRole('button', { name: 'Math tools', exact: true }).click();
    await board.locator('.math-tools-tabs').getByRole('button', { name: 'Subjects', exact: true }).click();
    await board.getByRole('searchbox', { name: 'Search templates' }).fill('Equation Solving');
    await board.locator('.subject-template-card').first().getByRole('button', { name: 'Current page', exact: true }).click();
    const closeMath = board.getByRole('button', { name: 'Close math tools' });
    if (await closeMath.isVisible()) await closeMath.click();
    await expect.poll(() => elementCount(student)).toBeGreaterThan(0);
    await assertBoardsEqual(teacher, student);
    await teacher.screenshot({ path: info.outputPath('teacher-lesson.png') });
    await student.screenshot({ path: info.outputPath('student-lesson.png') });
    await student.getByRole('button', { name: 'Raise hand', exact: true }).click();
    const requests = teacher.getByRole('button', { name: /Participants .*1 request/ });
    await expect(requests).toBeVisible();
    await requests.click();
    await expect(teacher.locator('.hand-raise-queue')).toBeVisible();
    await teacher.screenshot({ path: info.outputPath('teacher-question.png') });
    await student.getByRole('button', { name: 'Class chat', exact: true }).click();
    const composer = student.getByRole('textbox', { name: 'Send message', exact: true });
    await composer.fill('Can we go through the second step together?');
    await student.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(teacher.locator('.chat-button .badge')).toBeVisible();
    await teacher.getByRole('button', { name: 'Class chat', exact: true }).click();
    await expect(teacher.locator('.chat-pane')).toContainText('Can we go through the second step together?');
    const teacherChat = teacher.locator('.chat-panel');
    const reply = teacherChat.getByRole('textbox', { name: 'Send message', exact: true });
    await reply.fill('Yes. Which operation would undo adding three?');
    await teacherChat.getByRole('button', { name: 'Broadcast', exact: true }).click();
    await expect(reply).toHaveValue('');
    await expect(teacherChat.getByText('Visible to the whole class')).toBeVisible();
    await teacher.screenshot({ path: info.outputPath('teacher-broadcast.png') });
    await teacherChat.getByRole('button', { name: 'Private', exact: true }).click();
    await expect(reply).toHaveValue('Yes. Which operation would undo adding three?');
    await teacherChat.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(student.locator('.message-list')).toContainText('Which operation would undo adding three?');
    await teacher.screenshot({ path: info.outputPath('teacher-reply.png') });
    for (const page of [teacher, student]) {
      for (const bubble of await page.locator('.message-list .message').all()) {
        expect((await bubble.boundingBox())!.height).toBeLessThanOrEqual(85);
      }
    }
    await student.screenshot({ path: info.outputPath('student-question.png') });
    for (const [role, page] of [['teacher', teacher], ['student', student]] as const) {
      await page.setViewportSize({ width: 320, height: 640 });
      const log = page.getByRole('log', { name: 'Class messages' });
      await expect(log.locator('.message')).toHaveCount(2);
      await expect(page.locator('.chat-composer')).toBeInViewport({ ratio: 1 });
      expect(await log.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(role + '-chat-320.png'), animations: 'disabled' });
    }
    await teacher.keyboard.press('Escape');
    await student.keyboard.press('Escape');
    await assertBoardsEqual(teacher, student);
    expect(errors).toEqual([]);
  } finally {
    await room.close();
  }
});
