import { settlePresentation as settle } from './helpers/settle-presentation';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');
const { Types } = require('mongoose');

async function setTheme(page: Page, theme: string) {
  if ((await page.locator('html').getAttribute('data-theme')) === theme) return;
  const header = page.locator('sfu-header'),
    toggle = header.getByRole('button', {
      name: `Switch to ${theme} mode`,
      exact: true,
    });
  const workspace = header.getByRole('button', { name: 'Workspace controls', exact: true });
  if (!(await toggle.isVisible())) {
    if (await workspace.isVisible()) await workspace.click();
    else await header.getByRole('button', { name: 'Menu', exact: true }).click();
  }
  await toggle.click();
  if (await workspace.isVisible()) await page.keyboard.press('Escape');
  const close = header.getByRole('button', { name: 'Close', exact: true });
  if (await close.isVisible()) await close.click();
  await settle(page);
}

test('P0 discovery uses real offers, private-safe previews and accessible booking layouts', async ({
  browser,
  request,
}, info) => {
  test.setTimeout(360000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(
    stack.origin,
    path.resolve(process.env.DISCOVERY_UI_BUILD ?? 'apps/frontend/dist/frontend/browser'),
  );
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript(() => {
    localStorage.setItem('native-sfu-theme', 'light');
    localStorage.setItem('native-sfu.currency.guest', 'EUR');
  });
  const page = await context.newPage(),
    errors: string[] = [];
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (error) => errors.push(error.message));
  const folder = path.resolve(
    process.env.DISCOVERY_UI_OUTPUT ?? 'reports/product-usability/discovery',
    info.project.name,
  );
  await mkdir(folder, { recursive: true });
  const api = stack.origin + '/api/v1/';
  const login = async (actor: string) => {
    const response = await request.post(api + 'auth/login', {
      data: { email: stack.users[actor].email, password: stack.password },
    });
    expect(response.ok()).toBe(true);
    const body = await response.json();
    return (body.data ?? body).accessToken;
  };
  const read = async (url: string, status = 200) => {
    const response = await request.get(api + url);
    expect(response.status()).toBe(status);
    const body = await response.json();
    return body.data ?? body;
  };
  const review = async (name: string) => {
    for (const [width, theme] of [
      [1440, 'light'],
      [1440, 'dark'],
      [768, 'light'],
      [390, 'light'],
      [390, 'dark'],
      [320, 'light'],
    ] as const) {
      await page.setViewportSize({ width, height: 1000 });
      await setTheme(page, theme);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await settle(page);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + ' ' + width,
      ).toBe(true);
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        audit.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map((node) => ({
            target: node.target,
            details: node.failureSummary,
          })),
        })),
        name + ' ' + width + ' ' + theme,
      ).toEqual([]);
      await page.screenshot({
        path: path.join(folder, `${name}-${theme}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }
  };
  try {
    const teacherToken = await login('teacher');
    const teacherId = stack.users.teacher.id,
      secondId = stack.users.secondTeacher.id;
    const portrait =
      '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="280"><rect width="240" height="280" fill="#dcebe2"/><circle cx="120" cy="91" r="43" fill="#458b73"/><path d="M36 280v-60a84 84 0 0 1 168 0v60" fill="#173d34"/></svg>';
    await stack.connection.db
      .collection('users')
      .updateOne(
        { _id: new Types.ObjectId(teacherId) },
        {
          $set: {
            bio: 'I help learners build confidence in algebra by connecting diagrams, worked examples and independent practice.',
            skills: ['Algebra', 'Geometry'],
            languages: ['English'],
            availability: 'Weekday afternoons',
            location: 'London, United Kingdom',
            avatarUrl: 'data:image/svg+xml,' + encodeURIComponent(portrait),
          },
        },
      );
    await stack.connection.db
      .collection('users')
      .updateOne(
        { _id: new Types.ObjectId(secondId) },
        {
          $set: {
            displayName: 'Mina Patel',
            headline: 'Explore language practice',
            bio: '',
            languages: [],
            skills: ['Conversation'],
          },
        },
      );
    const createOffer = async (
      title: string,
      currency: string,
      amountMinor: number,
      offset: number,
    ) => {
      const pricing = await request.patch(api + 'account/pricing-currency', {
        headers: { authorization: 'Bearer ' + teacherToken }, data: { currency },
      });
      expect(pricing.ok()).toBe(true);
      const response = await request.post(api + 'bookings/teacher/offers', {
        headers: { authorization: 'Bearer ' + teacherToken },
        data: {
          title,
          description:
            'Synthetic acceptance lesson with a worked example and guided practice.',
          durationMinutes: 30,
          currency,
          amountMinor,
          active: true,
        },
      });
      expect(response.ok()).toBe(true);
      const body = await response.json(),
        offer = body.data ?? body;
      const startsAt = new Date(
        Math.ceil((Date.now() + offset * 3600000) / 300000) * 300000,
      ).toISOString();
      const slotResponse = await request.post(api + 'bookings/teacher/slots', {
        headers: { authorization: 'Bearer ' + teacherToken },
        data: { offerId: offer.id, startsAt },
      });
      expect(slotResponse.ok()).toBe(true);
      const slotBody = await slotResponse.json();
      return { offer, slot: slotBody.data ?? slotBody, startsAt };
    };
    const eur = await createOffer('Algebra together', 'EUR', 5000, 96),
      usd = await createOffer('Problem-solving practice', 'USD', 8000, 98);
    const endpoint =
      'bookings/previews?teacherIds=' +
      teacherId +
      ',' +
      secondId +
      ',' +
      stack.users.student.id;
    const previews = await read(endpoint);
    expect(previews.map((row: any) => row.teacherId).sort()).toEqual(
      [teacherId, secondId].sort(),
    );
    expect(
      previews.find((row: any) => row.teacherId === teacherId).nextLesson,
    ).toEqual(
      expect.objectContaining({
        offerId: eur.offer.id,
        price: eur.offer.price,
        startsAt: eur.startsAt,
      }),
    );
    expect(
      previews.find((row: any) => row.teacherId === secondId).nextLesson,
    ).toBeUndefined();
    await read('bookings/previews?teacherIds=invalid', 400);
    await read(
      'bookings/previews?teacherIds=' +
        Array.from({ length: 13 }, () => new Types.ObjectId().toString()).join(
          ',',
        ),
      400,
    );
    await stack.connection.db
      .collection('users')
      .updateOne(
        { _id: new Types.ObjectId(secondId) },
        { $set: { tutorReviewStatus: 'pending' } },
      );
    expect((await read(endpoint)).map((row: any) => row.teacherId)).toEqual([
      teacherId,
    ]);
    await stack.connection.db
      .collection('users')
      .updateOne(
        { _id: new Types.ObjectId(secondId) },
        { $set: { tutorReviewStatus: 'approved' } },
      );
    stack.app
      .get(require('@nestjs/config').ConfigService)
      .set('BOOKINGS_ENABLED', false);
    expect(await read(endpoint)).toEqual([]);
    await page.goto(web.origin + '/teachers/' + teacherId);
    await expect(
      page.getByRole('complementary', { name: 'Lesson options' }),
    ).toContainText('Online reservations are currently unavailable');
    await expect(
      page.getByRole('link', { name: 'Book a lesson', exact: true }),
    ).toHaveCount(0);
    stack.app
      .get(require('@nestjs/config').ConfigService)
      .set('BOOKINGS_ENABLED', true);

    await page.goto(web.origin + '/');
    const homeCard = page.locator(`article[data-teacher-id="${teacherId}"]`);
    await expect(homeCard).toContainText('€60.00 EUR');
    // Check the standard homepage sections explicitly. Campaign and CMS sections are optional.
    for (const id of ['landing', 'lesson', 'continuity', 'teachers', 'resources', 'teacher', 'faq', 'closing']) {
      const section = page.locator('main > section[aria-labelledby="' + id + '-title"]');
      await expect(section).toHaveCount(1);
      await expect(section.locator('#' + id + '-title')).toHaveText(/\S/);
    }
    await review('home');
    await page.goto(web.origin + '/teachers');
    const card = page.locator(`article[data-teacher-id="${teacherId}"]`);
    await expect(card).toContainText('€60.00 EUR');
    await expect(card).toContainText('30 min');
    await review('directory');
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    const panel = page.getByRole('dialog', { name: 'Filters', exact: true });
    const morning = panel.getByRole('radio', { name: 'Morning', exact: true });
    await filters.click();
    await expect(filters).toHaveAttribute('aria-expanded', 'true');
    await morning.focus();
    await page.keyboard.press('Escape');
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    await expect(filters).toBeFocused();
    await filters.click();
    await morning.press('Space');
    await expect(morning).toBeChecked();
    await panel.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(page).toHaveURL(/availability=morning/);
    await page.getByRole('button', { name: 'Clear all', exact: true }).click();
    await expect(card).toBeVisible();
    await card
      .getByRole('link', { name: 'View profile for Avery Morgan', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Avery Morgan', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('complementary', { name: 'Lesson options' }),
    ).toContainText('€60.00 EUR');
    await expect(page.locator('.public-video-stage')).toHaveCount(0);
    await review('profile');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect
      .poll(() =>
        page
          .locator('.teacher-intro-card')
          .evaluate((el) => getComputedStyle(el).position),
      )
      .toBe('sticky');
    await page
      .getByRole('link', { name: 'Book a lesson', exact: false })
      .click();
    await expect(page).toHaveURL(
      new RegExp('/teachers/' + teacherId + '/book\\?offer=' + eur.offer.id),
    );
    await expect(
      page.getByRole('complementary', { name: 'Booking summary' }),
    ).toContainText('€60.00 EUR');
    await review('booking-guest');
    await expect(
      page.getByRole('link', { name: 'Sign in to book', exact: true }),
    ).toBeVisible();
    await page.goto(web.origin + '/teachers/' + secondId);
    await expect(
      page.getByRole('heading', { name: 'Mina Patel', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('complementary', { name: 'Lesson options' }),
    ).toContainText('There are no individual times published');
    await expect(
      page.getByRole('heading', { name: 'A little about me', exact: true }),
    ).toHaveCount(0);
    await expect(page.locator('.public-video-stage')).toHaveCount(0);
    await page.screenshot({
      path: path.join(folder, 'profile-no-availability.png'),
      fullPage: true,
    });

    const token = await login('student');
    await page.evaluate(
      (access) => sessionStorage.setItem('native-sfu.auth.accessToken', access),
      token,
    );
    await page.goto(
      web.origin + '/teachers/' + teacherId + '/book?offer=' + usd.offer.id,
    );
    await expect(page.locator('.offer-card input:checked')).toHaveCount(1);
    await expect(page.locator('.offer-card.selected')).toContainText(
      'Problem-solving practice',
    );
    await page.goto(
      web.origin + '/teachers/' + teacherId + '/book?offer=' + eur.offer.id,
    );
    await page.locator('.slot-grid button').first().click();
    await page
      .getByRole('textbox', { name: 'Billing name', exact: true })
      .fill('P0 acceptance learner');
    await page
      .getByRole('textbox', { name: 'Billing address', exact: true })
      .fill('12 Synthetic Acceptance Road');
    await page
      .getByRole('combobox', { name: 'Billing country', exact: true })
      .selectOption('GB');
    await review('booking-student');
    const reserved = page.waitForResponse(
      (response) =>
        response.url().endsWith('/reserve') &&
        response.request().method() === 'POST',
    );
    await page
      .getByRole('button', { name: 'Reserve and review', exact: false })
      .click();
    const response = await reserved;
    expect(response.ok()).toBe(true);
    const result = await response.json(),
      order = result.data ?? result;
    expect(order.price).toEqual(eur.offer.price);
    expect(order.startsAt).toBe(eur.startsAt);
    await expect(
      page.getByRole('heading', {
        name: 'Reserved — awaiting payment',
        exact: true,
      }),
    ).toBeVisible();
    await review('reservation-review');
    const afterHold = await read(endpoint);
    expect(
      afterHold.find((row: any) => row.teacherId === teacherId).nextLesson
        .offerId,
    ).toBe(usd.offer.id);
    await page.route(
      '**/api/v1/bookings/teachers/' + teacherId + '/catalogue',
      (route) =>
        route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Synthetic availability outage' }),
        }),
    );
    await page.goto(web.origin + '/teachers/' + teacherId);
    await expect(
      page.getByRole('heading', { name: 'Avery Morgan', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Retry availability', exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(folder, 'profile-availability-error.png'),
      fullPage: true,
    });
    await page.unroute(
      '**/api/v1/bookings/teachers/' + teacherId + '/catalogue',
    );
    await page
      .getByRole('button', { name: 'Retry availability', exact: true })
      .click();
    await expect(
      page.getByRole('complementary', { name: 'Lesson options' }),
    ).toContainText('Problem-solving practice');
    await page.route('**/api/v1/teachers?*', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Synthetic directory outage' }),
      }),
    );
    await page.goto(web.origin + '/teachers');
    await expect(
      page.getByRole('heading', {
        name: 'We couldn’t load the directory.',
        exact: true,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(folder, 'directory-error.png'),
      fullPage: true,
    });
    await page.unroute('**/api/v1/teachers?*');
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(
      page.locator(`article[data-teacher-id="${teacherId}"]`),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await web.stop();
    await stack.stop();
  }
});
