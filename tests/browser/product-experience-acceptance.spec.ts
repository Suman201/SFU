import { settlePresentation as settle } from './helpers/settle-presentation';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type BrowserContext } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { auditControls } from './helpers/control-audit';
import {
  startBuiltUiTestServer,
  startAdminTestServer,
} from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');
const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function theme(page: Page, value: string) {
  if ((await page.locator('html').getAttribute('data-theme')) === value) return;
  const toggle = page.getByRole('button', {
    name: `Switch to ${value} mode`,
    exact: true,
  });
  if (
    !(await page.locator('sfu-header').count()) &&
    !(await toggle.isVisible())
  ) {
    // Dedicated classroom states inherit saved account appearance. Set up that
    // real preference rather than adding a website menu to the classroom.
    const token = await page.evaluate(() =>
      sessionStorage.getItem('native-sfu.auth.accessToken'),
    );
    if (token) {
      const saved = await page.request.patch(
        new URL('/api/v1/account/preferences', page.url()).href,
        {
          headers: { authorization: 'Bearer ' + token },
          data: { theme: value },
        },
      );
      expect(saved.ok()).toBe(true);
    } else {
      // Anonymous recovery and permission pages inherit a saved preference.
      await page.evaluate(
        (mode) => localStorage.setItem('native-sfu-theme', mode),
        value,
      );
    }
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', value);
    await settle(page);
    return;
  }
  if (!(await toggle.isVisible())) {
    const workspaceControls = page.getByRole('button', { name: 'Workspace controls', exact: true });
    if (await workspaceControls.isVisible()) await workspaceControls.click();
    else await page.locator('sfu-header').getByRole('button', { name: 'Menu', exact: true }).click();
  }
  await toggle.click();
  const tools = page.locator('#workspace-tools-panel');
  if (await tools.count() && await tools.evaluate(el => el.matches(':popover-open'))) await page.keyboard.press('Escape');
  const close = page
    .locator('sfu-header')
    .getByRole('button', { name: 'Close', exact: true });
  if (await close.isVisible()) await close.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', value);
  await settle(page);
}
async function review(
  page: Page,
  folder: string,
  name: string,
  layouts: ReadonlyArray<readonly [number, string]> = [
    [1440, 'light'],
    [390, 'dark'],
  ],
) {
  for (const [width, mode] of layouts) {
    await page.setViewportSize({ width, height: 1000 });
    await theme(page, mode);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await settle(page);
    if (process.env.CONTROL_AUDIT === '1') {
      // Collapsed details can retain layout boxes while their fields cannot
      // receive focus. Inspect their actual expanded form/filter state.
      await page.evaluate(() => {
        for (const details of document.querySelectorAll('details'))
          if (details.querySelector('input,select,textarea')) details.open = true;
      });
      await settle(page);
      const controls = await auditControls(page);
      const controlFolder = process.env.CONTROL_AUDIT_DIR ?? folder;
      await mkdir(controlFolder, { recursive: true });
      await writeFile(path.join(controlFolder, `${name}-${mode}-${width}-controls.json`), JSON.stringify(controls, null, 2));
      if (process.env.CONTROL_AUDIT_STRICT === '1') {
        expect.soft(controls.controls.filter(control => control.focusChanges === false || control.focused === false), `${name} field focus`).toEqual([]);
        expect.soft(controls.controls.filter(control => control.dateAdapter === false), `${name} date adapter`).toEqual([]);
        if (width <= 600) {
          expect.soft(controls.controls.filter(control => !['radio', 'checkbox', 'range', 'color', 'file'].includes(control.type) && control.fontSize < 16), `${name} phone field text`).toEqual([]);
        }
        expect.soft(controls.cards.filter(card => card.horizontalClip || card.verticalClip), `${name} card clipping`).toEqual([]);
      }
    }
    expect
      .soft(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${name} ${width} overflow`,
      )
      .toBe(true);
    const audit = await new AxeBuilder({ page }).withTags(tags).analyze();
    await writeFile(
      path.join(folder, `${name}-${mode}-${width}-audit.json`),
      JSON.stringify(
        audit.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map((n) => ({
            target: n.target,
            detail: n.failureSummary,
          })),
        })),
        null,
        2,
      ),
    );
    expect
      .soft(
        audit.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map((n) => ({
            target: n.target,
            detail: n.failureSummary,
          })),
        })),
        `${name} ${width} ${mode}`,
      )
      .toEqual([]);
    await page.screenshot({
      path: path.join(folder, `${name}-${mode}-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
}

test('users can recover forms, manage mobile purchases and ask a private lesson follow-up', async ({
  browser,
  request,
}, info) => {
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(
    stack.origin,
    path.resolve('apps/frontend/dist/frontend/browser'),
  );
  const contexts: BrowserContext[] = [],
    errors: string[] = [];
  const folder = path.resolve('reports/experience/journeys', info.project.name);
  await mkdir(folder, { recursive: true });
  const api = async (token: string, endpoint: string, data?: unknown) => {
    const response = await request.fetch(stack.origin + '/api/v1/' + endpoint, {
      method: data === undefined ? 'GET' : 'POST',
      headers: token ? { authorization: 'Bearer ' + token } : {},
      data,
    });
    expect(response.ok(), endpoint + ': ' + (await response.text())).toBe(true);
    const body = await response.json();
    return body.data ?? body;
  };
  const login = async (role: string) =>
    (
      await api('', 'auth/login', {
        email: stack.users[role].email,
        password: stack.password,
      })
    ).accessToken;
  const open = async (token = '') => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 1000 },
    });
    contexts.push(context);
    await context.addInitScript((token) => {
      if (!localStorage.getItem('native-sfu-theme'))
        localStorage.setItem('native-sfu-theme', 'light');
      if (token) sessionStorage.setItem('native-sfu.auth.accessToken', token);
    }, token);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    return page;
  };
  try {
    const guest = await open();
    await guest.goto(web.origin + '/register');
    await guest
      .getByRole('button', { name: 'Create account', exact: true })
      .click();
    await expect(
      guest.getByText('Enter your name, using no more than 120 characters.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      guest.getByText('Enter a valid email address.', { exact: true }),
    ).toBeVisible();
    await guest
      .getByLabel('Password', { exact: true })
      .fill('SyntheticPass@123');
    await guest
      .getByRole('button', { name: 'Show password', exact: true })
      .click();
    await expect(guest.getByLabel('Password', { exact: true })).toHaveAttribute(
      'type',
      'text',
    );
    await guest
      .getByRole('button', { name: 'Hide password', exact: true })
      .click();
    await review(guest, folder, 'registration-feedback');
    await guest.goto(web.origin + '/student/login');
    await guest.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(
      guest.getByText('Enter a valid email address.', { exact: true }),
    ).toBeVisible();
    const teacherToken = await login('teacher'),
      studentToken = await login('student');
    const offer = await api(teacherToken, 'bookings/teacher/offers', {
      title: 'Algebra practice lesson',
      description: 'Synthetic experience acceptance.',
      durationMinutes: 30,
      amountMinor: 0,
      currency: 'EUR',
      active: true,
    });
    const slot = await api(teacherToken, 'bookings/teacher/slots', {
      offerId: offer.id,
      startsAt: new Date(
        Math.ceil((Date.now() + 96 * 3600000) / 300000) * 300000,
      ).toISOString(),
    });
    const order = await api(
      studentToken,
      'bookings/slots/' + slot.id + '/reserve',
      {
        requestId: crypto.randomUUID(),
        expectedTotalMinor: 0,
        expectedOfferVersion: offer.version,
        billing: {
          name: 'Synthetic experience learner',
          email: stack.users.student.email,
          address: '12 Test Street',
          countryCode: 'GB',
          vatNumber: '',
        },
      },
    );
    // Synthetic completed session in the isolated acceptance database.
    const prior = await stack.connection.db
      .collection('class_sessions')
      .findOne({ _id: order.sessionId });
    const pastId = crypto.randomUUID(),
      past = new Date(Date.now() - 48 * 3600000);
    await stack.connection.db.collection('class_sessions').insertOne({
      ...prior,
      _id: pastId,
      sessionNumber: 99,
      title: 'Review fractions together',
      scheduledAt: past,
      startedAt: past,
      completedAt: new Date(past.getTime() + 1800000),
      status: 'completed',
    });
    const assignment = await api(teacherToken, 'assignments', {
      batchId: order.batchId,
      sessionId: pastId,
      title: 'Explain your fraction method',
      instructions: 'Write the steps you used to add one half and one quarter.',
      allowedSubmissionTypes: ['text'],
    });
    const student = await open(studentToken);
    await student.goto(web.origin + '/account/billing');
    await expect(
      student
        .getByRole('cell', { name: 'Algebra practice lesson', exact: false })
        .first(),
    ).toBeVisible();
    for (const name of ['Payment totals table', 'Purchase history table']) {
      const region = student.getByRole('region', { name, exact: true });
      expect(
        await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
    }
    await student.locator('.billing-filter-panel .filter-trigger').click();
    await student
      .getByRole('combobox', { name: 'Purchase currency', exact: true })
      .selectOption('EUR');
    await expect(
      student
        .getByRole('cell', { name: 'Algebra practice lesson', exact: false })
        .first(),
    ).toBeVisible();
    await student.locator('.billing-filter-panel .filter-trigger').click();
    await review(student, folder, 'mobile-billing');
    await student
      .getByRole('link', { name: 'Edit billing details', exact: true })
      .click();
    await expect(student).toHaveURL(/\/account\/billing#billing-details$/);
    await expect
      .poll(() =>
        student
          .locator('#billing-details')
          .evaluate((el) => el.getBoundingClientRect().top),
      )
      .toBeLessThan(220);

    await student.goto(web.origin + '/bookings');
    await student
      .getByRole('searchbox', { name: 'Find a booking', exact: true })
      .fill('missing-example');
    await expect(
      student.getByRole('cell', {
        name: 'No bookings match these filters.',
        exact: true,
      }),
    ).toBeVisible();
    await student
      .getByRole('button', { name: 'Clear filters', exact: true })
      .click();
    await expect(
      student.getByRole('link', { name: 'View booking', exact: true }),
    ).toBeVisible();
    await review(student, folder, 'booking-records');
    await student.goto(
      web.origin +
        '/class-session/student?batchId=' +
        order.batchId +
        '&sessionId=' +
        pastId,
    );
    await expect(
      student.getByRole('link', { name: 'Review this class', exact: true }),
    ).toBeVisible();
    await review(student, folder, 'student-class-ended');
    await student.goto(web.origin + '/student/classes/completed');
    await expect(
      student.getByText('Review fractions together', { exact: true }),
    ).toBeVisible();
    const historyActions = student.locator('.history-actions .table-action');
    for (const action of await historyActions.all()) {
      const box = await action.boundingBox();
      expect(box?.height).toBeLessThanOrEqual(48);
      expect(await action.evaluate(element => getComputedStyle(element).whiteSpace)).toBe('nowrap');
    }
    await review(student, folder, 'class-history');
    await student.setViewportSize({ width: 390, height: 1000 });
    await student
      .getByRole('link', { name: 'Ask the teacher', exact: true })
      .click();
    const question = student.getByRole('textbox', {
      name: 'Your question',
      exact: true,
    });
    await expect(question).toBeFocused();
    await question.fill('Why do both fractions need the same denominator?');
    await student
      .getByRole('button', { name: 'Send question', exact: true })
      .click();
    await expect(student.locator('.qna-card')).toContainText(
      'Why do both fractions need the same denominator?',
    );
    expect(await student.locator('.qna-card').boundingBox()).toBeTruthy();
    await review(student, folder, 'class-review');
    await student.goto(
      web.origin + '/student/assignments/' + assignment.assignmentId,
    );
    await expect(
      student.getByText('No due date', { exact: false }),
    ).toBeVisible();
    await student
      .getByRole('textbox', { name: 'Your answer', exact: true })
      .fill('I used quarters so both fractions share the same denominator.');
    await student
      .getByRole('button', { name: 'Submit assignment', exact: true })
      .click();
    await expect(student.getByRole('status')).toBeVisible();
    await review(student, folder, 'assignment');
    await student.route(
      '**/api/v1/class-sessions/student/completed?*',
      (route) =>
        route.fulfill({
          status: 503,
          json: { message: 'Synthetic temporary outage' },
        }),
    );
    await student.goto(web.origin + '/student/classes/completed');
    await expect(
      student.getByRole('button', { name: 'Retry class history', exact: true }),
    ).toBeVisible();
    await expect(
      student.getByText('No completed classes yet', { exact: true }),
    ).toHaveCount(0);
    await student.unroute('**/api/v1/class-sessions/student/completed?*');
    await student
      .getByRole('button', { name: 'Retry class history', exact: true })
      .click();
    await expect(
      student.getByText('Review fractions together', { exact: true }),
    ).toBeVisible();
    const teacher = await open(teacherToken);
    await teacher.goto(web.origin + '/teacher/bookings/availability');
    await expect(
      teacher.getByRole('navigation', {
        name: 'Set up bookable lessons',
        exact: true,
      }),
    ).toBeVisible();
    await teacher
      .getByRole('link', { name: '2. Add available times', exact: true })
      .click();
    await expect(teacher).toHaveURL(
      /\/teacher\/bookings\/availability#lesson-time$/,
    );
    await review(teacher, folder, 'lesson-availability');
    const availability = teacher.getByRole('region', {
      name: 'Upcoming lesson availability table',
      exact: true,
    });
    // Phone records expose every field without scrolling sideways. The
    // full table retains arrow-key navigation at intermediate widths.
    await expect(availability.locator('tbody tr').first()).toHaveCSS('display', 'grid');
    expect(await availability.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await teacher.setViewportSize({ width: 720, height: 1000 });
    await expect(availability.locator('tbody tr').first()).toHaveCSS('display', 'table-row');
    await availability.focus();
    await availability.press('ArrowRight');
    await expect
      .poll(() => availability.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);
    await availability.press('ArrowLeft');
    await expect
      .poll(() => availability.evaluate((el) => el.scrollLeft))
      .toBe(0);

    await teacher.setViewportSize({ width: 390, height: 1000 });
    await teacher.goto(
      web.origin + '/teacher/dashboard/batches/' + order.batchId,
    );
    await expect(teacher.getByRole('heading', { level: 1 })).toHaveText(
      'Algebra practice lesson',
    );
    await review(teacher, folder, 'class-group-details');
    const roster = teacher.locator('#class-students');
    await roster
      .getByRole('searchbox', { name: 'Find a student', exact: true })
      .fill('missing-student-example');
    await expect(
      roster.getByText('No students match these filters.', { exact: false }),
    ).toBeVisible();
    await roster
      .getByRole('button', { name: 'Clear student filters', exact: true })
      .click();
    await expect(
      roster.getByRole('link', { name: 'View learning activity', exact: true }),
    ).toBeVisible();
    await expect(
      roster.getByRole('button', {
        name: /^(Board|List|Hide|Customize|Export)$/,
      }),
    ).toHaveCount(0);
    const settings = teacher.locator('#class-settings');
    await expect(settings).not.toHaveAttribute('open', '');
    await settings.locator('summary').focus();
    await settings.locator('summary').press('Enter');
    await expect(settings).toHaveAttribute('open', '');
    const settingsAudit = await new AxeBuilder({ page: teacher })
      .include('#class-settings')
      .withTags(tags)
      .analyze();
    expect(
      settingsAudit.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((n) => n.target),
      })),
    ).toEqual([]);
    await settings.locator('summary').press('Enter');
    await expect(settings).not.toHaveAttribute('open', '');
    const activityLink = roster.getByRole('link', {
      name: 'View learning activity',
      exact: true,
    });
    expect((await activityLink.boundingBox())!.width).toBeGreaterThan(120);
    const activityLoaded = teacher.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/teacher/analytics?') &&
        response.url().includes('studentId=') &&
        response.request().method() === 'GET',
    );
    await activityLink.click();
    expect((await activityLoaded).ok()).toBe(true);
    await expect(teacher).toHaveURL(/\/teacher\/analytics\?.*studentId=/);
    await expect(
      teacher.getByRole('heading', { name: 'Learning overview', exact: true }),
    ).toBeVisible();

    await student.goto(web.origin + '/calendar');
    await expect(student.locator('.calendar-card')).toBeVisible();
    await review(student, folder, 'class-calendar');
    // A phone agenda must become a correctly named grid after resizing, and
    // keep its row relationships after navigation and appearance changes.
    await student.setViewportSize({ width: 1440, height: 1000 });
    await theme(student, 'light');
    const calendarGrid = student.locator('.calendar-host [role="grid"]');
    await expect(calendarGrid).toHaveCount(1);
    await student
      .getByRole('button', { name: 'Next period', exact: true })
      .click();
    await expect(calendarGrid).toHaveCount(1);
    await student
      .getByRole('button', { name: 'Previous period', exact: true })
      .click();
    await expect(calendarGrid).toHaveCount(1);
    await review(student, folder, 'class-calendar-navigation');
    await teacher.goto(
      web.origin +
        '/class-session/teacher?batchId=' +
        order.batchId +
        '&sessionId=' +
        pastId,
    );
    await expect(teacher.getByRole('heading', { level: 1 })).toHaveText(
      'Class ended',
    );
    expect(
      (await teacher
        .getByRole('link', { name: 'Review class group', exact: true })
        .boundingBox())!.height,
    ).toBeGreaterThanOrEqual(44);
    await review(teacher, folder, 'teacher-class-review');
    expect(errors).toEqual([]);
  } finally {
    for (const context of contexts)
      await context.close().catch(() => undefined);
    await web.stop();
    await stack.stop();
  }
});

test('whole-site task pages remain readable and accessible for every role', async ({
  browser,
  request,
}, info) => {
  test.setTimeout(900000);
  test.skip(
    info.project.name !== 'chromium',
    'The route inventory runs once; task interactions run in every browser.',
  );
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(
    stack.origin,
    path.resolve('apps/frontend/dist/frontend/browser'),
  );
  const admin = await startAdminTestServer(stack.origin);
  const contexts: BrowserContext[] = [],
    errors: string[] = [];
  const folder = path.resolve('reports/experience/inventory');
  await mkdir(folder, { recursive: true });
  const roles = [
    {
      role: 'guest',
      routes: [
        '/student/login',
        '/teacher/login',
        '/register',
        '/forgot-password',
        '/download',
      ],
    },
    {
      role: 'adminGuest',
      routes: ['/login', '/forgot-password', '/forbidden'],
    },
    {
      role: 'student',
      routes: [
        '/student/dashboard',
        '/student/explore',
        '/student/progress',
        '/student/classes/completed',
        '/student/profile',
        '/student/support',
        '/calendar',
        '/class-library',
        '/bookings',
        '/student/payments',
        '/account/settings',
        '/account/billing',
        '/desktop/upcoming',
        '/desktop/recordings',
        '/desktop/devices',
        '/desktop/settings',
        '/desktop/calendar',
        '/desktop/batches',
      ],
    },
    {
      role: 'teacher',
      routes: [
        '/teacher/dashboard',
        '/teacher/profile',
        '/teacher/analytics',
        '/teacher/live-settings',
        '/teacher/bookings',
        '/teacher/bookings/availability',
        '/teacher/earnings',
        '/teacher/support',
        '/teacher/promotions',
        '/calendar',
        '/class-library',
        '/account/settings',
        '/account/billing',
        '/desktop/upcoming',
        '/desktop/recordings',
        '/desktop/calendar',
      ],
    },
    {
      role: 'admin',
      routes: [
        '/dashboard',
        '/users',
        '/courses',
        '/batches',
        '/enrollments',
        '/attendance',
        '/class-sessions',
        '/class-library',
        '/recordings',
        '/whiteboards',
        '/teaching-catalog',
        '/tutor-applications',
        '/bookings',
        '/invoices',
        '/finance',
        '/finance/overview',
        '/finance/payments',
        '/finance/payouts',
        '/finance/refunds',
        '/finance/teachers',
        '/finance/ledger',
        '/finance/settings',
        '/promotion-commerce',
        '/teacher-promotions',
        '/support',
        '/cms/contact',
        '/cms/pages',
        '/staff',
        '/audit-logs',
        '/errors',
        '/error-encyclopedia',
      ],
    },
  ];
  try {
    for (const { role, routes } of roles.filter(
      (item) =>
        !process.env.EXPERIENCE_ROLE ||
        item.role === process.env.EXPERIENCE_ROLE,
    )) {
      let token = '';
      if (!['guest', 'adminGuest'].includes(role)) {
        const response = await request.post(
          stack.origin + '/api/v1/auth/login',
          {
            data: { email: stack.users[role].email, password: stack.password },
          },
        );
        expect(response.ok()).toBe(true);
        const body = await response.json();
        token = (body.data ?? body).accessToken;
      }
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      });
      contexts.push(context);
      await context.addInitScript(
        ({ token, admin }) => {
          if (!localStorage.getItem('native-sfu-theme'))
            localStorage.setItem('native-sfu-theme', 'light');
          if (token)
            sessionStorage.setItem(
              admin
                ? 'native-sfu.admin.auth.accessToken'
                : 'native-sfu.auth.accessToken',
              token,
            );
        },
        { token, admin: role.startsWith('admin') },
      );
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(role + ': ' + e.message));
      for (const route of routes) {
        await page.goto(
          (role.startsWith('admin') ? admin.origin : web.origin) + route,
        );
        await expect(
          page.getByRole('heading', { level: 1 }).first(),
          `${role} ${route}`,
        ).toBeVisible();
        await expect(page).toHaveURL(
          new RegExp(route.replaceAll('/', '\\/') + '$'),
        );
        await review(
          page,
          folder,
          `${role}-${route.slice(1).replaceAll('/', '-')}`,
          route.startsWith('/desktop/')
            ? [
                [1440, 'light'],
                [900, 'dark'],
              ]
            : undefined,
        );
      }
    }
    expect(errors).toEqual([]);
  } finally {
    for (const context of contexts)
      await context.close().catch(() => undefined);
    await web.stop();
    await admin.stop();
    await stack.stop();
  }
});
