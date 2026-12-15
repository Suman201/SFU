import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { startBuiltUiTestServer, startAdminTestServer } from './helpers/admin-test-server';
import { settlePresentation } from './helpers/settle-presentation';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('signed-in workspaces keep populated records usable at compact and desktop widths', async ({ browser, request }, info) => {
  test.setTimeout(600_000);
  const stack = await startBookingStack({ paymentsEnabled: true });
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const admin = await startAdminTestServer(stack.origin);
  const errors: string[] = [];
  const tokens: Record<string, string> = {};
  const api = async (role: string, url: string, data: unknown, method = 'POST') => {
    const response = await request.fetch(stack.origin + '/api/v1/' + url, {
      method, data, headers: tokens[role] ? { authorization: 'Bearer ' + tokens[role] } : {},
    });
    expect(response.ok(), url + ' ' + response.status()).toBeTruthy();
    const result = await response.json();
    return result.data ?? result;
  };
  try {
    for (const role of ['teacher','student','admin']) {
      tokens[role] = (await api('', 'auth/login', { email: stack.users[role].email, password: stack.password })).accessToken;
    }
    const offer = await api('teacher', 'bookings/teacher/offers', {
      title: 'Algebra practice', description: 'Work through linear equations together.', durationMinutes: 30, amountMinor: 0, active: true,
    });
    const slot = await api('teacher', 'bookings/teacher/slots', {
      offerId: offer.id, startsAt: new Date(Math.ceil((Date.now() + 96 * 3600000) / 300000) * 300000).toISOString(),
    });
    const order = await api('student', 'bookings/slots/' + slot.id + '/reserve', {
      requestId: randomUUID(), expectedTotalMinor: 0, expectedOfferVersion: offer.version,
      billing: { name: 'Sam Carter', email: stack.users.student.email, address: '12 Test Street', countryCode: 'GB', vatNumber: '' },
    });
    const classes = stack.connection.db.collection('class_sessions');
    const session = await classes.findOne({ _id: order.sessionId });
    const previousId = randomUUID();
    const past = new Date(Date.now() - 48 * 3600000);
    await classes.insertOne({ ...session, _id: previousId, sessionNumber: 99, title: 'Adding fractions',
      scheduledAt: past, startedAt: past, completedAt: new Date(+past + 1800000), status: 'completed' });
    const assignment = await api('teacher', 'assignments', {
      batchId: order.batchId, sessionId: previousId, title: 'Explain your fraction method',
      instructions: 'Show how you would add one half and one quarter. Explain each step.', allowedSubmissionTypes: ['text'],
    });
    const batchId = randomUUID();
    const start = new Date(Date.now() + 300 * 3600000);
    const teacherId = stack.users.teacher.id;
    await stack.bookings.batches.create({ _id: batchId, name: 'Geometry workshop', teacherId, year: start.getUTCFullYear(),
      startDate: start, endDate: new Date(+start + 3600000), maxCapacity: 10, feeAmount: 25, feeMinor: 2500, feeCurrency: 'USD', status: 'ACTIVE' });
    await stack.bookings.classes.create({ _id: randomUUID(), batchId, teacherId, title: 'Working with angles', sessionNumber: 1,
      scheduledAt: start, durationMinutes: 30, status: 'scheduled', roomId: 'room-' + batchId,
      chatChannelId: 'chat-' + batchId, whiteboardChannelId: 'board-' + batchId });
    const { paymentId } = await stack.withDirectCheckout(() => api('student', 'payments/checkout', { batchId }));
    await api('student', 'payments/test-gateway/' + paymentId + '/complete', { outcome: 'succeed' });
    await api('teacher', 'account/pricing-currency', { currency: 'EUR' }, 'PATCH');
    const audit = await stack.connection.db.collection('audit_logs').findOne({ action: 'account.pricing_currency_changed' });
    const targets = {
      student: {
        payments: '/student/payments', receipt: '/payments/' + paymentId, assignment: '/student/assignments/' + assignment.assignmentId,
        history: '/student/classes/completed', review: '/student/classes/completed/' + previousId, profile: '/student/profile',
        rooms: '/sfu-forms', explore: '/student/explore', order: '/bookings/' + order.id, resources: '/class-library', calendar: '/calendar',
      },
      teacher: {
        profile: '/teacher/profile', support: '/teacher/support', promotions: '/teacher/promotions', bookings: '/teacher/bookings',
        group: '/teacher/dashboard/batches/' + order.batchId, settings: '/teacher/batches/' + order.batchId + '/live-settings',
        defaults: '/teacher/live-settings', insights: '/teacher/analytics', earnings: '/teacher/earnings',
      },
      admin: {
        overview: '/finance/overview', transaction: '/finance/payments/' + paymentId,
        refunds: '/finance/refunds', earnings: '/finance/teachers', promotions: '/promotion-commerce',
        session: '/class-sessions/' + order.sessionId, completed: '/class-sessions/' + previousId,
        audit: '/audit-logs/' + audit._id,
      },
    };
    for (const [role, routes] of Object.entries(targets)) {
      const context = await browser.newContext({ reducedMotion: 'reduce', timezoneId: 'Asia/Kolkata' });
      try {
        await context.addInitScript(({ token, staff }) => {
          sessionStorage.setItem(staff ? 'native-sfu.admin.auth.accessToken' : 'native-sfu.auth.accessToken', token);
          localStorage.setItem('native-sfu-theme', 'light');
        }, { token: tokens[role], staff: role === 'admin' });
        const page = await context.newPage();
        page.on('pageerror', err => errors.push(role + ' ' + err.message));
        for (const [name, route] of Object.entries(routes)) {
          const key = role + '-' + name;
          await test.step(key, async () => {
            await page.setViewportSize({ width: 1440, height: 920 });
            await page.goto((role === 'admin' ? admin.origin : web.origin) + route);
            await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
            await expect.soft(page.locator('h1').first(), key).toBeVisible({ timeout: 2500 });
            expect.soft(new URL(page.url()).pathname, key).toBe(route);
            await expect.soft(page.locator('[role="alert"]:visible'), key).toHaveCount(0);
            if (key === 'admin-session') {
              await expect(page.getByText('The session report will be available after class.')).toBeVisible();
              await expect(page.locator('.attendance-card')).toHaveCount(0);
              await expect(page.getByRole('button', { name: 'Download attendance' })).toHaveCount(0);
            }
            if (key === 'student-assignment') {
              const answer = page.getByRole('textbox', { name: 'Your answer', exact: true });
              await answer.fill('We can compare the fractions using a common denominator.');
              await expect(answer).toHaveAccessibleDescription(/^[1-9]\d* characters$/);
              await answer.clear();
            }
            if (key === 'student-rooms') {
              await expect(page.getByRole('heading', { name: 'Create room' })).toHaveCount(0);
              await expect(page.getByRole('heading', { name: 'Join room' })).toBeVisible();
              await expect(page.getByLabel('Password')).toHaveCount(0);
            }
            if (key === 'student-order') {
              await expect(page.getByRole('button', { name: 'Cancel booking', exact: true })).toBeVisible();
              await expect(page.getByText('Download paid invoice')).toHaveCount(0);
            }
            if (key === 'student-resources') {
              await expect(page.locator('.library-results')).not.toContainText(order.id);
            }
            if (key === 'admin-completed') await expect(page.locator('.report-toolbar')).toBeVisible();
            if (key === 'admin-audit') await expect(page.locator('h1')).toHaveText('Account pricing currency changed');
            if (key === 'student-explore') {
              const query = page.getByRole('searchbox', { name: 'Find a class' });
              await query.fill('Geometry');
              await expect(page.locator('.batch-card')).toHaveCount(1);
              await query.fill('No such class');
              await expect(page.getByText('No matching classes')).toBeVisible();
              await page.getByRole('button', { name: 'Clear search' }).click();
              await expect(query).toBeFocused();
            }
            if (key === 'admin-overview') {
              await page.getByText('View daily amounts').click();
              await expect(page.locator('.daily-values dd').first()).toBeVisible();
              await page.getByText('View daily amounts').click();
            }
            const summary = await page.locator('h1,[role=alert]:visible').allInnerTexts();
            console.log(key, summary.join(' ').slice(0, 120));
            for (const width of [1440, 390, 320, 820]) {
              await page.setViewportSize({ width, height: width <= 390 ? 844 : 920 });
              await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), width === 390 || width === 820 ? 'dark' : 'light');
              await settlePresentation(page);
              expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), key + ' ' + width).toBeLessThanOrEqual(width + 1);
              if (key === 'admin-session') {
                const scheduled = page.locator('.detail-grid strong').first();
                expect(await scheduled.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
              }
              await page.screenshot({ path: info.outputPath(key + '-' + width + '.png'), animations: 'disabled' });
            }
          });
        }
      } finally { await context.close(); }
    }
    expect(errors).toEqual([]);
  } finally {
    await admin.stop();
    await web.stop();
    await stack.stop();
  }
});
