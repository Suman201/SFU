import { selectAccountSection } from './helpers/settings-navigation';
import { settlePresentation } from './helpers/settle-presentation';
import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
async function audit(page: Page, selector = 'main') {
  await settlePresentation(page);
  const result = await new AxeBuilder({ page }).include(selector).withTags(tags).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => ({ target: node.target, detail: node.failureSummary })) }))).toEqual([]);
}
async function namedZone(page: Page, query: string) {
  const field = page.getByRole('combobox', { name: 'Time zone', exact: true });
  await field.fill(query); await field.press('ArrowDown'); await field.press('Enter');
  await expect(field).toHaveValue(new RegExp('^' + query + ' —'));
}

test('profiles and regional preferences use readable names, preserve API values and work in both themes', async ({ browser, request }, info) => {
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const contexts: BrowserContext[] = [];
  const folder = path.resolve('reports/product-usability', info.project.name); await mkdir(folder, { recursive: true });
  const errors: string[] = [];
  const login = async (actor: 'student' | 'teacher') => {
    const response = await request.post(stack.origin + '/api/v1/auth/login', { data: { email: stack.users[actor].email, password: stack.password } });
    expect(response.ok()).toBe(true); const body = await response.json(); return (body.data ?? body).accessToken as string;
  };
  const open = async (actor: 'student' | 'teacher') => {
    const token = await login(actor);
    const context = await browser.newContext({ viewport: { width: 1366, height: 1000 } }); contexts.push(context);
    await context.addInitScript(access => { sessionStorage.setItem('native-sfu.auth.accessToken', access); localStorage.setItem('native-sfu-theme', 'light'); }, token);
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); return { page, token };
  };
  const review = async (page: Page, name: string) => {
    for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width: 1366, height: 1000 });
      const target = theme === 'dark' ? 'Switch to dark mode' : 'Switch to light mode';
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        const header = page.locator('sfu-header');
        const toggle = header.getByRole('button', { name: target, exact: true });
        if (!await toggle.isVisible()) await header.getByRole('button', { name: 'Menu', exact: true }).click();
        await toggle.click();
        const close = header.getByRole('button', { name: 'Close', exact: true });
        if (await close.isVisible()) await close.click();
      }
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await settlePresentation(page);
      for (const width of [1366, 390, 640]) {
        await page.setViewportSize({ width, height: 1000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        await audit(page);
        if (name === 'billing' && width === 390) {
          const totals = page.getByRole('region', { name: 'Payment totals table', exact: true });
          // Mobile financial records expose every amount without sideways scrolling.
          expect(await totals.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
          await expect(totals.getByRole('cell', { name: 'No payments yet.', exact: true })).toBeVisible();
        }
        if (width !== 640) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: path.join(folder, `${name}-${theme}-${width}.png`), fullPage: true, animations: 'disabled' });
        }
      }
    }
  };
  try {
    const { page: student, token } = await open('student');
    // Existing formatting preferences stay intact even when the site interface is English.
    const existing = await request.patch(stack.origin + '/api/v1/account/preferences', { headers: { authorization: 'Bearer ' + token }, data: { locale: 'fr-FR' } });
    expect(existing.ok()).toBe(true);
    await student.goto(web.origin + '/account/settings');
    await selectAccountSection(student, 'preferences');
    const format = student.getByRole('combobox', { name: 'Date and number format', exact: true });
    await expect(format).toHaveValue('fr-FR');
    await expect(format.locator('option:checked')).toContainText('French');
    await format.selectOption({ label: 'India (English)' });
    const preferences = student.waitForResponse(response => response.url().endsWith('/account/preferences') && response.request().method() === 'PATCH');
    await student.getByRole('button', { name: 'Save preferences', exact: true }).click();
    expect((await preferences).request().postDataJSON().locale).toBe('en-IN');
    await expect(student.getByRole('status')).toContainText('Preferences saved');
    await selectAccountSection(student, 'details');
    await namedZone(student, 'Paris');
    const details = student.waitForResponse(response => response.url().endsWith('/account/profile') && response.request().method() === 'PATCH');
    await student.getByRole('button', { name: 'Save account details', exact: true }).click();
    expect((await details).request().postDataJSON().timezone).toBe('Europe/Paris');
    await expect(student.getByRole('status')).toContainText('Account details saved');
    await review(student, 'account-settings');

    await student.goto(web.origin + '/account/billing');
    await student.getByRole('link', { name: 'Edit billing details', exact: true }).click();
    await expect(student.getByRole('combobox', { name: 'Billing country', exact: true })).toBeVisible();
    await student.getByLabel('Billing name', { exact: true }).fill('Regional Learner');
    await student.getByLabel('Billing address', { exact: true }).fill('12 Readable Street, London');
    const invalidSave: string[] = [];
    const track = (req: any) => { if (req.method() === 'PUT' && req.url().endsWith('/billing/profile')) invalidSave.push(req.url()); };
    student.on('request', track);
    await student.getByRole('button', { name: 'Save billing details', exact: true }).click();
    expect(await student.getByRole('combobox', { name: 'Billing country', exact: true }).evaluate((element: HTMLSelectElement) => element.validity.valueMissing)).toBe(true);
    expect(invalidSave).toEqual([]); student.off('request', track);
    await student.getByRole('combobox', { name: 'Billing country', exact: true }).selectOption({ label: 'United Kingdom' });
    const billing = student.waitForResponse(response => response.url().endsWith('/billing/profile') && response.request().method() === 'PUT');
    await student.getByRole('button', { name: 'Save billing details', exact: true }).click();
    expect((await billing).request().postDataJSON().countryCode).toBe('GB');
    await expect(student.getByRole('status')).toContainText('Billing details saved');
    await student.reload(); await student.getByRole('link', { name: 'Edit billing details', exact: true }).click(); await expect(student.getByRole('combobox', { name: 'Billing country', exact: true })).toHaveValue('GB');
    await review(student, 'billing');

    await student.goto(web.origin + '/student/profile');
    await student.getByRole('button', { name: 'Edit profile', exact: true }).click();
    await namedZone(student, 'Berlin');
    await student.getByRole('button', { name: 'Save profile', exact: true }).click();
    await expect(student.getByRole('status')).toContainText('Profile updated');
    await expect(student.locator('.detail-grid')).toContainText('Berlin');
    await student.getByRole('button', { name: 'Edit profile', exact: true }).click();
    await review(student, 'student-profile-editor');

    const { page: teacher } = await open('teacher');
    await teacher.goto(web.origin + '/teacher/profile');
    await expect(teacher.getByRole('heading', { name: 'Help learners get to know you', exact: true })).toBeVisible();
    await review(teacher, 'teacher-profile-editor');
    await teacher.getByRole('button', { name: 'Preferences', exact: true }).click();
    await teacher.getByRole('link', { name: 'Open account preferences', exact: true }).click();
    await teacher.getByRole('combobox', { name: 'Date and number format', exact: true }).selectOption({ label: 'Canada (English)' });
    await teacher.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(teacher.getByRole('status')).toContainText('Preferences saved');
    await review(teacher, 'teacher-preferences');
    await student.goto(web.origin + '/teachers/' + stack.users.teacher.id);
    await expect(student.getByRole('heading', { name: 'Avery Morgan', exact: true })).toBeVisible();
    await review(student, 'public-teacher-profile');
    await student.goto(web.origin + '/teachers');
    await expect(student.getByRole('heading', { level: 1 })).toContainText(/teacher/i);
    await review(student, 'teacher-directory');
    for (const page of [student, teacher]) await expect(page.getByText(/Backend-driven|enabled backend provider/)).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { for (const context of contexts) await context.close(); await web.stop(); await stack.stop(); }
});

test('native 200% Chromium zoom preserves account, profile, billing and whiteboard access', async ({ browserName, request }, info) => {
  test.skip(browserName !== 'chromium', 'Native browser zoom is exercised through Chromium settings; all engines receive the responsive checks above.');
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const directory = await mkdtemp('/tmp/sfu-usability-zoom-');
  const folder = path.resolve('reports/product-usability/native-zoom'); await mkdir(folder, { recursive: true });
  let context: BrowserContext | undefined;
  try {
    const response = await request.post(stack.origin + '/api/v1/auth/login', { data: { email: stack.users.student.email, password: stack.password } });
    expect(response.ok()).toBe(true); const body = await response.json(), token = (body.data ?? body).accessToken;
    context = await chromium.launchPersistentContext(directory, { channel: 'chromium', headless: true, viewport: null, args: ['--window-size=1280,1000'] });
    const page = context.pages()[0];
    // Use the browser's own zoom setting. CSS zoom and pinch scaling do not exercise this same layout behavior.
    await page.goto('chrome://settings/appearance');
    await page.locator('select').filter({ hasText: '200%' }).selectOption('2');
    await context.addInitScript(access => { if (location.protocol === 'http:') sessionStorage.setItem('native-sfu.auth.accessToken', access); }, token);
    for (const theme of ['light', 'dark']) {
      const saved = await request.patch(stack.origin + '/api/v1/account/preferences', { headers: { authorization: 'Bearer ' + token }, data: { theme } });
      expect(saved.ok()).toBe(true);
    for (const [route, name] of [['/account/settings', 'Account settings'], ['/account/billing', 'Billing centre'], ['/student/profile', 'student booking'], ['/whiteboard', '']]) {
      await page.goto(web.origin + route);
      if (name) await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
      else await expect(page.locator('canvas.whiteboard-canvas')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const zoom = await page.evaluate(() => ({ ratio: outerWidth / innerWidth, scale: visualViewport!.scale }));
      expect(zoom.ratio).toBeCloseTo(2, 1); expect(zoom.scale).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      if (route === '/account/settings') { await namedZone(page, 'Paris'); await page.getByRole('button', { name: 'Save account details', exact: true }).focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('status')).toContainText('Account details saved'); }
      if (route === '/whiteboard') {
        const tools = page.getByRole('button', { name: 'Board tools', exact: true }); await tools.focus(); await page.keyboard.press('Enter'); await expect(tools).toHaveAttribute('aria-expanded', 'true'); await page.keyboard.press('Enter');
        await page.getByRole('button',{name:'Shape options',exact:true}).click();
        const library=page.getByRole('dialog',{name:'Shape library',exact:true});
        await expect(library).toBeVisible(); const bounds=(await library.boundingBox())!;
        const viewport=await page.evaluate(() => ({width:innerWidth,height:innerHeight}));
        expect(bounds.x+bounds.width).toBeLessThanOrEqual(viewport.width+1); expect(bounds.y+bounds.height).toBeLessThanOrEqual(viewport.height+1);
        await library.getByRole('searchbox',{name:'Search shapes',exact:true}).fill('Circle');
        await library.getByRole('button',{name:'Circle',exact:true}).click();
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(folder, route.slice(1).replaceAll('/', '-') + '-' + theme + '-200-percent.png'), fullPage: true, animations: 'disabled' });
    }
    }
    await info.attach('Native zoom evidence', { body: folder, contentType: 'text/plain' });
  } finally { await context?.close(); await web.stop(); await stack.stop(); await rm(directory, { recursive: true, force: true }); }
});

test('searchable shape library and click-to-place geometry work with keyboard in both themes', async ({browser,request},info) => {
  const stack=await startBookingStack();
  const web=await startBuiltUiTestServer(stack.origin,path.resolve('apps/frontend/dist/frontend/browser'));
  const contexts:BrowserContext[]=[];
  const folder=path.resolve('reports/product-usability/shape-gallery',info.project.name); await mkdir(folder,{recursive:true});
  try {
    const response=await request.post(stack.origin+'/api/v1/auth/login',{data:{email:stack.users.teacher.email,password:stack.password}});
    expect(response.ok()).toBe(true); const body=await response.json(), token=(body.data??body).accessToken;
    for(const theme of ['light','dark']) {
      expect((await request.patch(stack.origin+'/api/v1/account/preferences',{headers:{authorization:'Bearer '+token},data:{theme}})).ok()).toBe(true);
      const context=await browser.newContext({viewport:{width:1366,height:1000}}); contexts.push(context);
      await context.addInitScript(access => sessionStorage.setItem('native-sfu.auth.accessToken',access),token);
      const page=await context.newPage(); await page.goto(web.origin+'/whiteboard');
      await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
      await expect.poll(async () => {
        const brightness=await page.locator('canvas.whiteboard-canvas').evaluate((element:HTMLCanvasElement) => {
          const pixel=element.getContext('2d')!.getImageData(5,5,1,1).data; return (pixel[0]!+pixel[1]!+pixel[2]!)/3;
        }); return theme === 'light' ? brightness>200 : brightness<80;
      }).toBe(true);
      const trigger=page.getByRole('button',{name:'Shape options',exact:true}); await trigger.focus(); await trigger.press('Enter');
      const library=page.getByRole('dialog',{name:'Shape library',exact:true}); await expect(library).toBeVisible();
      await expect(library.getByRole('group',{name:'Available shapes',exact:true}).getByRole('button')).toHaveCount(54);
      for(const width of [1366,390]) {
        await page.setViewportSize({width,height:1000});
        const bounds=(await library.boundingBox())!; expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x+bounds.width).toBeLessThanOrEqual(width+1);
        await audit(page,'.shape-library-panel');
        await page.screenshot({path:path.join(folder,`library-${theme}-${width}.png`),fullPage:true});
      }
      await library.getByRole('button',{name:'Brackets',exact:true}).click();
      const first=library.getByRole('button',{name:'Left square bracket',exact:true}); await first.focus(); await first.press('ArrowRight');
      await expect(library.getByRole('button',{name:'Right square bracket',exact:true})).toBeFocused();
      await page.keyboard.press('Escape'); await expect(trigger).toBeFocused();
      await trigger.press('Enter'); await library.getByRole('button',{name:'All',exact:true}).click();
      await library.getByRole('searchbox',{name:'Search shapes',exact:true}).fill('Circle');
      await library.getByRole('button',{name:'Circle',exact:true}).click();
      await expect(library).toBeHidden();
      await settlePresentation(page);
      const canvas=page.locator('canvas.whiteboard-canvas');
      await canvas.click({position:{x:65,y:65}});
      const properties=page.getByRole('region',{name:'Shape properties',exact:true}); await expect(properties).toContainText('Circle');
      const ink=await canvas.evaluate((element:HTMLCanvasElement) => {
        const ratio=element.width/element.clientWidth, pixel=element.getContext('2d')!.getImageData(Math.round(125*ratio),Math.round(65*ratio),1,1).data;
        return (pixel[0]!+pixel[1]!+pixel[2]!)/3;
      });
      expect(theme === 'dark' ? ink>150 : ink<120).toBe(true);

      await properties.getByRole('combobox',{name:'Shape border style',exact:true}).selectOption('dotted'); await audit(page,'.shape-properties');
      expect(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    }
  } finally { for(const context of contexts) await context.close(); await web.stop(); await stack.stop(); }
});
