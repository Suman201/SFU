import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import {
  startAcceptanceStack,
  seedClassroom,
  login,
} from './helpers/whiteboard-classroom';

test('global discovery and teacher/student UI work with the real backend', async ({
  browser,
}, testInfo) => {
  test.setTimeout(330_000);
  const evidence = process.env.SFU_UI_EVIDENCE_DIR
    ? path.join(process.env.SFU_UI_EVIDENCE_DIR, testInfo.project.name)
    : testInfo.outputPath('ui-evidence');
  await mkdir(evidence, { recursive: true });
  const stack = await startAcceptanceStack({
    frontendPort: 4462,
    frontendDir: 'apps/frontend/dist/frontend/browser',
    backendPort: 3362,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1050 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem('native-sfu-theme'))
      localStorage.setItem('native-sfu-theme', 'system');
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const checks: string[] = [];
  page.on('pageerror', (error) =>
    errors.push(`${page.url()}: ${error.message}`),
  );
  const capture = async (name: string) => {
    await page.screenshot({
      path: path.join(evidence, `${name}.png`),
      fullPage: true,
    });
  };
  const noOverflow = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
  const checkRoutes = async (routes: Array<[string, string, string]>, workspace = false) => {
    for (const [url, heading, name] of routes) {
      await page.evaluate(() =>
        localStorage.setItem('native-sfu-theme', 'system'),
      );
      await page.goto(stack.frontendBaseUrl + url);
      for (const [size, width, height, theme] of [
        ['phone', 390, 844, 'light'],
        ['phone', 390, 844, 'dark'],
        ['tablet', 820, 1180, 'light'],
        ['tablet', 820, 1180, 'dark'],
        ['compact', 320, 720, 'light'],
        ['landscape', 1024, 640, 'dark'],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: theme });
        await expect(
          page.getByRole('heading', { level: 1, name: heading }),
        ).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const footer = page.locator('sfu-footer footer');
        if (workspace) {
          await expect(page.locator('sfu-root')).toHaveClass(/workspace-mode/);
          await expect(footer).toBeHidden();
          await expect(page.locator('.workspace-bar')).toBeVisible();
          await expect(page.locator('#workspace-sidebar')).toBeVisible({visible: width > 1000});
          await expect(page.locator('.workspace-menu')).toBeVisible({visible: width <= 1000});
        } else {
          await expect(page.locator('sfu-header .site-header')).toBeVisible();
          await expect(footer).toBeVisible();
          await expect.poll(() => page.locator('sfu-header').evaluate(element => {
            const rect = element.getBoundingClientRect();
            return Math.abs(rect.left - (innerWidth - rect.right)) < 2;
          })).toBe(true);
        }
        const widthUsed = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect
          .soft(widthUsed, `${url} at ${width}×${height} in ${theme} mode`)
          .toBeLessThanOrEqual(width + 1);
        if (name === 'teacher-profile-editor' && width <= 390) {
          await expect(
            page.getByRole('button', { name: 'Change profile photo' }),
          ).toBeVisible();
          for (const [role, label] of [
            ['navigation', 'Profile sections'],
            ['combobox', 'Profile setup step'],
          ] as const) {
            const navigation = page.getByRole(role, { name: label });
            await expect(navigation).toBeVisible();
            const fits = await navigation.evaluate(
              (element) => element.scrollWidth <= element.clientWidth + 1,
            );
            expect
              .soft(fits, `${label} fits at ${width}px in ${theme} mode`)
              .toBe(true);
          }
        }
        if (
          testInfo.project.name === 'chromium' &&
          (size === 'phone' || size === 'tablet')
        ) {
          await expect(page.locator('.auth-loading')).toHaveCount(0);
          await page.screenshot({
            path: path.join(evidence, `${name}-${size}-${theme}.png`),
            animations: 'disabled',
          });
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page.emulateMedia({ colorScheme: 'light' });
  };
  try {
    const teacher = await login(
      stack.nodeAUrl,
      'teacher.one@example.com',
      'Password@12345',
    );
    const teacherHeaders = {
      authorization: `Bearer ${teacher.accessToken}`,
      'content-type': 'application/json',
    };
    // A saved account preference takes precedence over local storage on sign-in.
    const preference = await fetch(`${stack.nodeAUrl}/api/v1/profile/me/settings`, {
      method: 'PATCH',
      headers: teacherHeaders,
      body: JSON.stringify({ theme: 'system' }),
    });
    expect(preference.ok).toBe(true);
    const hidden = await fetch(`${stack.nodeAUrl}/api/v1/profile/me`, {
      method: 'PATCH',
      headers: teacherHeaders,
      body: JSON.stringify({ publicProfileEnabled: false }),
    });
    expect(hidden.ok).toBe(true);
    await page.goto(stack.frontendBaseUrl + '/teachers');
    await expect(
      page.getByRole('heading', { name: 'Teacher profiles are not published yet.' }),
    ).toBeVisible();

    const updated = await fetch(`${stack.nodeAUrl}/api/v1/profile/me`, {
      method: 'PATCH',
      headers: teacherHeaders,
      body: JSON.stringify({
        displayName: 'Avery Morgan',
        headline: 'Build confidence in English, one conversation at a time.',
        bio: 'Patient, practical lessons shaped around your goals. This is an isolated UI acceptance profile.',
        skills: ['English', 'Conversation', 'Writing'],
        languages: ['English', 'Spanish'],
        location: 'London, United Kingdom',
        timezone: 'Europe/London',
        availability: 'Weekday evenings',
        credentials: [
          { title: 'English language teaching', issuer: 'Test profile' },
        ],
      }),
    });
    expect(updated.ok).toBe(true);
    // The real directory only returns approved, published tutors.
    const connection = await mongoose
      .createConnection(process.env.MONGODB_URI!)
      .asPromise();
    try {
      const approval = await connection
        .db!.collection('users')
        .updateOne(
          { email: 'teacher.one@example.com' },
          { $set: { tutorReviewStatus: 'approved' } },
        );
      expect(approval.matchedCount).toBe(1);
    } finally {
      await connection.close();
    }
    const published = await fetch(`${stack.nodeAUrl}/api/v1/profile/me`, {
      method: 'PATCH',
      headers: teacherHeaders,
      body: JSON.stringify({ publicProfileEnabled: true }),
    });
    expect(published.ok).toBe(true);
    const batchName = 'Whiteboard acceptance classroom ' + crypto.randomUUID().slice(0, 8);
    const fixture = await seedClassroom({ batchName });
    const assignment = await fetch(`${stack.nodeAUrl}/api/v1/assignments`, {
      method: 'POST',
      headers: teacherHeaders,
      body: JSON.stringify({
        batchId: fixture.batchId,
        title: 'Practice fractions',
        instructions: 'Explain how to compare two fractions.',
        allowedSubmissionTypes: ['text'],
      }),
    });
    expect(assignment.ok).toBe(true);
    const assignmentId = (await assignment.json()).data.assignmentId;

    await page.goto(stack.frontendBaseUrl);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Make sense of it. With the right teacher.',
    );
    await expect(page.locator('sfu-learning-journey')).toBeVisible();
    await page.getByRole('button', { name: /Work it out together/ }).click();
    await expect(page.getByRole('img', { name: 'Two quarters plus one quarter equals what?', exact: true })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Browse by subject' }),
    ).toHaveCount(0);
    await expect(
      page.locator('sfu-header').getByRole('link', { name: 'Sapiovian home' }),
    ).toContainText('Sapiovian');
    await expect(page.locator('main')).not.toContainText('Digital India');
    await expect(page.locator('main')).not.toContainText('10,000+');
    await noOverflow();
    await capture('home-desktop');
    await page.screenshot({ path: path.join(evidence, 'home-preview.png') });
    checks.push(
      'Global homepage renders without fabricated statistics or overflow',
    );

    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'How it works' })
      .click();
    await expect
      .poll(() =>
        page
          .locator('#how-it-works')
          .evaluate((el) => Math.abs(el.getBoundingClientRect().top - 96)),
      )
      .toBeLessThan(3);
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'For teachers' })
      .click();
    await expect
      .poll(() =>
        page
          .locator('#for-teachers')
          .evaluate((el) => Math.abs(el.getBoundingClientRect().top - 96)),
      )
      .toBeLessThan(3);
    await page.getByRole('link', { name: 'Sapiovian home' }).click();
    checks.push(
      'Homepage navigation scrolls to the correct section below the sticky header',
    );

    await page.getByLabel('What would you like to learn?').fill('English');
    const searchResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/teachers?') &&
        response.url().includes('q=English') &&
        response.ok(),
    );
    await page
      .getByRole('button', { name: 'Find a teacher', exact: false })
      .click();
    const result = await searchResponse;
    expect(result.headers()['content-type']).toContain('application/json');
    await expect(page).toHaveURL(/\/teachers\?q=English/);
    await expect(page.getByRole('searchbox', { name: 'Search teachers', exact: true })).toHaveValue(
      'English',
    );
    await expect(
      page.getByRole('heading', { name: 'Avery Morgan', exact: true }),
    ).toBeVisible();
    await noOverflow();
    await capture('teachers-desktop');
    checks.push(
      'Homepage search reaches the real teacher API and returns published profile',
    );

    await page
      .getByRole('searchbox', { name: 'Search teachers', exact: true })
      .fill('no-such-subject-acceptance');
    await page.getByRole('button', { name: 'Search teachers', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'No teachers match this search' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Explore all teachers' }).click();
    await expect(
      page.getByRole('heading', { name: 'Avery Morgan', exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('searchbox', { name: 'Search teachers', exact: true })).toHaveValue(
      'no-such-subject-acceptance',
    );
    await page.goBack();
    await expect(page.getByRole('searchbox', { name: 'Search teachers', exact: true })).toHaveValue(
      'English',
    );
    checks.push('Search, empty state, reset and browser history stay aligned');

    await page.getByRole('link', { name: 'View profile for Avery Morgan', exact: true }).click();
    await expect(
      page.getByRole('heading', {
        name: 'Avery Morgan',
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    const teacherProfilePath = new URL(page.url()).pathname;
    await capture('teacher-profile');
    checks.push('Discovery opens the real teacher profile');

    await page.goto(`${stack.frontendBaseUrl}/student/login`);
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await capture('login-desktop');
    await page
      .getByLabel('Email', { exact: true })
      .fill('student.one@example.com');
    await page.getByLabel('Password', { exact: true }).fill('Password@12345');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'My learning', exact: true }),
    ).toBeVisible();
    await noOverflow();
    await capture('student-dashboard');
    const overview = page.getByRole('region', { name: 'Learning overview', exact: true });
    await expect(overview.locator('.next-lesson')).toBeVisible();
    await expect(
      page
        .locator('main > .learning-overview + .enrolled-panel')
        .getByRole('heading', { name: 'Your upcoming classes' }),
    ).toBeVisible();
    checks.push('Real student sign-in and upcoming-class-first dashboard');
    await checkRoutes([
      ['/student/dashboard', 'My learning', 'student-dashboard'],
      ['/student/explore', 'Explore classes', 'explore'],
      ['/student/progress', 'My progress', 'student-progress'],
      ['/student/support', 'Get help', 'student-support'],
      ['/student/classes/completed', 'Class history', 'class-history'],
      [
        '/student/classes/completed/' + fixture.previousSessionId,
        'Previous classroom fixture',
        'class-history-detail',
      ],
      ['/student/profile', 'Student One', 'student-profile'],
      [
        '/student/assignments/' + assignmentId,
        'Practice fractions',
        'assignment',
      ],
      [
        '/student/assignments/missing-assignment',
        'Unable to open assignment',
        'assignment-error',
      ],
      ['/class-library', 'Find class resources', 'library'],
      ['/calendar', 'Class calendar.', 'calendar'],
    ], true);
    checks.push(
      'Student workspace routes fit tablet and phone viewports in both themes',
    );

    await page.getByRole('button', { name: /^Account menu for / }).click();
    await page.getByRole('menuitem', { name: 'Log out', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Student login', level: 1 }),
    ).toBeVisible();
    await page.goto(`${stack.frontendBaseUrl}/teacher/login`);
    await page
      .getByLabel('Email', { exact: true })
      .fill('teacher.one@example.com');
    await page.getByLabel('Password', { exact: true }).fill('Password@12345');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'My teaching', exact: true }),
    ).toBeVisible();
    await noOverflow();
    await capture('teacher-dashboard');
    checks.push('Real teacher sign-in and teaching dashboard');
    await checkRoutes([
      ['/teacher/dashboard', 'My teaching', 'teacher-dashboard'],
      [
        '/teacher/dashboard/batches/' + fixture.batchId,
        batchName,
        'batch-detail',
      ],
      ['/teacher/analytics', 'Learning overview', 'teacher-analytics'],
      ['/teacher/profile', 'Teaching profile', 'teacher-profile-editor'],
      ['/teacher/live-settings', 'Class settings', 'teacher-settings'],
    ], true);
    await page.setViewportSize({ width: 820, height: 550 });
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const bell = page.getByRole('button', { name: /^Notifications(?:,|$)/ });
      await bell.click();
      const notifications = page.getByRole('dialog', { name: 'Notifications', exact: true });
      await expect(notifications).toBeVisible();
      await notifications.getByRole('button', { name: 'Close notifications', exact: true }).press('Escape');
      await expect(bell).toBeFocused();
      const avatar = page.getByRole('button', { name: /^Account menu for / });
      await avatar.click();
      const header = page.locator('sfu-header .workspace-bar');
      expect
        .soft(
          await header.evaluate(
            (element) => element.getBoundingClientRect().bottom <= innerHeight,
          ),
          `Expanded landscape menu fits in ${theme} mode`,
        )
        .toBe(true);
      const signOut = page.getByRole('menuitem', {
        name: 'Log out',
        exact: true,
      });
      await signOut.scrollIntoViewIfNeeded();
      await expect(signOut).toBeInViewport({ ratio: 1 });
      if (testInfo.project.name === 'chromium') {
        await page.screenshot({
          path: path.join(evidence, `teacher-menu-landscape-${theme}.png`),
          animations: 'disabled',
        });
      }
      await signOut.press('Escape');
      await expect(avatar).toBeFocused();
    }
    await page.setViewportSize({ width: 1440, height: 1050 });
    checks.push(
      'Teacher workspace and mobile notification panels fit the shared layout',
    );
    await page.getByRole('button', { name: /^Account menu for / }).click();
    await page.getByRole('menuitem', { name: 'Log out', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Teacher login', level: 1 }),
    ).toBeVisible();

    await page.goto(`${stack.frontendBaseUrl}/register`);
    await expect(page.getByLabel('Your name')).toHaveValue('');
    await expect(page.getByLabel('Email address')).toHaveValue('');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    await noOverflow();
    await capture('register-desktop');
    checks.push('Account creation has no prefilled demo identity or password');

    await checkRoutes([
      ['/', 'Make sense of it. With the right teacher.', 'home'],
      [teacherProfilePath, 'Avery Morgan', 'public-teacher-profile'],
      ['/teachers?q=English', 'Find a teacher', 'teacher-directory'],
      ['/booking', 'Find your next lesson.', 'booking'],
      ['/student/login', 'Student login', 'student-login'],
      ['/register', 'Create your account', 'register'],
      ['/about', 'Good teaching makes room for your questions.', 'about'],
      ['/contact-us', 'Tell us what you need help with.', 'contact'],
      ['/faq', 'Questions before and after your first lesson.', 'faq'],
      ['/help', 'Find your next step.', 'help'],
      ['/terms', 'Terms and conditions', 'terms'],
      ['/privacy-policy', 'Privacy policy', 'privacy'],
      ['/refund-policy', 'Cancellations and refunds', 'refund'],
    ]);
    await page.goto(stack.frontendBaseUrl);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: /dark/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await noOverflow();
    await capture('home-dark');
    await page.getByRole('button', { name: /light/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(stack.frontendBaseUrl);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await noOverflow();
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await expect(
        page.getByRole('navigation', { name: 'Primary' }),
      ).toBeVisible();
      await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('link')
        .first()
        .focus();
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('button', { name: 'Menu', exact: true }),
      ).toBeFocused();
      await expect(
        page.getByRole('navigation', { name: 'Primary' }),
      ).not.toBeVisible();
      if (width === 390) {
        await capture('home-mobile');
        await page.screenshot({
          path: path.join(evidence, 'home-mobile-preview.png'),
        });
      }
      await page.goto(`${stack.frontendBaseUrl}/teachers?q=English`);
      await expect(
        page.getByRole('heading', { name: 'Avery Morgan', exact: true }),
      ).toBeVisible();
      await noOverflow();
      if (width === 390) await capture('teachers-mobile');
      await page.goto(`${stack.frontendBaseUrl}/student/login`);
      await noOverflow();
      await page.goto(`${stack.frontendBaseUrl}/register`);
      await noOverflow();
    }
    checks.push(
      'Light/dark themes and 768/390/320px layouts; accessible mobile menu',
    );
    // Exercise the production desktop renderer and its actual local proxy without
    // launching Electron. Authentication and class data still use the real backend.
    if (process.env.SFU_UI_DESKTOP_DIR) {
      const { startServer } = await import('../../apps/desktop/src/server.cjs');
      const desktopServer = await startServer({
        frontendDir: process.env.SFU_UI_DESKTOP_DIR,
        backendOrigin: stack.nodeAUrl,
        websiteOrigin: stack.frontendBaseUrl,
      });
      try {
        for (const role of ['teacher', 'student']) {
          const desktopContext = await browser.newContext({
            viewport: { width: 1280, height: 900 },
            colorScheme: 'light',
          });
          const desktopPage = await desktopContext.newPage();
          desktopPage.on('pageerror', (error) => errors.push(error.message));
          try {
            await desktopPage.goto(desktopServer.origin);
            await expect(desktopPage).toHaveTitle('Sapiovian Classroom');
            await expect(desktopPage.locator('sfu-brand-logo')).toContainText(
              'Your curiosity. Their calling.',
            );
            for (const img of await desktopPage
              .locator('sfu-brand-logo img')
              .all())
              await img.evaluate((el: HTMLImageElement) => el.decode());
            if (role === 'teacher')
              await desktopPage.screenshot({
                path: path.join(evidence, 'desktop-login.png'),
              });
            await desktopPage
              .getByLabel('Email', { exact: true })
              .fill(`${role}.one@example.com`);
            await desktopPage
              .getByLabel('Password', { exact: true })
              .fill('Password@12345');
            await desktopPage
              .getByRole('button', { name: 'Sign in', exact: true })
              .click();
            await expect(
              desktopPage.getByRole('heading', {
                name: 'Upcoming classes',
                exact: true,
              }),
            ).toBeVisible();
            await expect(
              desktopPage
                .locator('header')
                .getByRole('img', { name: 'Sapiovian' }),
            ).toBeVisible();
            await desktopPage.screenshot({
              path: path.join(evidence, `desktop-${role}-upcoming.png`),
            });
            await desktopPage
              .getByRole('link', { name: 'Recordings', exact: true })
              .click();
            await expect(
              desktopPage.getByRole('heading', {
                name: 'Recordings',
                exact: true,
              }),
            ).toBeVisible();
            await desktopPage
              .getByRole('link', { name: 'Settings', exact: true })
              .click();
            await desktopPage
              .getByLabel('Appearance', { exact: true })
              .selectOption('dark');
            await expect(desktopPage.locator('html')).toHaveAttribute(
              'data-theme',
              'dark',
            );
            await expect(desktopPage.locator('.desktop-header')).toHaveCSS(
              'background-color',
              'rgb(23, 37, 31)',
            );
            await expect(
              desktopPage.locator('.desktop-header .wordmark'),
            ).toHaveCSS('filter', 'brightness(0) invert(1)');
            await desktopPage.screenshot({
              path: path.join(evidence, `desktop-${role}-dark.png`),
            });
            await desktopPage
              .getByRole('button', { name: 'Sign out', exact: true })
              .click();
            await expect(
              desktopPage.getByRole('heading', { name: 'Welcome back' }),
            ).toBeVisible();
            await expect(desktopPage.locator('.login-card')).toHaveCSS(
              'background-color',
              'rgb(23, 37, 31)',
            );
            if (role === 'teacher')
              await desktopPage.screenshot({
                path: path.join(evidence, 'desktop-login-dark.png'),
              });
          } finally {
            await desktopContext.close();
          }
        }
        checks.push(
          'Built desktop renderer: real teacher/student sign-in, shared branding, upcoming classes, recordings, dark settings and sign-out; Electron remained closed',
        );
      } finally {
        await desktopServer.close();
      }
    }
    expect(errors).toEqual([]);
    await writeFile(
      path.join(evidence, 'validation.json'),
      JSON.stringify(
        {
          backend: 'real NestJS, MongoDB, Redis; no HTTP mocks',
          checks,
          pageErrors: errors,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    await capture('failure').catch(() => undefined);
    await writeFile(path.join(evidence, 'failure-log.txt'), stack.getLogs());
    throw error;
  } finally {
    await context.close();
    await stack.stop();
  }
});
