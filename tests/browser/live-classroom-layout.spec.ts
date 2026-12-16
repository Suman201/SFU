import { expect, test } from '@playwright/test';
import { createClassroomHarness, enterStudentClassroom } from './helpers/whiteboard-classroom';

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
        if (width >= 1000) {
          await expect.soft.poll(async () => {
            const bounds = await board.boundingBox();
            return bounds && bounds.width > width * .6 && bounds.height > height * .55;
          }, { message: role + ' board fits ' + width }).toBe(true);
        }
        await page.screenshot({ path: info.outputPath(role + '-' + width + '.png'), animations: 'disabled' });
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
      expect.soft(frame!.height).toBeGreaterThan(height * .4);
      await student.screenshot({ path: info.outputPath('video-' + width + '.png'), animations: 'disabled' });
    }
    expect(errors).toEqual([]);
  } finally {
    await room.close();
  }
});
