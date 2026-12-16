import { settlePresentation as settle } from './helpers/settle-presentation';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('P1 workspaces prioritize real lessons and support keyboard navigation, resources and billing', async ({
  browser,
  request,
}, info) => {
  test.setTimeout(420000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(
    stack.origin,
    path.resolve('apps/frontend/dist/frontend/browser'),
  );
  const contexts: BrowserContext[] = [],
    errors: string[] = [];
  const folder = path.resolve(
    'reports/product-usability/workspace',
    info.project.name,
  );
  await mkdir(folder, { recursive: true });
  const api = async (token: string, endpoint: string, data?: unknown) => {
    const r = await request.fetch(stack.origin + '/api/v1/' + endpoint, {
      method: data === undefined ? 'GET' : 'POST',
      data,
      headers: token ? { authorization: 'Bearer ' + token } : {},
    });
    expect(r.ok(), endpoint + ': ' + (await r.text())).toBe(true);
    const b = await r.json();
    return b.data ?? b;
  };
  const login = async (actor: string) =>
    (
      await api('', 'auth/login', {
        email: stack.users[actor].email,
        password: stack.password,
      })
    ).accessToken;
  const open = async (token: string) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    contexts.push(context);
    await context.addInitScript((access) => {
      sessionStorage.setItem('native-sfu.auth.accessToken', access);
      localStorage.setItem('native-sfu-theme', 'light');
    }, token);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    return page;
  };
  const review = async (page: Page, name: string) => {
    for (const [width, theme] of [
      [1440, 'light'],
      [1440, 'dark'],
      [768, 'light'],
      [390, 'light'],
      [320, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height: 1000 });
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
        const header = page.locator('sfu-header'),
          toggle = header.getByRole('button', {
            name: `Switch to ${theme} mode`,
            exact: true,
          });
        const controls = header.getByRole('button', { name: 'Workspace controls', exact: true });
        if (!(await toggle.isVisible())) {
          const trigger = await controls.isVisible() ? controls : header.getByRole('button', { name: 'Menu', exact: true });
          await trigger.click();
        }
        await toggle.click();
        if (await controls.isVisible()) await page.keyboard.press('Escape');
        const close = header.getByRole('button', { name: 'Close', exact: true });
        if (await close.isVisible()) await close.click();
      }
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await settle(page);
      expect
        .soft(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          name + ' ' + width,
        )
        .toBe(true);
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect
        .soft(
          audit.violations.map(({ id, nodes }) => ({
            id,
            nodes: nodes.map((n) => ({
              target: n.target,
              detail: n.failureSummary,
            })),
          })),
          name + ' ' + width + ' ' + theme,
        )
        .toEqual([]);
      await page.screenshot({
        path: path.join(folder, `${name}-${theme}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }
  };
  try {
    const studentToken = await login('student'),
      teacherToken = await login('teacher');
    const student = await open(studentToken);
    await student.goto(web.origin + '/student/dashboard');
    await expect(
      student.getByRole('heading', { name: 'No classes yet', exact: true }),
    ).toBeVisible();
    await expect(student.locator('sfu-root')).toHaveClass(/workspace-mode/);
    await expect(
      student
        .locator('.workspace-sidebar')
        .getByRole('link', { name: 'My learning', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      student
        .locator('.workspace-sidebar')
        .getByRole('link', { name: 'Earnings & payouts', exact: true }),
    ).toHaveCount(0);
    await review(student, 'student-empty');
    const book = async (title: string, offset: number) => {
      const offer = await api(teacherToken, 'bookings/teacher/offers', {
        title,
        description: 'Synthetic P1 acceptance lesson.',
        durationMinutes: 30,
        amountMinor: 0,
        currency: 'EUR',
        active: true,
      });
      const startsAt = new Date(
        Math.ceil((Date.now() + offset * 3600000) / 300000) * 300000,
      ).toISOString();
      const slot = await api(teacherToken, 'bookings/teacher/slots', {
        offerId: offer.id,
        startsAt,
      });
      return api(studentToken, 'bookings/slots/' + slot.id + '/reserve', {
        requestId: crypto.randomUUID(),
        expectedTotalMinor: 0,
        expectedOfferVersion: offer.version,
        billing: {
          name: 'P1 acceptance learner',
          email: stack.users.student.email,
          address: '12 Synthetic Acceptance Road',
          countryCode: 'GB',
          vatNumber: '',
        },
        goal: 'Review the worked example.',
      });
    };
    const studyGroup = await api(teacherToken, 'teacher/batches', {
      name: 'P1 Open study group',
      courseName: 'Study skills',
      year: new Date().getUTCFullYear() + 1,
      maxCapacity: 10,
      feeMinor: 0,
      feeCurrency: 'EUR',
      scheduleTimezone: 'UTC',
      schedule: [{ dayOfWeek: 'THURSDAY', startTime: '14:00' }],
    });
    await api(
      studentToken,
      'student-enrollments/me/batches/' + studyGroup.id,
      {},
    );
    const later = await book('P1 Geometry practice', 120),
      earlier = await book('P1 Algebra next step', 96);
    const assignment = async (title: string, offset: number) =>
      api(teacherToken, 'assignments', {
        batchId: earlier.batchId,
        sessionId: earlier.sessionId,
        title,
        instructions: 'Explain each step of your working and check the result.',
        dueAt: new Date(Date.now() + offset * 3600000).toISOString(),
        allowedSubmissionTypes: ['text'],
      });
    await assignment('Later practice task', 140);
    await assignment('First practice task', 80);
    // A synthetic completed session makes the post-class library fixture explicit.
    const prior = await stack.connection.db
      .collection('class_sessions')
      .findOne({ _id: earlier.sessionId });
    expect(prior).toBeTruthy();
    const pastId = crypto.randomUUID(),
      past = new Date(Date.now() - 48 * 3600000);
    await stack.connection.db.collection('class_sessions').insertOne({
      ...prior,
      _id: pastId,
      sessionNumber: 99,
      title: 'Completed review lesson',
      scheduledAt: past,
      startedAt: past,
      completedAt: new Date(past.getTime() + 1800000),
      status: 'completed',
    });
    await api(teacherToken, 'assignments', {
      batchId: earlier.batchId,
      sessionId: pastId,
      title: 'Published review task',
      instructions: 'Explain the method from the completed review lesson.',
      dueAt: new Date(Date.now() + 200 * 3600000).toISOString(),
      allowedSubmissionTypes: ['text'],
    });

    await student.reload();
    await expect(student.locator('.next-lesson')).toContainText(
      'P1 Algebra next step',
    );
    await expect(student.locator('.assignment-row').first()).toContainText(
      'First practice task',
    );
    await expect(student.locator('.next-lesson')).not.toContainText(earlier.id);
    await review(student, 'student-dashboard');
    await student
      .locator('.enrolled-row')
      .filter({ hasText: 'P1 Open study group' })
      .getByRole('button', { name: 'Leave', exact: true })
      .click();
    const leaveDialog = student.getByRole('dialog', {
      name: 'Leave this class group?',
      exact: true,
    });
    await expect(leaveDialog).toBeVisible();
    await leaveDialog
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
    await expect(student.locator('.enrolled-row')).toHaveCount(3);
    const menu = student
      .locator('sfu-header')
      .getByRole('button', { name: 'Menu', exact: true });
    await menu.click();
    const drawer = student.getByRole('dialog', {
      name: 'Workspace navigation',
      exact: true,
    });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('link', { name: 'Calendar', exact: true }).focus();
    await student.keyboard.press('Escape');
    await expect(drawer).not.toBeVisible();
    await expect(menu).toBeFocused();
    await menu.click();
    await drawer.getByRole('link', { name: 'Library', exact: true }).click();
    await expect(student).toHaveURL(/\/class-library$/);
    await expect(
      student.getByRole('dialog', {
        name: 'Workspace navigation',
        exact: true,
      }),
    ).not.toBeVisible();
    await student
      .getByRole('group', { name: 'Resource types', exact: true })
      .getByRole('button', { name: 'Assignments', exact: true })
      .click();
    await expect(
      student
        .locator('.library-result-card')
        .filter({ hasText: 'Published review task' }),
    ).toBeVisible();
    await review(student, 'class-library');
    const libraryFilters = student.getByRole('button', {
      name: 'Filters',
      exact: true,
    });
    await libraryFilters.click();
    await student
      .getByRole('combobox', { name: 'Type', exact: true })
      .selectOption('recording');
    await student
      .getByRole('button', { name: 'Apply filters', exact: true })
      .click();
    await expect(libraryFilters).toHaveAttribute('aria-expanded', 'false');
    await expect(
      student.getByRole('heading', { name: 'No resources found', exact: true }),
    ).toBeVisible();

    await student.goto(web.origin + '/account/billing');
    await student.getByRole('link', { name: 'Edit billing details', exact: true }).click();
    await expect(
      student.getByRole('heading', { name: 'Purchase history', exact: true }),
    ).toBeVisible();
    await expect(
      student.locator('[aria-labelledby="purchase-title"]'),
    ).toContainText('P1 Algebra next step');
    await student
      .getByLabel('Billing name', { exact: true })
      .fill('P1 billing learner');
    await student
      .getByLabel('Billing address', { exact: true })
      .fill('25 Synthetic Billing Road');
    await student
      .getByRole('combobox', { name: 'Billing country', exact: true })
      .selectOption('GB');
    await student
      .getByRole('button', { name: 'Save billing details', exact: true })
      .click();
    await expect(student.getByRole('status')).toContainText(
      'Billing details saved',
    );
    await review(student, 'billing');
    await student.route('**/api/v1/student/assignments*', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Synthetic homework outage' }),
      }),
    );
    await student.goto(web.origin + '/student/dashboard');
    await expect(
      student.getByRole('button', { name: 'Retry assignments', exact: true }),
    ).toBeVisible();
    await expect(
      student.getByRole('heading', {
        name: 'Loading assignments',
        exact: true,
      }),
    ).toHaveCount(0);
    await student.unroute('**/api/v1/student/assignments*');
    await student
      .getByRole('button', { name: 'Retry assignments', exact: true })
      .click();
    await expect(student.locator('.assignment-row').first()).toContainText(
      'First practice task',
    );
    const teacher = await open(teacherToken);
    await teacher.goto(web.origin + '/teacher/dashboard');
    await expect(teacher.locator('.teaching-focus')).toContainText(
      'P1 Algebra next step',
    );
    await expect(
      teacher
        .locator('.workspace-sidebar')
        .getByRole('link', { name: 'Earnings & payouts', exact: true }),
    ).toBeVisible();
    await expect(
      teacher
        .locator('.workspace-sidebar')
        .getByRole('link', { name: 'My learning', exact: true }),
    ).toHaveCount(0);
    await teacher
      .getByRole('searchbox', { name: 'Search class groups', exact: true })
      .fill('no-such-class');
    await expect(
      teacher.getByText('No class groups match your search.', { exact: false }),
    ).toBeVisible();
    await teacher
      .getByRole('button', { name: 'Clear filters', exact: true })
      .click();
    await expect(teacher.locator('.data-table tbody tr')).toHaveCount(3);
    await teacher.getByRole('button', { name: 'More filters', exact: true }).click();
    await teacher
      .getByRole('combobox', { name: 'Class group status', exact: true })
      .selectOption('CANCELLED');
    await teacher.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(
      teacher.getByText('No class groups match your search.', { exact: false }),
    ).toBeVisible();
    await teacher
      .getByRole('button', { name: 'Clear filters', exact: true })
      .click();
    await review(teacher, 'teacher-dashboard');
    {
      const trigger = teacher
        .locator('sfu-header')
        .getByRole('button', { name: /^Notifications(?:,|$)/ });
      await trigger.click();
      const panel = teacher
        .locator('sfu-header')
        .getByRole('dialog', { name: 'Notifications', exact: true });
      await expect(panel).toBeVisible();
      // Measure the open drawer after its slide-in animation finishes.
      await settle(teacher);
      const bounds = await panel.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
      await panel.getByRole('button', { name: 'Close notifications', exact: true }).focus();
      await teacher.keyboard.press('Escape');
      await expect(panel).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }

    await teacher
      .getByRole('button', { name: 'Create a class group', exact: true })
      .first()
      .click();
    await expect(
      teacher.getByRole('dialog', { name: 'New class group', exact: true }),
    ).toBeVisible();
    await teacher.keyboard.press('Escape');
    await expect(
      teacher.getByRole('dialog', { name: 'New class group', exact: true }),
    ).not.toBeVisible();
    await teacher.setViewportSize({ width: 390, height: 844 });
    const groups = teacher.getByRole('region', { name: 'Class groups table' });
    expect(await groups.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    const more = groups.locator('.group-menu summary').first();
    await more.press('Enter');
    await expect(groups.getByRole('link', { name: 'Reschedule', exact: true })).toBeVisible();
    await more.press('Enter');
    await teacher.setViewportSize({ width: 1440, height: 1000 });
    await teacher.locator('.group-menu summary').last().click();
    const reschedule = teacher
      .locator('.group-menu[open]')
      .getByRole('link', { name: 'Reschedule', exact: true });
    await reschedule.focus();
    await expect(reschedule).toBeInViewport();
    await reschedule.press('Enter');
    await expect(teacher).toHaveURL(
      /\/teacher\/dashboard\/batches\/.+action=reschedule/,
    );
    await teacher.goto(web.origin + '/resources');
    await expect(teacher.locator('sfu-root')).not.toHaveClass(/workspace-mode/);
    await expect(teacher.getByRole('status')).toContainText('10 guides');
    await review(teacher, 'resources');
    const search = teacher.getByRole('searchbox', {
      name: 'Find a learning or teaching guide',
      exact: true,
    });
    await search.fill('whiteboard');
    await teacher
      .getByRole('button', { name: 'Search resources', exact: true })
      .click();
    await expect(teacher).toHaveURL(/q=whiteboard/);
    await expect(teacher.locator('.guide-grid article')).toHaveCount(1);
    await teacher
      .getByRole('button', { name: 'For students', exact: true })
      .click();
    await expect(
      teacher.getByRole('heading', {
        name: 'No guides match these filters.',
        exact: true,
      }),
    ).toBeVisible();
    await teacher
      .getByRole('button', { name: 'Show all guides', exact: true })
      .click();
    await expect(teacher.getByRole('status')).toContainText('10 guides');
    await teacher
      .locator('.guide-action')
      .filter({ hasText: 'Read guide' })
      .first()
      .click();
    await expect(teacher).toHaveURL(/\/resources\/choose-an-online-teacher$/);
    const adminToken = await login('admin');
    const authored = await api(adminToken, 'admin/cms/pages', {
      title: 'Published resource collection',
      slug: 'resources',
      pageType: 'page',
      audience: 'public',
      locale: 'en',
      summary: 'A synthetic published collection for acceptance verification.',
      bodyMarkdown:
        'The content team chooses the published resource collection.',
      sections: [],
    });
    await api(adminToken, 'admin/cms/pages/' + authored.pageId + '/publish', {
      expectedRevision: authored.revision,
    });
    await teacher.goto(web.origin + '/resources');
    await expect(teacher.getByRole('heading', { level: 1 })).toHaveText(
      'Published resource collection',
    );
    await expect(teacher.locator('sfu-resource-catalogue')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    for (const context of contexts) await context.close();
    await web.stop();
    await stack.stop();
  }
});
