import { settlePresentation as settle } from './helpers/settle-presentation';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { RESOURCE_INDEX } from '../../apps/frontend/src/app/features/content/resource-index';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
const { startBookingStack } = require('./helpers/booking-stack.cjs');


async function theme(page: Page, value: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') === value) return;
  const header = page.locator('sfu-header');
  const toggle = header.getByRole('button', { name: `Switch to ${value} mode`, exact: true });
  if (!await toggle.isVisible()) await header.getByRole('button', { name: 'Menu', exact: true }).click();
  await toggle.click();
  const close = header.getByRole('button', { name: 'Close', exact: true });
  if (await close.isVisible()) await close.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', value);
}

test('public guides, searchable FAQs and contact work with real CMS publication in both themes', async ({ browser, request }, info) => {
  test.setTimeout(360000);
  const stack = await startBookingStack();
  const web = await startBuiltUiTestServer(stack.origin, path.resolve('apps/frontend/dist/frontend/browser'));
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => localStorage.setItem('native-sfu-theme', 'light'));
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const folder = path.resolve('reports/product-usability/content', info.project.name);
  await mkdir(folder, { recursive: true });
  const open = async (route: string) => {
    await page.goto(web.origin + route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const cms = page.locator('sfu-public-cms-page main');
    if (await cms.count()) await expect(cms).toHaveAttribute('aria-busy', 'false');
    await settle(page);
  };
  try {
    for (const route of ['/', '/about', '/how-it-works', '/for-teachers', '/classroom', '/pricing', '/lesson-delivery', '/help', '/faq', '/contact-us', '/terms', '/privacy-policy', '/refund-policy', '/resources', ...RESOURCE_INDEX.map(item => '/resources/' + item.slug)]) {
      await open(route);
      await expect(page.locator('main')).not.toContainText(/Static fallback copy|published CMS|admin contact inbox|backend provider/i);
      if (['/terms', '/privacy-policy', '/refund-policy'].includes(route)) {
        await expect(page.getByRole('complementary', { name: 'Policy status', exact: true })).toContainText('Draft for review');
      }
      await expect(page.locator('head meta[name="description"]')).toHaveAttribute('content', /\S.{30}/);
      for (const mode of ['light', 'dark'] as const) {
        await page.setViewportSize({ width: mode === 'light' ? 1440 : 390, height: 1000 });
        await theme(page, mode); await settle(page);
        const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        expect(audit.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => ({ target: node.target, message: node.failureSummary })) })), route + ' ' + mode).toEqual([]);
        const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
        expect(width.content, route + ' ' + mode).toBeLessThanOrEqual(width.viewport + 1);
        const name = route === '/' ? 'home' : route.slice(1).replaceAll('/', '-');
        await page.screenshot({ path: path.join(folder, `${name}-${mode}.png`), fullPage: true, animations: 'disabled' });
      }
    }
    await open('/');
    for (const width of [1100, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 1000 }); await settle(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      const menu = page.locator('sfu-header').getByRole('button', { name: 'Menu', exact: true });
      if (!await menu.isVisible()) {
        const nav = await page.locator('sfu-header .primary-nav').boundingBox();
        const actions = await page.locator('sfu-header .header-actions').boundingBox();
        expect(nav!.x + nav!.width).toBeLessThanOrEqual(actions!.x);
      }
    }
    await page.getByRole('link', { name: 'Learn mathematics step by step', exact: true }).click();
    await expect(page).toHaveURL(/\/resources\/learning-mathematics-online$/);
    await expect(page).toHaveTitle('Learn mathematics step by step | Sapiovian');
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Worked example: 1/2 + 1/4', exact: true }).click();
    await expect(page).toHaveURL(/#worked-fractions$/);
    await expect(page.locator('#worked-fractions')).toContainText('2/4 + 1/4 = 3/4');
    await page.getByRole('link', { name: /All learning resources$/ }).click();
    await expect(page).toHaveURL(/\/resources$/);
    await page.getByRole('link', { name: 'Read: Write a teaching profile learners can assess', exact: true }).click();
    await expect(page).toHaveURL(/\/resources\/teacher-profile-guide$/);
    await expect(page).toHaveTitle('Write a teaching profile learners can assess | Sapiovian');
    await expect(page.locator('#profile-example')).toContainText('introductory algebra');
    await page.locator('sfu-footer').getByRole('link', { name: 'Teaching resources', exact: true }).click();
    await expect(page).toHaveURL(/\/resources#teaching-resources$/);
    await expect(page.locator('#teaching-resources')).toBeVisible();

    await page.setViewportSize({ width: 320, height: 850 });
    await open('/how-it-works');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const topic = page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: '3. Arrive ready to learn', exact: true });
    await topic.click(); await expect(page).toHaveURL(/#prepare$/);
    await expect.poll(() => page.locator('#prepare').evaluate(el => el.getBoundingClientRect().top)).toBeLessThan(200);

    await open('/faq');
    const search = page.getByRole('searchbox', { name: 'Search questions', exact: true });
    await expect(page.locator('main [role="status"]')).toHaveText('32 questions across all topics');
    await search.fill('after session');
    await expect(page.locator('main [role="status"]')).toContainText('1 question matching your search');
    const afterClass = page.locator('summary').filter({ hasText: 'Can I ask a question after the session ends?' });
    await afterClass.focus(); await page.keyboard.press('Enter');
    await expect(afterClass.locator('..')).toHaveAttribute('open', '');
    await expect(afterClass.locator('..')).toContainText('Ask the teacher');
    await search.fill('no-result-example');
    await expect(page.getByText('0 questions matching your search', { exact: true })).toBeVisible();
    await expect(page.getByText('Try another word, browse the')).toBeVisible();
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Bookings, prices and payments', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(page.locator('#booking-payments')).toBeVisible();

    await open('/classroom');
    await page.getByRole('link', { name: 'Troubleshoot classroom access', exact: true }).click();
    await expect(page).toHaveURL(/\/help#classroom-help$/);
    await expect(page.locator('#classroom-help')).toBeVisible();

    await open('/pricing');
    await page.getByRole('link', { name: 'Lesson delivery and access', exact: true }).click();
    await expect(page).toHaveURL(/\/lesson-delivery$/);
    await expect(page.locator('main')).toContainText('There is no physical shipment');
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Report a lesson that was not delivered as expected', exact: true }).click();
    await expect(page).toHaveURL(/#delivery-problem$/);
    await page.locator('#delivery-problem').getByRole('link', { name: 'Contact the team', exact: true }).click();
    await expect(page).toHaveURL(/\/contact-us#send-message$/);
    await expect(page.getByRole('heading', { name: 'Send us a message', exact: true })).toBeInViewport();
    await open('/privacy-policy');
    await page.getByRole('link', { name: 'Make a privacy request', exact: true }).click();
    await expect(page).toHaveURL(/\/contact-us#privacy-requests$/);
    await expect(page.locator('#privacy-requests')).toContainText('Privacy request');
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Make a complaint or request a further review', exact: true }).click();
    await expect(page.locator('#complaints')).toContainText('original reference');
    await page.getByRole('link', { name: 'Send a message', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Send us a message', exact: true })).toBeInViewport();
    await page.getByLabel('Name', { exact: true }).fill('Content acceptance learner');
    await page.getByLabel('Email', { exact: true }).fill('content-reader@example.test');
    await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Teaching on Sapiovian' });
    await page.getByLabel('Subject', { exact: true }).fill('Synthetic content acceptance');
    await page.getByLabel('Message', { exact: true }).fill('Synthetic test of the teacher inquiry category, stored only in the isolated acceptance database.');
    const submission = page.waitForResponse(response => response.url().endsWith('/contact/submissions') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    const sent = await submission; expect(sent.ok()).toBe(true);
    expect(sent.request().postDataJSON().category).toBe('teacher_interest');
    await expect(page.locator('main [role="status"]')).toContainText('Your message was received. Reference:');
    const stored = await stack.connection.db.collection('contact_submissions').findOne({ email: 'content-reader@example.test' });
    expect(stored?.category).toBe('teacher_interest');

    // The actual CMS draft/publication boundary must keep authored pages authoritative.
    const login = await request.post(stack.origin + '/api/v1/auth/login', { data: { email: stack.users.admin.email, password: stack.password } });
    expect(login.ok()).toBe(true); const auth = await login.json();
    const headers = { authorization: 'Bearer ' + (auth.data ?? auth).accessToken };
    const draftResponse = await request.post(stack.origin + '/api/v1/admin/cms/pages', { headers, data: {
      title: 'Published teaching guide', slug: 'how-it-works', pageType: 'page', audience: 'public', locale: 'en', summary: 'A custom guide published by the platform content team.', bodyMarkdown: 'The published guide takes precedence over the built-in guide.',
      sections: [{ type: 'link_list', title: 'Find a lesson', items: [{ title: 'Algebra teachers', label: 'Search algebra', url: '/teachers?q=algebra', body: 'A search link with query parameters.' }] }],
      seo: { metaTitle: 'Custom learning guide', metaDescription: 'Published editorial guidance about choosing a lesson on the platform.' },
    } });
    expect(draftResponse.ok()).toBe(true); const draftBody = await draftResponse.json(), draft = draftBody.data ?? draftBody;
    await open('/how-it-works');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('From finding a teacher to your next learning step.');
    const published = await request.post(stack.origin + '/api/v1/admin/cms/pages/' + draft.pageId + '/publish', { headers, data: { expectedRevision: draft.revision } });
    expect(published.ok()).toBe(true);
    await open('/how-it-works');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Published teaching guide');
    await expect(page).toHaveTitle('Custom learning guide | Sapiovian');
    await expect(page.locator('head meta[name="description"]')).toHaveAttribute('content', 'Published editorial guidance about choosing a lesson on the platform.');
    await expect(page.getByRole('heading', { name: '1. Choose a teacher and lesson' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Search algebra', exact: true }).click();
    await expect(page).toHaveURL(/\/teachers\?q=algebra$/);
    await expect(page).not.toHaveTitle('Custom learning guide | Sapiovian');
    const policyResponse = await request.post(stack.origin + '/api/v1/admin/cms/pages', { headers, data: {
      title: 'Reviewed privacy notice', slug: 'privacy-policy', pageType: 'legal', audience: 'public', locale: 'en',
      bodyMarkdown: 'Synthetic published policy content for the isolated acceptance database.',
    } });
    expect(policyResponse.ok()).toBe(true); const policyBody = await policyResponse.json(), policy = policyBody.data ?? policyBody;
    const policyPublished = await request.post(stack.origin + '/api/v1/admin/cms/pages/' + policy.pageId + '/publish', { headers, data: { expectedRevision: policy.revision } });
    expect(policyPublished.ok()).toBe(true);
    await open('/privacy-policy');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reviewed privacy notice');
    await expect(page.getByRole('complementary', { name: 'Policy status', exact: true })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Draft for review');
    await expect(page.locator('main')).not.toContainText('1. Information used by the service');
    expect(errors).toEqual([]);
  } finally {
    await context.close(); await web.stop(); await stack.stop();
  }
});
