import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { startAdminTestServer, startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

async function scrollToSection(page: Page, selector: string) {
  await page.locator(selector).evaluate(section => section.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.locator(selector)).toBeInViewport();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test('dashboard sections enter once and stay still for keyboard and reduced motion users', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const admin = await startAdminTestServer(stack.origin);
  const post = async (route: string, data: object, token?: string) => {
    const response = await request.post(stack.origin + '/api/v1/' + route, {
      data, headers: token ? { authorization: 'Bearer ' + token } : {},
    });
    expect(response.ok(), route).toBe(true);
    const json = await response.json();
    return json.data ?? json;
  };
  const tokens: Record<string, string> = {};
  try {
    for (const role of ['student', 'teacher', 'admin']) {
      const { email } = stack.users[role];
      tokens[role] = (await post('auth/login', { email, password: stack.password })).accessToken;
    }
    const offer = await post('bookings/teacher/offers', {
      title: 'Introduction to geometry', description: 'Practise finding angles in triangles.',
      durationMinutes: 30, amountMinor: 0, currency: 'EUR', active: true,
    }, tokens.teacher);
    const slot = await post('bookings/teacher/slots', {
      offerId: offer.id, startsAt: new Date(Math.ceil((Date.now() + 96 * 3600000) / 300000) * 300000).toISOString(),
    }, tokens.teacher);
    await post('bookings/slots/' + slot.id + '/reserve', {
      requestId: randomUUID(), expectedTotalMinor: 0, expectedOfferVersion: offer.version,
      billing: { name: 'Sam Carter', email: stack.users.student.email, address: '12 Test Street', countryCode: 'GB', vatNumber: '' },
    }, tokens.student);

    for (const [role, url, selector] of [
      ['student', web.origin + '/student/dashboard', '.assignment-panel'],
      ['teacher', web.origin + '/teacher/dashboard', '.teaching-details'],
      ['admin', admin.origin + '/dashboard', '.quick-access'],
    ]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 500 }, reducedMotion: 'no-preference' });
      try {
        await page.addInitScript(({ role, token }) => {
          sessionStorage.setItem(role === 'admin' ? 'native-sfu.admin.auth.accessToken' : 'native-sfu.auth.accessToken', token);
          // Record even short animations without relying on screenshot timing.
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (...args) {
            const animation = animate.apply(this, args);
            if (animation.id === 'workspace-section-in') {
              this.setAttribute('data-entrances', String(Number(this.getAttribute('data-entrances')) + 1));
            }
            return animation;
          };
        }, { role, token: tokens[role] });
        await page.goto(url);
        const feature = page.locator('.work-feature');
        await expect(feature).toBeVisible();
        // A plain component background can accidentally override the dark
        // surface while leaving the light foreground in place.
        await expect(feature).toHaveCSS('background-image', /linear-gradient/);
        const section = page.locator(selector);
        await expect(section).toBeVisible();
        await expect(section).not.toBeInViewport();
        await expect(page.locator('[data-entrances]')).toHaveCount(0);
        await scrollToSection(page, selector);
        await expect(section).toHaveAttribute('data-entrances', '1');
        await expect(section).toHaveCSS('translate', 'none');
        await page.screenshot({ path: info.outputPath(role + '-settled.png') });
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await expect(section).not.toBeInViewport();
        await scrollToSection(page, selector);
        await expect(section).toHaveAttribute('data-entrances', '1');

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(url);
        await scrollToSection(page, selector);
        await expect(page.locator('[data-entrances]')).toHaveCount(0);
        await expect(section).toHaveCSS('opacity', '1');

        const chart = page.getByRole('figure', {
          name: role === 'student' ? 'Next seven days' : role === 'teacher' ? 'Class capacity' : 'Accounts by role',
        });
        await expect(chart).toBeVisible();
        const rows = chart.getByRole('listitem');
        if (role === 'student') {
          await expect(rows).toHaveCount(7);
          // The one reservation above must produce one lesson, even across a week boundary.
          expect((await rows.locator('b').allTextContents()).map(Number).sort()).toEqual([0, 0, 0, 0, 0, 0, 1]);
        } else if (role === 'teacher') {
          await expect(rows).toHaveCount(1);
          await expect(rows).toContainText('Introduction to geometry');
          await expect(rows.locator('b')).toHaveText('1 / 1');
        } else {
          await expect(rows.locator('span')).toHaveText(['Students', 'Teachers', 'Administrators']);
        }
        await expect(chart.locator('.track i[style*="100%"]').first()).toBeVisible();
        if (role === 'admin') {
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await page.goto(url);
          const link = section.locator('a').first();
          await link.focus();
          await expect(link).toBeFocused();
          await scrollToSection(page, selector);
          await expect(section).not.toHaveAttribute('data-entrances', /./);
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await web.stop();
    await admin.stop();
    await stack.stop();
  }
});
