import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startAdminTestServer } from './helpers/admin-test-server';
import { settlePresentation } from './helpers/settle-presentation';
const { startBookingStack } = require('./helpers/booking-stack.cjs');
const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function appearance(page: Page, mode: string) {
  if ((await page.locator('html').getAttribute('data-theme')) !== mode)
    await page
      .getByRole('button', { name: `Switch to ${mode} mode`, exact: true })
      .click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
  await settlePresentation(page);
}

test('staff can navigate, correct forms, create teaching records and recover from limited access', async ({
  browser,
  request,
}, info) => {
  test.setTimeout(360000);
  const stack = await startBookingStack();
  const server = await startAdminTestServer(stack.origin);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const folder = path.resolve('reports/admin-ci/usability', info.project.name);
  await mkdir(folder, { recursive: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const review = async (name: string) => {
    for (const [width, mode] of [
      [1440, 'light'],
      [390, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height: 1000 });
      await appearance(page, mode);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      const result = await new AxeBuilder({ page }).withTags(tags).analyze();
      expect(
        result.violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => ({
            target: n.target,
            detail: n.failureSummary,
          })),
        })),
        name + ' ' + mode,
      ).toEqual([]);
      await page.screenshot({
        path: path.join(folder, name + '-' + mode + '-' + width + '.png'),
        fullPage: true,
        animations: 'disabled',
      });
    }
  };
  let limited: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  try {
    await page.goto(server.origin + '/login');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
    await expect(
      page.getByText('Enter a valid email address.', { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel('Email', { exact: true })
      .fill(stack.users.admin.email);
    await page.getByLabel('Password', { exact: true }).fill(stack.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Dashboard', level: 1 }),
    ).toBeVisible();
    const access = await page.evaluate(() =>
      sessionStorage.getItem('native-sfu.admin.auth.accessToken'),
    );
    const api = async (endpoint: string, data?: unknown) => {
      const response = await request.fetch(
        stack.origin + '/api/v1/' + endpoint,
        {
          method: data === undefined ? 'GET' : 'POST',
          headers: { authorization: 'Bearer ' + access },
          data,
        },
      );
      expect(response.ok(), endpoint + ': ' + (await response.text())).toBe(
        true,
      );
      const body = await response.json();
      return body.data ?? body;
    };
    await review('dashboard');
    await page.setViewportSize({ width: 1440, height: 1000 });
    const nav = page.getByRole('navigation', {
      name: 'Main navigation',
      exact: true,
    });
    await nav.getByRole('link', { name: 'Users', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('region', { name: 'Users workspace', exact: true }),
    ).toBeFocused();
    await expect(page).toHaveTitle('Users | Sapiovian Admin');
    const search = page.getByRole('searchbox', {
      name: 'Search users',
      exact: true,
    });
    await search.fill('no-such-admin-readiness-user');
    await search.press('Enter');
    await expect(
      page.getByText('No users match these filters.', { exact: true }),
    ).toBeVisible();
    await expect(search).toBeFocused();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.locator('.data-table tbody')).toContainText(
      stack.users.student.email,
    );
    await review('user-directory');
    const table = page.getByRole('region', {
      name: 'User directory table',
      exact: true,
    });
    // Phones display complete labelled records. Tablets keep the keyboard-scrollable grid.
    await expect(table.locator('td[data-label="Role"]').first()).toBeVisible();
    expect(await table.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await page.setViewportSize({ width: 820, height: 900 });
    await table.focus();
    await table.press('ArrowRight');
    await expect
      .poll(() => table.evaluate((e) => e.scrollLeft))
      .toBeGreaterThan(0);
    await table.press('ArrowLeft');
    await expect.poll(() => table.evaluate((e) => e.scrollLeft)).toBe(0);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole('button', { name: 'Collapse sidebar', exact: true })
      .click();
    await nav.getByRole('link', { name: 'Class groups', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('region', { name: 'Class groups workspace', exact: true }),
    ).toBeFocused();
    await page
      .getByRole('button', { name: 'Expand sidebar', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Create class group', exact: true })
      .click();
    const creation = page.locator('.create-panel');
    await expect(
      creation.getByRole('combobox', { name: 'Course', exact: true }),
    ).toBeFocused();
    await creation.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(creation.getByRole('alert')).toContainText(
      'Course is required.',
    );
    await expect(
      creation.getByRole('combobox', { name: 'Course', exact: true }),
    ).toBeFocused();
    await expect(
      creation.getByRole('combobox', { name: 'Course', exact: true }),
    ).toHaveAttribute('aria-invalid', 'true');
    await review('class-group-validation');
    await creation
      .getByRole('button', { name: 'New course', exact: true })
      .click();
    await creation
      .getByLabel('New course name', { exact: true })
      .fill('Staff readiness course');
    await creation
      .getByLabel('Class group name', { exact: true })
      .fill('Staff readiness group');
    const teacher = creation.getByRole('combobox', {
      name: 'Teacher',
      exact: true,
    });
    await teacher.fill(stack.users.teacher.email);
    await page
      .getByRole('option')
      .filter({ hasText: ' · ' + stack.users.teacher.email })
      .click();
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/batches'),
    );
    await creation.getByRole('button', { name: 'Create', exact: true }).click();
    const response = await saved;
    expect(response.ok()).toBe(true);
    const body = await response.json(),
      group = body.data ?? body;
    await expect(creation).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Create class group', exact: true }),
    ).toBeFocused();

    await page.goto(server.origin + '/batches/' + group.id);
    await expect(
      page.getByRole('heading', { name: 'Staff readiness group', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'List', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.calendar-list-row')).toHaveCount(10);
    const firstSessionTitle = await page.locator('.calendar-list-row strong').first().textContent();
    await page.locator('[aria-label="Session calendar pagination"]').getByRole('button', { name: 'Next sessions', exact: true }).click();
    await expect(page.locator('.calendar-list-row strong').first()).not.toHaveText(firstSessionTitle!);
    await page.locator('[aria-label="Session calendar pagination"]').getByRole('button', { name: 'Previous sessions', exact: true }).click();
    await expect(page.locator('.calendar-list-row strong').first()).toHaveText(firstSessionTitle!);
    await expect(page.locator('.edit-shell')).not.toHaveAttribute('open', '');
    await page.locator('.edit-summary').click();
    await expect(page.getByLabel('Class group name', { exact: true })).toHaveValue('Staff readiness group');
    await page.locator('.edit-summary').click();
    await review('class-group-calendar');
    await page.goto(server.origin + '/finance');
    await page.getByRole('combobox', { name: 'Finance section', exact: true }).selectOption('/finance/payments');
    await expect(page).toHaveURL(server.origin + '/finance/payments');
    await expect(page.getByRole('combobox', { name: 'Finance section', exact: true })).toHaveValue('/finance/payments');
    await review('finance-payments');
    await page.goto(server.origin + '/batches/' + group.id);
    await page
      .getByRole('button', { name: 'Open navigation', exact: true })
      .click();
    const drawer = page.getByRole('dialog', {
      name: 'Admin navigation',
      exact: true,
    });
    await expect(page.locator('main.workspace')).toHaveAttribute('inert', '');
    const modules = drawer.getByRole('searchbox', {
      name: 'Find a module',
      exact: true,
    });
    await modules.fill('no-such-module');
    await expect(drawer.getByRole('status')).toContainText(
      'No matching modules.',
    );
    await drawer
      .getByRole('button', { name: 'Clear navigation search', exact: true })
      .click();
    await expect(modules).toBeFocused();
    const navigationAudit = await new AxeBuilder({ page })
      .withTags(tags)
      .analyze();
    expect(
      navigationAudit.violations.map((v) => ({
        id: v.id,
        targets: v.nodes.map((n) => n.target),
      })),
    ).toEqual([]);
    await page.screenshot({
      path: path.join(folder, 'navigation-dark-390.png'),
      fullPage: true,
      animations: 'disabled',
    });
    const first = drawer.getByRole('link', {
      name: 'Sapiovian dashboard',
      exact: true,
    });
    await first.focus();
    await first.press('Shift+Tab');
    await expect(
      drawer.getByRole('link', { name: 'Error Encyclopedia', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await drawer
      .getByRole('link', { name: 'Enrollments', exact: true })
      .click();
    await expect(
      page.getByRole('region', { name: 'Enrollments workspace', exact: true }),
    ).toBeFocused();
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
    await page
      .getByRole('button', { name: 'Add enrollment', exact: true })
      .click();
    const enrollment = page.locator('.create-panel');
    await expect(
      enrollment.getByRole('combobox', { name: 'Student', exact: true }),
    ).toBeFocused();
    await enrollment.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(enrollment.getByRole('alert')).toContainText(
      'Student is required.',
    );
    await expect(
      enrollment.getByRole('combobox', { name: 'Student', exact: true }),
    ).toBeFocused();
    await enrollment
      .getByRole('combobox', { name: 'Student', exact: true })
      .fill(stack.users.student.email);
    await page
      .getByRole('option')
      .filter({ hasText: ' · ' + stack.users.student.email })
      .click();
    await enrollment
      .getByRole('combobox', { name: 'Class group', exact: true })
      .fill('Staff readiness group');
    await page
      .getByRole('option')
      .filter({ hasText: 'Staff readiness group' })
      .click();
    await enrollment.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Enrollment created');
    await expect(
      page.getByRole('button', { name: 'Add enrollment', exact: true }),
    ).toBeFocused();
    await review('enrollments');
    await page
      .getByRole('button', { name: 'Open navigation', exact: true })
      .click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(
      nav.getByRole('link', { name: 'Enrollments', exact: true }),
    ).toBeFocused();
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
    await page
      .getByRole('link', { name: 'Skip to main content', exact: true })
      .focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('region', { name: 'Enrollments workspace', exact: true }),
    ).toBeFocused();

    await page.goto(server.origin + '/courses/' + group.courseId);
    await expect(
      page.getByRole('heading', {
        name: 'Staff readiness course',
        exact: true,
      }),
    ).toBeVisible();
    await page.getByLabel('Course name', { exact: true }).fill('');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Course name is required.',
    );
    await expect(page.getByLabel('Course name', { exact: true })).toBeFocused();
    await page
      .getByLabel('Course name', { exact: true })
      .fill('Staff verified course');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Staff verified course', exact: true }),
    ).toBeVisible();
    await review('course-editor');

    const original = await stack.bookings.users
      .findById(stack.users.teacher.id)
      .select('+passwordHash')
      .lean();
    const staff = await stack.bookings.users.create({
      name: 'Teaching reader',
      displayName: 'Teaching reader',
      email: 'admin-readiness-reader@example.test',
      passwordHash: original.passwordHash,
      roles: ['ADMIN'],
      permissions: [],
      status: 'active',
      disabled: false,
    });
    const role = await api('admin/staff/roles', {
      name: 'Admin readiness reader',
      description: 'Synthetic bounded-access staff fixture.',
      status: 'active',
      permissions: ['admin:teaching:read'],
    });
    await api('admin/staff/members/' + staff.id + '/role', {
      roleId: role.id,
      expectedRoleId: null,
      reason: 'Verify safe access recovery.',
    });
    const signed = await api('auth/login', {
      email: staff.email,
      password: stack.password,
    });
    limited = await browser.newContext({
      viewport: { width: 390, height: 900 },
    });
    await limited.addInitScript(
      (token) =>
        sessionStorage.setItem('native-sfu.admin.auth.accessToken', token),
      signed.accessToken,
    );
    const restricted = await limited.newPage();
    const financeReads: string[] = [];
    restricted.on('request', (r) => {
      if (r.url().includes('/api/v1/admin/finance')) financeReads.push(r.url());
    });
    await restricted.goto(server.origin + '/finance');
    await expect(
      restricted.getByRole('heading', {
        name: 'Access to this page is limited',
        exact: true,
      }),
    ).toBeVisible();
    await restricted
      .getByRole('link', { name: 'Return to your workspace', exact: true })
      .click();
    await expect(restricted).toHaveURL(/\/class-sessions$/);
    await restricted.goto(server.origin + '/class-sessions#workspace-content');
    await expect(
      restricted.getByRole('region', {
        name: 'Class sessions workspace',
        exact: true,
      }),
    ).toBeVisible();
    await restricted
      .getByRole('link', { name: 'Skip to main content', exact: true })
      .focus();
    await restricted.keyboard.press('Enter');
    await expect(
      restricted.getByRole('region', {
        name: 'Class sessions workspace',
        exact: true,
      }),
    ).toBeFocused();
    await restricted.goto(server.origin + '/finance');
    await restricted
      .getByRole('button', { name: 'Use another account', exact: true })
      .click();
    await expect(restricted).toHaveURL(/\/login$/);
    await expect(restricted).toHaveTitle('Sign in | Sapiovian Admin');
    expect(
      await restricted.evaluate(() =>
        sessionStorage.getItem('native-sfu.admin.auth.accessToken'),
      ),
    ).toBeNull();
    expect(financeReads).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await limited?.close();
    await context.close();
    await server.stop();
    await stack.stop();
  }
});

test('admin work remains usable at native Chromium 200 percent zoom', async ({
  browserName,
  request,
}, info) => {
  test.skip(
    browserName !== 'chromium',
    'Native browser zoom uses Chromium settings; every browser receives responsive and keyboard checks.',
  );
  test.setTimeout(180000);
  const stack = await startBookingStack(),
    server = await startAdminTestServer(stack.origin);
  const directory = await mkdtemp('/tmp/sfu-admin-native-zoom-');
  const folder = path.resolve('reports/admin-ci/usability/native-zoom');
  await mkdir(folder, { recursive: true });
  let context:
    | Awaited<ReturnType<typeof chromium.launchPersistentContext>>
    | undefined;
  try {
    const response = await request.post(stack.origin + '/api/v1/auth/login', {
      data: { email: stack.users.admin.email, password: stack.password },
    });
    expect(response.ok()).toBe(true);
    const body = await response.json(),
      token = (body.data ?? body).accessToken;
    context = await chromium.launchPersistentContext(directory, {
      channel: 'chromium',
      headless: true,
      viewport: null,
      deviceScaleFactor: undefined,
      args: ['--window-size=1280,1000'],
    });
    const page = context.pages()[0];
    await page.goto('chrome://settings/appearance');
    await page.locator('select').filter({ hasText: '200%' }).selectOption('2');
    await context.addInitScript((access) => {
      if (location.protocol === 'http:')
        sessionStorage.setItem('native-sfu.admin.auth.accessToken', access);
    }, token);
    const capture = await context.newCDPSession(page);
    for (const mode of ['light', 'dark'])
      for (const route of [
        '/dashboard',
        '/users',
        '/bookings',
        '/staff',
        '/batches',
        '/enrollments',
      ]) {
        await page.goto(server.origin + route);
        await expect(page.locator('.page-content h1').first()).toBeVisible();
        await appearance(page, mode);
        if (route === '/batches' || route === '/enrollments') {
          await page
            .getByRole('button', {
              name:
                route === '/batches' ? 'Create class group' : 'Add enrollment',
              exact: true,
            })
            .click();
          await page
            .locator('.create-panel')
            .getByRole('button', {
              name: route === '/batches' ? 'Create' : 'Add',
              exact: true,
            })
            .click();
          await expect(
            page.locator('.create-panel').getByRole('alert'),
          ).toBeVisible();
        }
        const ratio = await page.evaluate(() => outerWidth / innerWidth);
        expect(ratio).toBeCloseTo(2, 1);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        ).toBe(true);
        const audit = await new AxeBuilder({ page }).withTags(tags).analyze();
        expect(
          audit.violations.map((v) => ({
            id: v.id,
            targets: v.nodes.map((n) => n.target),
          })),
        ).toEqual([]);
        await page
          .getByRole('button', { name: 'Open navigation', exact: true })
          .focus();
        await page.keyboard.press('Enter');
        await expect(
          page.getByRole('dialog', { name: 'Admin navigation', exact: true }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(
          page.getByRole('button', { name: 'Open navigation', exact: true }),
        ).toBeFocused();
        // Native zoom uses non-CSS screenshot coordinates. Playwright's
        // CSS-sized full-page clip otherwise crops the 200% browser capture.
        const { contentSize } = await capture.send('Page.getLayoutMetrics');
        const screenshot = await capture.send('Page.captureScreenshot', {
          format: 'png',
          clip: { ...contentSize, scale: 1 },
          captureBeyondViewport: true,
        });
        await writeFile(
          path.join(folder, route.slice(1) + '-' + mode + '-200-percent.png'),
          Buffer.from(screenshot.data, 'base64'),
        );
      }
    await info.attach('Native admin zoom screenshots', {
      body: folder,
      contentType: 'text/plain',
    });
  } finally {
    await context?.close();
    await server.stop();
    await stack.stop();
    await rm(directory, { recursive: true, force: true });
  }
});
