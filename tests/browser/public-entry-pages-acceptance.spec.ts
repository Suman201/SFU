import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
import { settlePresentation } from './helpers/settle-presentation';
const { startBookingStack } = require('./helpers/booking-stack.cjs');

async function appearance(page: Page, mode: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') === mode) return;
  const header=page.locator('sfu-header'); const toggle=header.getByRole('button',{name:`Switch to ${mode} mode`,exact:true});
  if (!await toggle.isVisible()) await header.getByRole('button',{name:'Menu',exact:true}).click();
  await toggle.click(); const close=header.getByRole('button',{name:'Close',exact:true}); if(await close.isVisible()) await close.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',mode);
}

test('public entry pages explain the product and route a short contact form without losing enquiries', async ({browser,request},info)=>{
  test.setTimeout(300000);
  const stack=await startBookingStack();
  const web=await startBuiltUiTestServer(stack.origin,path.resolve('apps/frontend/dist/frontend/browser'));
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.addInitScript(()=>{if(!localStorage.getItem('native-sfu-theme'))localStorage.setItem('native-sfu-theme','light');});
  const page=await context.newPage();const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const folder=path.resolve('reports/product-usability/public-entry',info.project.name);await mkdir(folder,{recursive:true});
  const open=async(route:string)=>{await page.goto(web.origin+route);await expect(page.getByRole('heading',{level:1})).toBeVisible();if(await page.locator('.cms-page').count())await expect(page.locator('.cms-page')).toHaveAttribute('aria-busy','false');await settlePresentation(page);};
  async function api(token:string,endpoint:string,data:unknown){const response=await request.post(stack.origin+'/api/v1/'+endpoint,{headers:{authorization:'Bearer '+token},data});expect(response.ok(),endpoint+': '+await response.text()).toBe(true);const body=await response.json();return body.data??body;}
  try {
    const login=await api('','auth/login',{email:stack.users.teacher.email,password:stack.password});
    const offer=await api(login.accessToken,'bookings/teacher/offers',{title:'Work through algebra',description:'Synthetic public-page acceptance lesson.',amountMinor:2500,currency:'EUR',durationMinutes:30,active:true});
    await api(login.accessToken,'bookings/teacher/slots',{offerId:offer.id,startsAt:new Date(Math.ceil((Date.now()+96*3600000)/300000)*300000).toISOString()});
    await open('/');
    const teacher=page.locator('sfu-teacher-card').filter({has:page.locator(`[data-teacher-id="${stack.users.teacher.id}"]`)});
    await expect(teacher.locator('.lesson-summary')).toContainText('30 min');
    await expect(teacher.getByRole('link',{name:'View lesson',exact:true})).toHaveAttribute('href',new RegExp('/teachers/'+stack.users.teacher.id+'/book\\?offer='));
    await page.getByRole('searchbox',{name:'What would you like to learn?',exact:true}).fill('Algebra');
    await page.getByRole('button',{name:'Find a teacher',exact:true}).click();await expect(page).toHaveURL(/\/teachers\?q=Algebra$/);
    for(const route of ['/','/about','/contact-us']) {
      await open(route);
      for(const [width,mode] of [[1440,'light'],[390,'light'],[1440,'dark'],[390,'dark']] as const) {
        await page.setViewportSize({width,height:1000});await appearance(page,mode);await settlePresentation(page);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' '+width+' '+mode).toBe(true);
        if(route==='/contact-us')expect((await page.getByLabel('Name',{exact:true}).boundingBox())!.y).toBeLessThan(800);
        if(route==='/') await expect(page.locator('sfu-learning-journey')).toBeVisible();
        if(route==='/about') { const image=page.locator('main img[src$="sapiovian-classroom-v2.png"]'); await image.scrollIntoViewIfNeeded(); await expect.poll(()=>image.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true); await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'})); }
        const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
        expect(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)})),route+' '+width+' '+mode).toEqual([]);
        await page.screenshot({path:path.join(folder,`${route==='/'?'home':route.slice(1)}-${mode}-${width}.png`),fullPage:true,animations:'disabled'});
      }
    }
    await open('/contact-us');
    await page.getByRole('button',{name:'Send message',exact:true}).click();await expect(page.getByLabel('Name',{exact:true})).toBeFocused();
    await expect(page.getByText('Enter a valid email address.',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:/^Accounts & payments/}).click();await expect(page.getByLabel('Topic',{exact:true})).toHaveValue('support');
    await page.getByLabel('Name',{exact:true}).fill('Public page learner');await page.getByLabel('Email',{exact:true}).fill('public-entry@example.test');
    await page.getByLabel('Message',{exact:true}).fill('Please help me understand the status of my lesson booking.');
    let release!:()=>void;const pending=new Promise<void>(resolve=>release=resolve);
    await page.route('**/api/v1/contact/submissions',async route=>{await pending;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'Temporarily unavailable'})});});
    await page.getByRole('button',{name:'Send message',exact:true}).click();await expect(page.getByRole('button',{name:'Sending…',exact:true})).toBeDisabled();release();
    await expect(page.locator('#send-message').getByRole('alert')).toContainText('could not send');await expect(page.getByLabel('Message',{exact:true})).toHaveValue('Please help me understand the status of my lesson booking.');
    await page.unroute('**/api/v1/contact/submissions');const response=page.waitForResponse(r=>r.url().endsWith('/contact/submissions')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Send message',exact:true}).click();const sent=await response;expect(sent.ok()).toBe(true);expect(sent.request().postDataJSON()).toMatchObject({category:'support',subject:'Account or payment support'});
    await expect(page.getByRole('status')).toContainText('Your message was received. Reference:');
    expect(await stack.connection.db.collection('contact_submissions').countDocuments({email:'public-entry@example.test'})).toBe(1);
    await open('/contact-us#privacy-requests');await expect(page.locator('#privacy-requests')).toHaveAttribute('open','');
    await page.locator('#complaints > summary').click();await expect(page.locator('#complaints')).toHaveAttribute('open','');
    const admin=await api('','auth/login',{email:stack.users.admin.email,password:stack.password});
    const authored=await api(admin.accessToken,'admin/cms/pages',{title:'Published organization story',slug:'about',pageType:'page',audience:'public',locale:'en',summary:'An organization story supplied through the publication workflow.',bodyMarkdown:'This authored identity remains authoritative.',sections:[{type:'contact_info',title:'The people behind this project',body:'Approved editorial information in the isolated test fixture.'}]});
    await api(admin.accessToken,'admin/cms/pages/'+authored.pageId+'/publish',{});await open('/about');
    await expect(page.getByRole('heading',{name:'Published organization story',exact:true})).toBeVisible();await expect(page.getByText('This authored identity remains authoritative.',{exact:true})).toBeVisible();
    await expect(page.locator('#our-purpose')).toHaveCount(0);await expect(page.locator('.about-hero figure')).toHaveCount(0);
    expect(errors).toEqual([]);
  }finally{await context.close();await web.stop();await stack.stop();}
});
