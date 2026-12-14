import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { settlePresentation } from './helpers/settle-presentation';
import { startBuiltUiTestServer, startAdminTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

test('portal fixes preserve real notifications, lesson times and a consistent responsive theme', async ({ browser, request }, info) => {
  test.setTimeout(720000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const admin = await startAdminTestServer(stack.origin);
  const contexts: BrowserContext[] = [], errors: string[] = [];
  const folder = path.resolve('reports/portal-ui-fixes', info.project.name);
  await mkdir(folder, { recursive: true });
  const api = async (token: string, endpoint: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => {
    const r = await request.fetch(stack.origin + '/api/v1/' + endpoint, { method, headers: token ? { authorization: 'Bearer ' + token } : {}, data: body });
    expect(r.ok(), endpoint + ': ' + await r.text()).toBe(true);
    const json = await r.json(); return json.data ?? json;
  };
  const tokens: Record<string,string> = {};
  const capture = async (page: Page, name: string) => {
    await settlePresentation(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ' overflow').toBe(true);
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
    expect(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target:n.target, detail:n.failureSummary })) })), name).toEqual([]);
    await page.screenshot({ path:path.join(folder,name+'.png'), fullPage:true, animations:'disabled' });
  };
  try {
    for (const role of ['student','teacher','admin']) tokens[role] = (await api('', 'auth/login', {email:stack.users[role].email,password:stack.password})).accessToken;
    const offer = await api(tokens.teacher,'bookings/teacher/offers',{title:'Algebra practice lesson',description:'Synthetic UI regression fixture.',durationMinutes:30,amountMinor:0,currency:'EUR',active:true});
    const slot = await api(tokens.teacher,'bookings/teacher/slots',{offerId:offer.id,startsAt:new Date(Math.ceil((Date.now()+96*3600000)/300000)*300000).toISOString()});
    const order = await api(tokens.student,`bookings/slots/${slot.id}/reserve`,{requestId:randomUUID(),expectedTotalMinor:0,expectedOfferVersion:offer.version,billing:{name:'Synthetic learner',email:stack.users.student.email,address:'12 Test Street',countryCode:'GB',vatNumber:''}});
    const prior = await stack.connection.db.collection('class_sessions').findOne({_id:order.sessionId});
    const past = new Date(Date.now()-48*3600000);
    await stack.connection.db.collection('class_sessions').insertOne({...prior,_id:randomUUID(),sessionNumber:99,title:'Review fractions together',scheduledAt:past,startedAt:past,completedAt:new Date(+past+1800000),status:'completed'});
    await stack.connection.db.collection('class_notices').insertOne({_id:'portal-review-update',userId:stack.users.student.id,batchId:order.batchId,sessionId:order.sessionId,kind:'rescheduled',title:'Class rescheduled',body:'Open your calendar for the updated lesson time.',availableAt:new Date(),emailStatus:'sent'});
    for (const [width,mode] of [[1440,'light'],[390,'dark'],[1440,'dark'],[390,'light']] as const) {
      const suffix = `${mode}-${width}`;
      const open = async (role: string) => {
        if(tokens[role]) await api(tokens[role],'account/preferences',{theme:mode},'PATCH');
        const context = await browser.newContext({viewport:{width,height:1000},colorScheme:mode,timezoneId:'Asia/Kolkata'}); contexts.push(context);
        await context.addInitScript(({token,mode,role}) => {
          localStorage.setItem('native-sfu-theme',mode);
          if(token)sessionStorage.setItem(role==='admin'?'native-sfu.admin.auth.accessToken':'native-sfu.auth.accessToken',token);
        },{token:tokens[role],mode,role});
        const page=await context.newPage(); page.on('pageerror',e=>errors.push(e.message)); return page;
      };
      const student=await open('student');
      await student.goto(web.origin+'/student/dashboard');
      const bell=student.getByRole('button',{name:/^Notifications/});
      await expect(bell).toBeVisible();
      await bell.click();
      const drawer=student.getByRole('dialog',{name:'Notifications',exact:true});
      await expect(drawer.getByText('Class rescheduled',{exact:true})).toBeVisible();
      await expect(drawer.getByText('Booking confirmed',{exact:true})).toBeVisible();
      await expect(drawer).not.toContainText('Make your profile your own');
      await expect(drawer.locator('.notification-content')).toHaveAttribute('aria-busy','false');
      if(await drawer.getByRole('button',{name:'Mark all read',exact:true}).isEnabled()) {
        await drawer.getByRole('button',{name:'Mark all read',exact:true}).click();
        await expect(bell).toHaveAttribute('aria-label','Notifications');
      }
      await capture(student,'notifications-'+suffix);
      await drawer.getByRole('button',{name:'Close notifications',exact:true}).click();
      await student.reload(); await expect(bell).toHaveAttribute('aria-label','Notifications');
      await student.goto(web.origin+'/student/progress');
      await expect(student.getByRole('heading',{name:'Suggested focus',exact:true})).toBeVisible();
      const focus=await student.locator('.progress-focus').boundingBox(), summary=await student.locator('.metric-grid').boundingBox();
      expect(focus!.y).toBeLessThan(summary!.y);
      if(width===390) {
        const first=await student.locator('.metric-card').nth(0).boundingBox(),second=await student.locator('.metric-card').nth(1).boundingBox();
        expect(first!.y).toBeCloseTo(second!.y,0); expect(second!.x).toBeGreaterThan(first!.x);
      }
      await expect(student.getByRole('link',{name:'View class history',exact:true})).toHaveAttribute('href','/student/classes/completed');
      if(width===390) {
        const activity=student.locator('.quiet-metrics');
        await expect(activity.locator('dd').first()).toBeHidden();
        await activity.locator('summary').click();
        await expect(activity.getByText('Assignments',{exact:true})).toBeVisible();
        await activity.locator('summary').click();
      }
      await capture(student,'progress-'+suffix);
      await student.goto(web.origin+'/desktop/settings');
      const report=student.locator('.report-card');
      await expect(report.getByLabel('What happened?')).toBeHidden();
      await capture(student,'desktop-settings-'+suffix);
      await report.locator('summary').press('Enter');
      await report.getByLabel('What happened?').fill('Test audio report');
      await report.locator('summary').click();
      await report.locator('summary').click();
      await expect(report.getByLabel('What happened?')).toHaveValue('Test audio report');
      const downloaded=student.waitForEvent('download');
      await report.getByRole('button',{name:'Save problem report'}).click();
      expect((await downloaded).suggestedFilename()).toBe('classroom-problem-report.json');
      const teacher=await open('teacher'); await teacher.goto(web.origin+'/teacher/dashboard');
      await expect(teacher.locator('.data-table tbody tr').first()).toContainText('Algebra practice lesson');
      await expect(teacher.locator('.data-table tbody tr').first()).toContainText(/GMT\+5:30|IST/);
      await expect(teacher.locator('.schedule-summary').first()).toHaveText('');
      await expect(teacher.getByRole('button',{name:'Create a class group',exact:true})).toHaveCount(1);
      await expect(teacher.locator('.teaching-focus time')).toContainText(/GMT\+5:30|IST/);
      await capture(teacher,'teacher-dashboard-'+suffix);
      const operator=await open('admin');await operator.goto(admin.origin+'/users');
      await expect(operator.getByRole('button',{name:'Apply',exact:true})).toBeVisible();
      const action=await operator.getByRole('button',{name:'Apply',exact:true}).evaluate(e=>getComputedStyle(e).backgroundColor);
      expect(action).toBe(mode==='dark'?'rgb(120, 201, 191)':'rgb(11, 121, 115)');
      await capture(operator,'admin-users-'+suffix);
      const row=operator.locator('tbody tr').filter({hasText:stack.users.student.email});
      const actions=row.getByRole('button',{name:/^Actions for/});
      await expect(row.getByRole('link',{name:'View',exact:true})).toBeVisible();
      await actions.press('Enter');
      const deactivate=row.getByRole('button',{name:'Deactivate',exact:true});
      await expect(deactivate).toBeInViewport();
      await deactivate.press('Enter');
      const confirm=operator.getByRole('dialog',{name:/Deactivate/});
      await confirm.getByRole('button',{name:'Cancel',exact:true}).press('Enter');
      await expect(actions).toBeFocused();
      const guest=await open('guest');
      for(const route of ['/','/teachers','/about','/contact-us','/student/login']) {
        await guest.goto(web.origin+route);
        await expect(guest.locator('.site-header sfu-brand-logo')).toBeVisible();
        expect(await guest.locator('.site-header').evaluate(e=>getComputedStyle(e).borderRadius)).toBe('0px');
        if(route==='/') {
          await expect(guest.locator('.teachers-section .teacher-card')).toHaveCount(2);
          await expect(guest.locator('.promotions-section')).toHaveCount(0);
          expect(await guest.locator('.teachers-section').evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('#lesson-experience')!)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
          await guest.evaluate(async()=>{for(let y=0;y<document.documentElement.scrollHeight;y+=500){scrollTo(0,y);await new Promise(r=>setTimeout(r,35))}scrollTo(0,0)});
        }
        await capture(guest,'public-'+(route==='/'?'home':route.slice(1).replaceAll('/','-'))+'-'+suffix);
      }
      for (const page of [student,teacher,operator,guest]) await page.context().close();
    }
    expect(errors).toEqual([]);
  } finally {
    for(const context of contexts)await context.close().catch(()=>undefined);
    await admin.stop();await web.stop();await stack.stop();
  }
});
