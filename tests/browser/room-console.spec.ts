import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { createClassroomHarness, startAcceptanceStack } from './helpers/whiteboard-classroom';
import { runtimeUrl } from './helpers/local-ui-stack';
import { settlePresentation } from './helpers/settle-presentation';

test('a teacher can create a room and a student can join by ID from a phone', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Uses the classroom harness with simulated devices.');
  test.setTimeout(180_000);
  const stack = await startAcceptanceStack();
  // This stack enforces the isolated whiteboard_acceptance database.
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!).asPromise();
  const users = connection.db!.collection<{ email: string; roles: string[] }>('users');
  const host = { email: 'teacher.one@example.com' };
  let addedHost = false;
  let harness: Awaited<ReturnType<typeof createClassroomHarness>> | undefined;
  try {
    addedHost = (await users.updateOne(host, { $addToSet: { roles: 'HOST' } })).modifiedCount === 1;
    harness = await createClassroomHarness({ stack, batchName: 'Room console ' + randomUUID() });
    const { teacher, student } = harness;
    const consoleUrl = runtimeUrl(stack.frontendBaseUrl, stack.nodeAUrl, '/sfu-forms');
    const name = 'Practice room for the end-of-term revision class';
    await teacher.goto(consoleUrl);
    await teacher.getByLabel('Room name').fill(name);
    await teacher.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(teacher.getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 20_000 });
    const id = new URL(teacher.url()).pathname.split('/').at(-1)!;
    await expect(teacher.locator('.room-meta')).toContainText(id);
    await student.setViewportSize({ width: 320, height: 844 });
    await student.goto(consoleUrl);
    await expect(student.getByRole('heading', { name: 'Join room' })).toBeVisible();
    await expect(student.getByRole('heading', { name: 'Create room' })).toHaveCount(0);
    await student.getByLabel('Room ID', { exact: true }).fill(id);
    await student.getByLabel('Display name', { exact: true }).fill('Practice learner');
    await student.getByLabel('Join as viewer').check();
    await student.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(student.getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(teacher.locator('sfu-host-controls')).toBeVisible();
    await expect(student.getByText('Viewing only')).toBeVisible();
    await expect(student.locator('sfu-host-controls, sfu-recording-controls, sfu-device-selector')).toHaveCount(0);
    await expect(student.locator('sfu-participants-panel button')).toHaveCount(0);
    await expect(student.getByRole('textbox', { name: 'Room message' })).toBeVisible();
    await expect(student.locator('.quality-details')).toBeVisible();
    await expect(teacher.locator('sfu-host-controls .host')).toBeVisible();
    for (const [role, page] of [['teacher', teacher], ['student', student]] as const) {
      await settlePresentation(page);
      await expect(page.locator('.room-meta')).toContainText(id);
      await expect(page.locator('[role=alert]:visible, .recent-button')).toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath(role + '-live-room.png'), animations: 'disabled', fullPage: true });
    }
  } finally {
    try {
      await harness?.close();
      if (addedHost) await users.updateOne(host, { $pull: { roles: 'HOST' } });
    } finally {
      await connection.close();
      await stack.stop();
    }
  }
});
