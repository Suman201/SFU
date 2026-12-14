import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
import { settlePresentation } from './helpers/settle-presentation';
import { selectAccountSection } from './helpers/settings-navigation';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('settings sections keep drafts, save classroom defaults and work by keyboard and on phones', async ({browser,request}, info) => {
  test.setTimeout(240000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin,path.resolve('apps/frontend/dist/frontend/browser'));
  let context: BrowserContext | undefined;
  const folder = path.resolve('reports/enterprise-ui',info.project.name); await mkdir(folder,{recursive:true});
  try {
    const login = await request.post(stack.origin+'/api/v1/auth/login',{data:{email:stack.users.teacher.email,password:stack.password}});
    expect(login.ok()).toBe(true); const body = await login.json();
    context = await browser.newContext({viewport:{width:1440,height:1000}});
    await context.addInitScript(token => {sessionStorage.setItem('native-sfu.auth.accessToken',token);localStorage.setItem('native-sfu-theme','light');},(body.data??body).accessToken);
    const page = await context.newPage(); const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.goto(web.origin+'/account/settings');
    await expect(page.getByLabel('Display name',{exact:true})).toBeVisible();
    const original = await page.getByLabel('Display name',{exact:true}).inputValue();
    await page.getByLabel('Display name',{exact:true}).fill('An unsaved name');
    await selectAccountSection(page,'preferences'); await selectAccountSection(page,'details');
    await expect(page.getByLabel('Display name',{exact:true})).toHaveValue('An unsaved name');
    await page.getByLabel('Display name',{exact:true}).fill(original);
    await page.locator('#account-tab-details').focus(); await page.keyboard.press('End');
    await expect(page.locator('#account-tab-devices')).toBeFocused(); await expect(page.locator('#account-panel-devices')).toBeVisible();
    await page.screenshot({path:path.join(folder,'account-devices-desktop.png'),fullPage:true});
    await page.goto(web.origin+'/teacher/live-settings');
    await expect(page.getByRole('heading',{name:'Class settings',exact:true})).toBeVisible();
    await expect(page.locator('.settings-panel')).toHaveCount(10);
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    const toggle=page.locator('.settings-panel:visible input[type=checkbox]').first(); const before=await toggle.isChecked();
    await toggle.setChecked(!before);
    const tabs=page.locator('sfu-section-navigation [role=tab]');
    for(let i=1;i<await tabs.count();i++){await tabs.nth(i).click();await expect(page.getByRole('tabpanel')).toHaveCount(1);}
    await tabs.first().click(); await expect(toggle).toBeChecked({checked:!before});
    await expect(page.getByRole('status')).toContainText('Unsaved changes');
    await page.getByRole('button',{name:'Save defaults',exact:true}).click();
    await expect(page.getByRole('status')).not.toContainText('Unsaved changes');
    await page.reload(); await expect(toggle).toBeChecked({checked:!before});
    await settlePresentation(page);await page.screenshot({path:path.join(folder,'classroom-defaults-desktop.png'),fullPage:true});
    await page.setViewportSize({width:390,height:1000});
    for (const value of ['1','3','9','0']) {
      await page.getByRole('combobox',{name:'Class settings section',exact:true}).selectOption(value);
      await expect(page.getByRole('tabpanel')).toHaveCount(1);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
    }
    await page.getByRole('button',{name:'Workspace controls',exact:true}).click();
    await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await settlePresentation(page);
    const audit=await new AxeBuilder({page}).include('.live-settings-shell').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
    expect(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);
    await page.screenshot({path:path.join(folder,'classroom-defaults-phone-dark.png'),fullPage:true});
    expect(errors).toEqual([]);
  } finally {await context?.close();await web.stop();await stack.stop();}
});
