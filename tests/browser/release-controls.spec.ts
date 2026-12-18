import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { RELEASE_KEYS, type ReleaseFeature } from '@native-sfu/contracts';
import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { Types } from 'mongoose';
import { startAdminTestServer, startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('release decisions are authorized, enforced, auditable and reversible', async ({ browser, request }, info) => {
  const stack = await startBookingStack({
    oauth: { enabled: () => true, authorizationUrl: () => 'https://accounts.example.test/' }
  });
  const admin = await startAdminTestServer(stack.origin);
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const errors: string[] = [];
  const root = stack.origin + '/api/v1/';
  const read = async (url: string, token = '') => request.get(root + url, {
    headers: token ? { authorization: 'Bearer ' + token } : {}
  });
  const post = async (url: string, data: object, token = '') => request.post(root + url, {
    data, headers: token ? { authorization: 'Bearer ' + token } : {}
  });
  const login = async (key: string) => {
    const r = await post('auth/login', { email: stack.users[key].email, password: stack.password });
    expect(r.status()).toBe(200);
    const b = await r.json();
    return (b.data ?? b).accessToken as string;
  };
  const visit = async (token: string, width: number, theme: string) => {
    const context = await browser.newContext({ viewport: { width, height: 910 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(({ token, theme }) => {
      sessionStorage.setItem('native-sfu.admin.auth.accessToken', token);
      localStorage.setItem('native-sfu-theme', theme);
    }, { token, theme });
    await page.goto(admin.origin + '/releases');
    await expect(page.getByRole('heading', { name: 'Release controls' })).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(RELEASE_KEYS.length);
    return page;
  };
  const check = async (page: Page, name: string, audit = false) => {
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name).toBe(true);
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
    if (audit && info.project.name === 'chromium') {
      const result = await new AxeBuilder({ page }).include('sfu-admin-releases').analyze();
      expect(result.violations.filter(v => ['serious', 'critical'].includes(v.impact || ''))).toEqual([]);
    }
  };
  try {
    const db = stack.connection.db;
    await db.collection('users').updateOne({ _id: new Types.ObjectId(stack.users.other.id) }, { $set: { roles: ['ADMIN'] } });
    const token = await login('admin'), viewer = await login('other'), student = await login('student');
    const decision = { expectedRevision: 0, enabled: false, feature: 'studentRegistration', reason: 'Limit access during preview' };
    expect((await read('admin/releases')).status()).toBe(401);
    expect((await read('admin/releases', student)).status()).toBe(403);
    expect((await post('admin/releases', decision, viewer)).status()).toBe(403);
    for (const invalid of [{ reason: '     ' }, { feature: 'unknown' }, { enabled: 'false' }, { expectedRevision: -1 }]) {
      expect((await post('admin/releases', { ...decision, ...invalid }, token)).status()).toBe(400);
    }
    const manager = await visit(token, 1440, 'light');
    await check(manager, 'features', true);
    const search = manager.getByRole('searchbox', { name: 'Search features' });
    await search.fill('student registration');
    await expect(manager.locator('table tbody tr')).toHaveCount(1);
    const pause = manager.getByRole('button', { name: 'Pause Student registration' });
    await pause.click();
    await expect(manager.getByRole('button', { name: 'Pause feature' })).toBeDisabled();
    await manager.keyboard.press('Escape');
    await expect(manager.getByRole('dialog')).toHaveCount(0);
    await pause.click();
    const reason = manager.getByLabel('Reason for this change');
    await reason.fill(decision.reason);
    await check(manager, 'review', true);
    await manager.getByRole('button', { name: 'Pause feature' }).click();
    await expect(manager.getByText(/Saved as revision 1/)).toBeVisible();
    expect((await post('admin/releases', decision, token)).status()).toBe(409);
    expect((await post('auth/register', {})).status()).toBe(503);
    expect(await login('student')).toBeTruthy();
    const state = await (await read('releases')).json();
    expect(state.data ?? state).toEqual({ paused: ['studentRegistration'], revision: 1 });
    const visitor = await browser.newPage();
    await visitor.goto(web.origin + '/register');
    await expect(visitor.getByRole('heading', { name: /Student registration is temporarily paused/ })).toBeVisible();
    await expect(visitor.locator('a[href="/register"]')).toHaveCount(0);
    await visitor.close();
    const staff = await visit(viewer, 390, 'dark');
    await expect(staff.getByText('View only')).toBeVisible();
    await expect(staff.getByRole('button', { name: /^(Pause |Allow |Undo last)/ })).toHaveCount(0);
    await check(staff, 'staff-mobile', true);
    await staff.setViewportSize({width:320, height:760});
    await check(staff, 'compact');
    await staff.context().close();
    await manager.getByRole('button', { name: 'Change history' }).click();
    await expect(manager.getByText(decision.reason)).toBeVisible();
    await manager.getByRole('button', { name: 'Undo last change' }).click();
    await reason.fill('Reopen student sign-up after review');
    await manager.getByRole('button', { name: 'Allow feature' }).click();
    await expect(manager.getByText('Reversed revision 1')).toBeVisible();
    await check(manager, 'history');
    await manager.setViewportSize({width:390,height:844});
    await manager.getByRole('button', { name: 'Features' }).click();
    await manager.getByRole('combobox', {name:'Filter features'}).selectOption('paused');
    await expect(manager.getByText(/No features match/)).toBeVisible();
    await manager.getByRole('button', {name:'Clear filters'}).click();
    await check(manager,'manager-mobile');
    await manager.context().close();
    expect(await db.collection('audit_logs').countDocuments({ resourceType: 'release' })).toBe(2);
    expect(errors).toEqual([]);
    const race = await Promise.all(['recordings', 'desktopDownloads'].map(feature =>
      post('admin/releases', { ...decision, feature, expectedRevision: 2 }, token)));
    expect(race.map(r => r.status()).sort()).toEqual([201, 409]);
    const status = await (await read('admin/releases', token)).json();
    const current = status.data ?? status;
    let revision = current.revision;
    const set = async (feature: ReleaseFeature, enabled: boolean) => {
      const result = await post('admin/releases', { ...decision, feature, enabled, expectedRevision: revision }, token);
      expect(result.status(), feature + ' ' + result.status()).toBe(201);
      revision++;
    };
    // A named beta account is included even when outside the role percentage.
    const studentEmail = stack.users.student.email;
    const adminPage = await visit(token, 1440, 'light');
    const dialog = adminPage.locator('dialog[open]');
    const editRollout = adminPage.getByRole('button', { name: 'Configure rollout for Teacher discovery' });
    const save = async (label: string, note: string) => {
      await dialog.getByLabel('Reason for this change').fill(note);
      await dialog.getByRole('button', { name: label, exact: true }).click();
      await expect(adminPage.getByText('Saved as revision ' + (++revision) + '.', {exact:false})).toBeVisible();
    };
    const email = {email: studentEmail};
    expect((await post('admin/releases/account', email, viewer)).status()).toBe(403);
    expect((await post('admin/releases/account', email, student)).status()).toBe(403);
    await editRollout.click();
    await dialog.getByLabel('Audience').selectOption('teachers');
    await dialog.getByLabel('Rollout (%)').fill('25');
    await dialog.getByLabel('Beta account email').fill(studentEmail);
    await dialog.getByRole('button', { name: 'Add account' }).click();
    await expect(dialog.getByText(studentEmail, {exact:true})).toBeVisible();
    await dialog.getByLabel('Reason for this change').fill('Pilot discovery with teachers and invited learners');
    await expect(dialog.getByText('On save · 25% of teachers + beta accounts')).toBeVisible();
    await check(adminPage, 'rollout', true);
    await save('Save rollout', 'Pilot discovery with teachers and invited learners');
    const access = async (account = '') => {
      const response = await read('releases', account);
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(JSON.stringify(body)).not.toContain(studentEmail);
      expect(JSON.stringify(body)).not.toContain(stack.users.student.id);
      return (body.data ?? body).paused;
    };
    expect(await access()).toContain('teacherDiscovery');
    expect(await access(viewer)).toContain('teacherDiscovery');
    expect(await access(student)).not.toContain('teacherDiscovery');
    expect((await read('teachers')).status()).toBe(503);
    expect((await read('teachers', student)).status()).toBe(200);
    expect((await read('teachers', viewer)).status()).toBe(503);
    const staffRules = await (await read('admin/releases', viewer)).text();
    expect(staffRules).not.toContain(studentEmail);
    expect(staffRules).not.toContain(stack.users.student.id);
    if (info.project.name === 'chromium') {
      const beta = await browser.newPage();
      await beta.addInitScript(token => sessionStorage.setItem('native-sfu.auth.accessToken', token), student);
      await beta.goto(web.origin + '/teachers');
      await expect(beta.locator('sfu-teacher-card').first()).toBeVisible();
      await beta.close();
      const anonymous = await browser.newPage();
      await anonymous.goto(web.origin + '/teachers');
      await expect(anonymous.locator('sfu-release-paused')).toBeVisible();
      await anonymous.close();
      const scoped = await (await read('teachers/sitemap', student)).json();
      expect((scoped.data ?? scoped).ids).toEqual([]);
      const auditRows = await db.collection('audit_logs').find({resourceType:'release'}).toArray();
      expect(JSON.stringify(auditRows)).not.toContain(stack.users.student.id);
    }
    await adminPage.getByRole('button', {name:'Check access'}).click();
    await dialog.getByLabel('Account email').fill(studentEmail);
    await dialog.getByRole('button', {name:'Check account'}).click();
    await expect(dialog.locator('dl div').filter({hasText: 'Teacher discovery'})).toContainText('Included');
    await check(adminPage, 'access', true);
    await dialog.getByRole('button', {name:'Close'}).click();
    await editRollout.click();
    await dialog.getByLabel('Schedule', {exact:true}).check();
    const asLocal = (offset: number) => {
      const value = new Date(Date.now() + offset * 3600000);
      return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    };
    await dialog.locator('input[name=start]').fill(asLocal(24));
    await dialog.locator('input[name=end]').fill(asLocal(23));
    await expect(dialog.getByText('Choose an end time after the start.')).toBeVisible();
    await dialog.locator('input[name=end]').fill(asLocal(48));
    await dialog.getByLabel('Rollout (%)').fill('60');
    await dialog.locator('.sfu-date-input__trigger').first().click();
    await expect(dialog.locator('.sfu-date-dialog')).toBeVisible();
    await adminPage.keyboard.press('Escape');
    await expect(dialog.locator('.sfu-date-dialog')).toHaveCount(0);
    await dialog.getByLabel('Reason for this change').fill('Extend the teacher pilot for one day');
    await check(adminPage, 'schedule', true);
    await save('Save schedule', 'Extend the teacher pilot for one day');
    await adminPage.getByRole('combobox', {name:'Filter features'}).selectOption('scheduled');
    await expect(adminPage.locator('table tbody tr')).toHaveCount(1);
    await check(adminPage, 'planned');
    await adminPage.setViewportSize({width:390, height:844});
    await editRollout.click();
    await expect(dialog.getByRole('button', {name:'Save schedule'})).toBeInViewport();
    await check(adminPage, 'rollout-mobile');
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await adminPage.setViewportSize({width:320, height:640});
    await expect(dialog.getByRole('button', {name:'Save schedule'})).toBeInViewport();
    await check(adminPage, 'rollout-compact');
    expect(await dialog.locator('.dialog-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await dialog.getByRole('button', {name:'Cancel schedule'}).click();
    await save('Confirm cancellation', 'Continue the existing pilot');
    await adminPage.getByRole('button', {name:'Undo last change'}).click();
    await save('Allow feature', 'Restore the planned pilot');
    await expect(adminPage.locator('table tbody tr')).toContainText('60%');
    await adminPage.context().close();
    const submit = async (feature: ReleaseFeature, options: object, code = 201) => {
      const response = await post('admin/releases', {...decision, enabled:true, expectedRevision:revision, feature, ...options}, token);
      expect(response.status(), await response.text().then(t => t.slice(0,160))).toBe(code);
      if (code === 201) revision++;
    };
    await submit('teacherDiscovery', {audience:'everyone', betaIds:[], percentage:100});
    expect(errors).toEqual([]);
    if (info.project.name !== 'chromium') return;
    const teacher = await login('teacher');
    const created = async (url: string, body: object, account: string) => {
      const r = await post(url, body, account);
      expect(r.status(), url + ' ' + (await r.text()).slice(0, 120)).toBe(201);
      const result = await r.json();
      return result.data ?? result;
    };
    const service = (file: string, name: string) => stack.app.get(require('../../apps/backend/dist/' + file + '.js')[name]);
    for (const options of [{audience:'students'}, {percentage:0}, {betaIds:null}, {audience:'other'},
      {startsAt:'yesterday'}, {dependencies:['unknown']}, {audience:'beta',betaIds:[new Types.ObjectId().toString()]}])
      await submit('studentRegistration', options, 400);
    await submit('whiteboard', {audience:'teachers'});
    const board = service('release-controls/release-controls.service', 'ReleaseControls');
    const owner = {id:stack.users.teacher.id, roles:['TEACHER']};
    const pupil = {id:stack.users.student.id, roles:['STUDENT']};
    await board.requireBoard(owner);
    await expect(board.requireBoard(pupil)).rejects.toThrow(/temporarily paused/i);
    await board.requireBoard(owner);
    const signed = await browser.newPage();
    await signed.addInitScript(token => sessionStorage.setItem('native-sfu.auth.accessToken', token), student);
    await signed.goto(web.origin + '/whiteboard');
    await expect(signed.locator('sfu-release-paused')).toBeVisible();
    await signed.close();
    expect(await access(student)).toContain('whiteboardAI');
    expect(await access(teacher)).not.toContain('whiteboardAI');
    await submit('currencies', {dependencies:['whiteboardAI']});
    expect(await access(student)).toContain('currencies');
    expect((await read('currencies/quote', student)).status()).toBe(503);
    await submit('whiteboard', {dependencies:['currencies']}, 400);
    await submit('currencies', {dependencies:[]});
    await submit('whiteboard', {audience:'everyone'});
    await submit('bookings', {audience:'students',percentage:50});
    const first = await access(student);
    expect(await access(student)).toEqual(first);
    expect((await read('bookings/configuration', teacher)).status()).toBe(200);
    const booking = await (await read('bookings/configuration', teacher)).json();
    expect((booking.data ?? booking).enabled).toBe(false);
    await submit('bookings', {audience:'everyone',percentage:100});
    // Cross real start and end boundaries while the operator is offline, without another database write.
    const scheduledStart = Date.now() + 3500;
    const scheduledEnd = scheduledStart + 8500;
    await submit('currencies', {enabled:false, startsAt:new Date(scheduledStart).toISOString(), endsAt:new Date(scheduledEnd).toISOString()});
    await expect.poll(() => access(student), {timeout:16000, intervals:[150,300,600]}).toContain('currencies');
    expect((await read('currencies/quote', student)).status()).toBe(503);
    await expect.poll(() => access(student), {timeout:18000, intervals:[300,600,900]}).not.toContain('currencies');
    expect((await board.snapshot()).revision).toBe(revision);
    const audit = service('audit-logs/audit-logs.service', 'AuditLogsService');
    const releases = service('release-controls/release-controls.service', 'ReleaseControls');
    // Fail the audit enqueue after the database insert. No unaudited decision may become visible.
    Object.defineProperty(audit, 'pending', { configurable: true, value: {
      insertOne: async () => { throw new Error('Simulated audit outage'); },
    } });
    try {
      const result = await post('admin/releases', { ...decision, expectedRevision: revision }, token);
      expect(result.status()).toBe(500);
      expect((await releases.snapshot()).revision).toBe(revision);
      expect((await releases.snapshot()).paused).not.toContain('studentRegistration');
    } finally {
      delete audit.pending;
    }
    await releases.requireBoard();
    await set('whiteboard', false);
    await expect(releases.requireBoard()).rejects.toThrow(/temporarily paused/i);
    await set('whiteboard', true);
    await releases.requireBoard();
    const providers = async () => {
      const values = await (await read('auth/social/providers')).json();
      return values.data ?? values;
    };
    expect(await providers()).toEqual({google: true, apple: true});
    await set('googleLogin', false);
    expect(await providers()).toEqual({google: false, apple: true});
    const start = { role: 'teacher', challenge: 'a'.repeat(64) };
    expect((await post('auth/social/google/start', start)).status()).toBe(503);
    expect((await post('auth/social/apple/start', start)).status()).toBe(200);
    await set('googleLogin', true);
    await set('whiteboardAI', false);
    expect((await post('class-sessions/example/whiteboard/studio/draft', {}, teacher)).status()).toBe(503);
    await set('whiteboardAI', true);
    const offer = await created('bookings/teacher/offers', {
      title: 'Lesson preparation', description: 'Work on algebra.', durationMinutes: 30,
      amountMinor: 5000, currency: 'EUR', active: true
    }, teacher);
    const time = Math.ceil((Date.now() + 72 * 3600000) / 300000) * 300000;
    const slot = async (offset: number) => created('bookings/teacher/slots',
      { offerId: offer.id, startsAt: new Date(time + offset * 3600000).toISOString() }, teacher);
    const input = () => ({
      requestId: randomUUID(), expectedTotalMinor: offer.price.amountMinor, expectedOfferVersion: offer.version,
      billing: { name: 'Student', email: stack.users.student.email, address: '123 Acceptance Street', countryCode: 'GB', vatNumber: '' },
      goal: 'Work on algebra.'
    });
    const held = await created('bookings/slots/' + (await slot(0)).id + '/reserve', input(), student);
    const orderPath = 'bookings/orders/' + held.id;
    await created(orderPath + '/checkout', {}, student);
    const another = await slot(1);
    await set('payments', false);
    expect((await post('bookings/slots/' + another.id + '/reserve', input(), student)).status()).toBe(503);
    for (const key of RELEASE_KEYS) if (key !== 'payments' && !current.paused.includes(key)) await set(key, false);

    // A checkout already opened must still settle and remain serviceable through a pause.
    await stack.bookings.verifyPayment(stack.gateway.pay(held.id));
    const paid = await (await read(orderPath, student)).json();
    const order = paid.data ?? paid;
    expect(order.status).toBe('confirmed');
    expect((await read(orderPath + '/invoice', student)).status()).toBe(200);
    expect((await post('class-sessions/' + order.sessionId + '/start', {batchId: order.batchId}, teacher)).status()).toBe(503);
    await created(orderPath + '/cancel', {requestId: randomUUID(), reason: 'I cannot attend this lesson.'}, student);
    await stack.worker.tick();
    const cancelled = await (await read(orderPath, student)).json();
    expect((cancelled.data ?? cancelled).refunds[0].status).toBe('succeeded');

    const blocked = [
      'auth/register', 'tutor-application/submit', 'recordings/start', 'class-sessions/example/recording/start',
      'class-sessions/example/whiteboard/checkpoints', 'class-sessions/example/whiteboard/studio/draft',
      'bookings/slots/example/reserve', 'bookings/batches/example/reserve', 'bookings/orders/example/checkout',
      'payments/checkout', 'teacher/earnings/payouts', 'teacher/earnings/payout-account/onboarding',
      'teacher/promotion-commerce/orders', 'teachers/me/promotions/request'
    ];
    for (const path of blocked) expect((await post(path, {}, teacher)).status(), path).toBe(503);
    expect((await read('teachers')).status()).toBe(503);
    expect((await read('currencies/quote')).status()).toBe(503);
    expect(await providers()).toEqual({google: false, apple: false});
    expect((await post('auth/social/apple/start', start)).status()).toBe(503);
    const manifest = await (await read('desktop/releases')).json();
    expect(manifest.data ?? manifest).toEqual({ available:false, downloads:[] });
    const listing = await (await read('teachers/sitemap')).json();
    expect((listing.data ?? listing).ids).toEqual([]);
    const payments = await (await read('bookings/configuration')).json();
    expect((payments.data ?? payments).enabled).toBe(false);
    expect((await read('bookings/orders', student)).status()).toBe(200);
    expect((await post('bookings/stripe/webhook', {})).status()).toBe(400);
    // Exercise server-rendered HTML and the external monitor while discovery is paused.
    const rootDir = path.resolve(process.env.SFU_FRONTEND_UI_DIST || 'apps/frontend/dist/frontend/browser');
    const rendered = await startBuiltUiTestServer(stack.origin, rootDir, 4582, 'http://127.0.0.1:4583');
    const renderer = spawn(process.execPath, [path.resolve(rootDir, '../server/server.mjs')], {
      env: { ...process.env, SEO_API_ORIGIN: stack.origin, SEO_SITE_ORIGIN: rendered.origin, SEO_PORT: '4583' },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    try {
      await expect.poll(() => request.get('http://127.0.0.1:4583/robots.txt', {timeout: 1000})
        .then(r => r.status(), () => 0)).toBe(200);
      const sitemap = await request.get(rendered.origin + '/sitemap.xml');
      expect(sitemap.status()).toBe(200);
      expect(await sitemap.text()).not.toMatch(/\/(teachers|subjects|locations)(\/|<)/);
      const report = await promisify(execFile)(process.execPath, ['scripts/seo-monitor.mjs'], {
        env: { ...process.env, SEO_MONITOR_URL: rendered.origin }, timeout: 80000
      }).then(result => result.stdout, error => {
        if (!error.stdout) throw error;
        return error.stdout as string;
      });
      await info.attach('paused-monitor.json', { body: report, contentType: 'application/json' });
      const results = JSON.parse(report);
      expect(results.failures).toEqual([]);
      for (const path of ['/teachers', '/subjects', '/locations'])
        expect(results.checked).toContainEqual({ path, status: 503 });
    } finally {
      if (renderer.exitCode === null && renderer.signalCode === null) {
        const exited = once(renderer, 'exit');
        renderer.kill('SIGTERM');
        await exited;
      }
      await rendered.stop();
    }
    const page = await browser.newPage();
    await page.goto(web.origin + '/');
    await expect(page.locator('sfu-header')).toBeVisible();
    await expect(page.locator('a[href="/teachers"], a[href="/register"], sfu-currency-selector, a[href="/download"], a[href="/whiteboard"]')).toHaveCount(0);
    for (const content of ['/how-it-works', '/classroom', '/download']) {
      await page.goto(web.origin + content);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('a[href="/register"], a[href="/teachers"], a[href="/whiteboard"]')).toHaveCount(0);
    }
    await page.goto(web.origin + '/whiteboard');
    await expect(page.locator('sfu-release-paused')).toBeVisible();
    await page.goto(web.origin + '/teachers');
    await expect(page.getByRole('heading', {name: /Teacher discovery is temporarily paused/})).toBeVisible();
    for (const key of RELEASE_KEYS) await set(key, true);
    await page.reload();
    await expect(page.locator('sfu-teacher-card').first()).toBeVisible();
    await page.close();
    const final = await (await read('releases')).json();
    expect(final.data ?? final).toEqual({ revision, paused: [] });

    await set('studentRegistration', false);
    await stack.restart();
    const persisted = await (await request.get(stack.origin + '/api/v1/releases')).json();
    expect(persisted.data ?? persisted).toEqual({revision, paused: ['studentRegistration']});
    expect((await request.post(stack.origin + '/api/v1/auth/register', {data: {}})).status()).toBe(503);
  } finally {
    await web.stop();
    await admin.stop();
    await stack.stop();
  }
});
