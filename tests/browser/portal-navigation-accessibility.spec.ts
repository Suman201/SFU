import { test, expect, type BrowserContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('workspace headings and mobile menu focus remain available to keyboard users', async ({ browser, request }, info) => {
  test.setTimeout(180000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const folder = path.resolve('reports/portal-ui-fixes', info.project.name);
  await mkdir(folder, { recursive:true });
  const contexts: BrowserContext[] = [];
  try {
    const login = await request.post(stack.origin+'/api/v1/auth/login',{data:{email:stack.users.teacher.email,password:stack.password}});
    expect(login.ok()).toBe(true);
    const signedIn = await login.json();
    const token = (signedIn.data ?? signedIn).accessToken;
    for(const mode of ['light','dark'] as const) {
      const teacherContext = await browser.newContext({viewport:{width:390,height:1000},colorScheme:mode});contexts.push(teacherContext);
      await teacherContext.addInitScript(({mode,token})=>{localStorage.setItem('native-sfu-theme',mode);sessionStorage.setItem('native-sfu.auth.accessToken',token)},{mode,token});
      const teacher = await teacherContext.newPage();
      await teacher.goto(web.origin+'/teacher/analytics');
      await expect(teacher.getByRole('heading',{level:1,name:'Learning overview',exact:true})).toBeVisible();
      await expect(teacher.locator('.metric-grid')).toBeVisible();
      await expect(teacher.locator('html')).toHaveAttribute('data-theme',mode);
      const audit = await new AxeBuilder({page:teacher}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
      expect(audit.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
      await teacher.screenshot({path:path.join(folder,`analytics-heading-${mode}-390.png`),fullPage:true});
      const guestContext=await browser.newContext({viewport:{width:390,height:844},colorScheme:mode});contexts.push(guestContext);
      await guestContext.addInitScript(mode=>localStorage.setItem('native-sfu-theme',mode),mode);
      const guest=await guestContext.newPage();await guest.goto(web.origin);
      await guest.getByRole('searchbox',{name:'What would you like to learn?',exact:true}).focus();
      await guest.locator('sfu-header').getByRole('button',{name:'Menu',exact:true}).click();
      await expect(guest.locator('sfu-header').getByRole('button',{name:'Close',exact:true})).toBeFocused();
      await guest.keyboard.press('Escape');
      await expect(guest.locator('sfu-header').getByRole('button',{name:'Menu',exact:true})).toBeFocused();
      await expect(guest.getByRole('navigation',{name:'Primary',exact:true})).toBeHidden();
      await guest.screenshot({path:path.join(folder,`mobile-navigation-focus-${mode}-390.png`)});
      await teacherContext.close();await guestContext.close();
    }
  } finally {
    for(const context of contexts)await context.close().catch(()=>undefined);
    await web.stop();await stack.stop();
  }
});
