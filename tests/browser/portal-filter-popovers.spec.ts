import { expect, test } from '@playwright/test';
import path from 'node:path';
import { startAdminTestServer, startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('filters open beside their button without moving the list and support nested pickers', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const stack = await startBookingStack();
  const admin = await startAdminTestServer(stack.origin);
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const routes = {
    admin: ['/users', '/batches', '/enrollments', '/attendance', '/class-sessions', '/class-library', '/recordings',
      '/bookings', '/support', '/cms/contact', '/audit-logs', '/cms/pages', '/courses', '/errors', '/finance',
      '/finance/overview', '/finance/payments', '/finance/ledger', '/invoices', '/teaching-catalog',
      '/teacher-promotions', '/tutor-applications', '/error-encyclopedia'],
    student: ['/class-library', '/account/billing', '/bookings', '/student/classes/completed', '/student/payments', '/desktop/recordings'],
    teacher: ['/class-library', '/account/billing', '/teacher/bookings', '/teacher/dashboard', '/teacher/analytics',
      '/teacher/earnings', '/teacher/support', '/desktop/recordings'],
  };
  try {
    const pastSession = crypto.randomUUID();
    const tokens: Record<string, string> = {};
    const post = async (role: string, endpoint: string, data: unknown) => {
      const response = await request.post(stack.origin + '/api/v1/' + endpoint, {
        headers: { authorization: 'Bearer ' + tokens[role] }, data,
      });
      expect(response.ok(), endpoint).toBe(true);
      const body = await response.json();
      return body.data ?? body;
    };
    for (const [role, pages] of Object.entries(routes)) {
      const login = await request.post(stack.origin + '/api/v1/auth/login', {
        data: { email: stack.users[role].email, password: stack.password },
      });
      expect(login.ok()).toBeTruthy();
      const body = await login.json();
      tokens[role] = (body.data ?? body).accessToken;
      if (role === 'teacher') {
        const group = await post(role, 'teacher/batches', {
          name: 'Filtering workshop', courseName: 'Algebra', year: new Date().getUTCFullYear() + 1,
          maxCapacity: 8, feeMinor: 0, feeCurrency: 'EUR', scheduleTimezone: 'UTC',
          schedule: [{ dayOfWeek: 'THURSDAY', startTime: '14:00' }],
        });
        await post('student', 'student-enrollments/me/batches/' + group.id, {});
        const past = new Date(Date.now() - 48 * 3_600_000);
        await stack.connection.db.collection('class_sessions').insertOne({
          _id: pastSession, batchId: group.id, teacherId: stack.users.teacher.id, title: 'Review workshop',
          sessionNumber: 99, scheduledAt: past, startedAt: past, completedAt: new Date(past.getTime() + 1800000),
          status: 'completed', roomId: 'review-' + pastSession, durationMinutes: 30,
          createdAt: past, updatedAt: past,
        });
        pages.splice(pages.length - 1, 0, '/teacher/dashboard/batches/' + group.id);
      }
      const page = await browser.newPage({ reducedMotion: 'reduce' });
      await page.addInitScript(({ token, role }) => {
        sessionStorage.setItem(role === 'admin' ? 'native-sfu.admin.auth.accessToken' : 'native-sfu.auth.accessToken', token);
      }, { token: (body.data ?? body).accessToken, role });
      try {
        for (const route of pages) {
          console.log('Filter coverage', role, route.split('/batches/')[0]);
          await page.goto((role === 'admin' ? admin : web).origin + route);
          const trigger = page.locator('sfu-filter-popover .filter-trigger');
          const panel = page.locator('sfu-filter-popover .filter-panel');
          await expect(trigger, role + route).toBeVisible();
          for (const width of [1366, 375, 320]) {
            await page.setViewportSize({ width, height: 820 });
            await page.evaluate(() => document.fonts.ready);
            await trigger.click({ trial: true });
            await trigger.focus();
            // Keyboard focus can scroll a short viewport. Compare positions in
            // the form to distinguish scrolling from an expanding filter row.
            const layout = () => trigger.evaluate(el => {
              const form = el.closest('form') ?? el.parentElement!.parentElement!;
              return [el.getBoundingClientRect().top - form.getBoundingClientRect().top, form.offsetHeight];
            });
            const before = await layout();
            await trigger.press('Enter');
            await expect(panel).toBeVisible();
            await expect(panel.getByRole('button', { name: 'Close filters' })).toBeVisible();
            await expect(trigger).toHaveAttribute('aria-expanded', 'true');
            const rect = await panel.boundingBox();
            expect(rect!.x).toBeGreaterThanOrEqual(0);
            expect(rect!.x + rect!.width, role + route + width).toBeLessThanOrEqual(width);
            expect(rect!.y + rect!.height).toBeLessThanOrEqual(820);
            expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), role + route + width).toBe(true);
            expect(await layout(), role + route + width).toEqual(before);
            const name = role + '-' + route.slice(1).replace(/\/batches\/.+/, '-students').replaceAll('/', '-') + '-' + width;
            await page.screenshot({ path: info.outputPath(name + '.png') });
            if (role === 'admin' && route === '/bookings') {
              await page.screenshot({ path: info.outputPath('filters-' + width + '.png') });
              const calendar = panel.locator('.sfu-date-input__trigger').first();
              const field = panel.locator('.sfu-date-input input').first();
              const calendarBox = (await calendar.boundingBox())!;
              const fieldBox = (await field.boundingBox())!;
              expect(calendarBox.x + calendarBox.width).toBeLessThanOrEqual(fieldBox.x + fieldBox.width);
              const lastDate = (await panel.locator('.sfu-date-input input').last().boundingBox())!;
              const actions = (await panel.locator('footer').boundingBox())!;
              expect(lastDate.y + lastDate.height).toBeLessThanOrEqual(actions.y);
              await calendar.click();
              await expect(page.locator('.sfu-date-dialog')).toBeVisible();
              await page.keyboard.press('Escape');
              await expect(page.locator('.sfu-date-dialog')).toBeHidden();
              await expect(panel).toBeVisible();
            }
            await page.keyboard.press('Escape');
            await expect(panel).toBeHidden();
            await expect(trigger).toBeFocused();
          }
          if (route === '/student/classes/completed') {
            await trigger.click();
            await panel.getByLabel('Attendance').selectOption('Present');
            await panel.getByLabel('Resources').selectOption('Notes');
            await panel.getByRole('button', { name: 'Done' }).click();
            const chips = page.locator('sfu-filter-popover .active-chip');
            await expect(chips).toHaveCount(2);
            await chips.first().click();
            await expect(chips).toHaveCount(1);
            await trigger.click();
            await panel.getByRole('button', { name: 'Reset filters' }).click();
            await expect(chips).toHaveCount(0);
          }
          if (route.startsWith('/teacher/dashboard/batches/')) {
            const row = page.getByRole('row').filter({ hasText: 'Review workshop' }).first();
            await row.getByRole('button', { name: 'Open session actions' }).click();
            await row.getByRole('menuitem', { name: 'Post-class workspace' }).click();
            await page.getByRole('button', { name: 'Open timeline', exact: true }).click();
            const events = page.getByRole('button', { name: 'Filter events' });
            await events.click();
            await page.getByLabel('Event category').selectOption('attendance');
            await page.screenshot({ path: info.outputPath('teacher-timeline-320.png') });
            await page.keyboard.press('Escape');
            await expect(events).toBeFocused();
            await page.getByRole('button', { name: /Remove Category filter/ }).click();
          }
          if (role === 'admin' && route === '/users') {
            await trigger.click();
            await panel.getByLabel('Sort').selectOption('name_asc');
            await panel.getByRole('button', { name: 'Apply filters' }).click();
            await expect(panel).toBeHidden();
            await expect(trigger).toBeFocused();
          }
        }
      } finally {
        await page.close();
      }
    }
    const session = await browser.newPage({ viewport: { width: 375, height: 820 } });
    try {
      await session.addInitScript(token => sessionStorage.setItem('native-sfu.admin.auth.accessToken', token), tokens.admin);
      await session.goto(admin.origin + '/class-sessions/' + pastSession);
      const events = session.getByRole('button', { name: 'Filter events' });
      await events.click();
      await session.getByLabel('Event category').selectOption('attendance');
      await session.screenshot({ path: info.outputPath('admin-timeline-375.png') });
      await session.keyboard.press('Escape');
      await expect(events).toBeFocused();
      await session.getByRole('button', { name: /Remove Category filter/ }).click();
    } finally {
      await session.close();
    }
  } finally {
    await web.stop();
    await admin.stop();
    await stack.stop();
  }
});
