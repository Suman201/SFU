import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { startBuiltUiTestServer } from './helpers/admin-test-server';
import type { PublicTeacherListItem } from '@native-sfu/contracts';

// These UI fixtures are isolated from accounts, bookings and published CMS data.
const teachers = [
  { teacherId: 'example-maths', displayName: 'Example mathematics teacher', headline: 'Work through a question, one step at a time.', skills: ['Mathematics'], languages: ['English'] },
  { teacherId: 'example-language', displayName: 'Example language teacher', headline: 'Make room for everyday conversation.', skills: ['Languages'], languages: ['English', 'Hindi'] },
  { teacherId: 'example-coding', displayName: 'Example coding teacher', headline: 'Learn by tracing, trying and building.', skills: ['Coding'], languages: ['English'] },
].map(teacher => ({ ...teacher, activePublicBatchCount: 1, galleryCount: 0, demoClassCount: 0, promoted: false }));
let web: Awaited<ReturnType<typeof startBuiltUiTestServer>>;

test.beforeAll(async () => {
  web = await startBuiltUiTestServer('http://127.0.0.1:1', path.resolve(process.env['HOME_UI_DIST'] ?? 'apps/frontend/dist/frontend/browser'));
});
test.afterAll(async () => { await web?.stop(); });

async function fixtures(page: Page, options: { failTeachers?: boolean; emptyTeachers?: boolean; cms?: object; promotedTeachers?: PublicTeacherListItem[] } = {}) {
  await page.addInitScript(() => localStorage.setItem('native-sfu-theme', 'light'));
  let teacherRequests = 0;
  await page.route('**/api/v1/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    let data: unknown = {};
    let status = 200;
    if (pathname === '/api/v1/teachers') {
      teacherRequests++;
      if (options.failTeachers && teacherRequests === 1) { status = 503; data = { message: 'Fixture outage' }; }
      else {
        const items = options.emptyTeachers ? [] : [...(options.promotedTeachers ?? [{ ...teachers[0], teacherId: 'example-sponsored', promoted: true }]), ...teachers];
        data = { teachers: items, page: 1, limit: 12, total: items.length, totalPages: items.length ? 1 : 0 };
      }
    } else if (pathname === '/api/v1/bookings/previews') {
      data = [...teachers, ...(options.promotedTeachers ?? [])].map(teacher => ({ teacherId: teacher.teacherId, paymentsAvailable: true, nextLesson: { offerId: 'example-offer', title: 'Example lesson', durationMinutes: 30, price: { amountMinor: 2500, currency: 'INR' }, startsAt: '2027-01-12T10:00:00Z' } }));
    } else if (pathname === '/api/v1/cms/pages/home') {
      status = options.cms ? 200 : 404;
      data = options.cms ?? { message: 'Not published' };
    } else if (pathname.startsWith('/api/v1/cms/pages/')) {
      status = 404;
      data = { message: 'Not published' };
    } else if (pathname === '/api/v1/currencies') {
      data = { defaultCurrency: 'INR', snapshot: null };
    } else if (pathname === '/api/v1/teaching-catalog') {
      data = { categories: [], subjects: [], curricula: [] };
    } else if (pathname === '/api/v1/auth/refresh') {
      status = 401;
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
}

async function appearance(page: Page, mode: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') === mode) return;
  const header = page.locator('sfu-header');
  const toggle = header.getByRole('button', { name: `Switch to ${mode} mode`, exact: true });
  if (!await toggle.isVisible()) await header.getByRole('button', { name: 'Menu', exact: true }).click();
  await toggle.click();
  const close = header.getByRole('button', { name: 'Close', exact: true });
  if (await close.isVisible()) {
    await close.click();
    await expect(header.locator('.menu-toggle')).toHaveAttribute('aria-expanded', 'false');
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
}

// WebKit on macOS uses Option+Tab to include links in keyboard navigation.
async function tab(page: Page, backwards = false) {
  await page.keyboard.press(`${process.platform === 'darwin' && test.info().project.name === 'webkit' ? 'Alt+' : ''}${backwards ? 'Shift+' : ''}Tab`);
}

const examples = [
  { topic: 'A tricky concept', resource: 'learning-mathematics-online', expected: ['One half plus one quarter equals what?', 'Two quarters plus one quarter equals what?', 'One half plus one quarter equals three quarters'] },
  { topic: 'A conversation', resource: 'language-conversation-practice', expected: ['Give me', 'I’d like', 'Could I have'] },
  { topic: 'A new skill', resource: 'learning-coding-online', expected: ['console.log(count);', 'count += 1;', '0 1 2'] },
];

// Screenshot-only examples. These profiles are never written to the product database.
const spotlightTeachers: PublicTeacherListItem[] = [
  { displayName: 'Anika Rao', headline: 'Make the tricky parts of maths feel clear.', skills: ['Mathematics', 'Algebra'], languages: ['English', 'Hindi'] },
  { displayName: 'Daniel Okafor', headline: 'Find your voice, one conversation at a time.', skills: ['English', 'Conversation'], languages: ['English'] },
  { displayName: 'Sofia Marin', headline: 'Build the confidence to speak Spanish.', skills: ['Spanish', 'Languages'], languages: ['Spanish', 'English'] },
  { displayName: 'Ishaan Shah', headline: 'Think in code. Learn by making things.', skills: ['Coding', 'Python'], languages: ['English', 'Hindi'] },
  { displayName: 'Mei Tan', headline: 'Connect each science question to the world.', skills: ['Science', 'Physics'], languages: ['English', 'Mandarin'] },
  { displayName: 'A sixth paid profile', headline: 'This campaign is outside the five home slots.', skills: ['Music'], languages: ['English'] },
].map((teacher, index) => ({ ...teacher, ...(index < 2 ? { reviewSummary: { averageRating: index ? 4.9 : 4.8, reviewCount: index ? 1 : 124 } } : {}), teacherId: `spotlight-${index}`, activePublicBatchCount: 1, galleryCount: 0, demoClassCount: 0, promoted: true, promotionPlacement: 'marketplace_featured', promotionTracking: { token: `fixture-token-${index}`, campaignId: `fixture-campaign-${index}`, expiresAt: '2027-01-01T00:00:00Z' } }));

async function directoryCatalog(page: Page) {
  await page.route('**/api/v1/teaching-catalog', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: {
    categories: [{ id: 'academic', name: 'Academic learning' }, { id: 'languages', name: 'Languages' }],
    subjects: [{ id: 'maths', name: 'Mathematics', parentId: 'academic' }, { id: 'english', name: 'English', parentId: 'languages' }],
    languages: [{ id: 'english', name: 'English' }, { id: 'hindi', name: 'Hindi' }],
    levels: [{ id: 'primary', name: 'Primary school' }, { id: 'adult', name: 'Adult and professional learning' }], curricula: [],
  } }) }));
}

test('teacher directory reuses the home teacher card and keeps the reference filter panel accessible at every size', async ({ page }, info) => {
  test.setTimeout(120000);
  await fixtures(page, { promotedTeachers: spotlightTeachers.slice(0, 5) });
  await directoryCatalog(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(web.origin);
  const cardStyle = (element: Element) => {
    const style = getComputedStyle(element);
    return { background: style.background, blur: style.backdropFilter, padding: style.padding, radius: style.borderRadius, font: style.fontFamily };
  };
  const homeCard = await page.locator('.promotions-section .teacher-card').first().evaluate(cardStyle);
  await page.goto(web.origin + '/teachers');
  const directoryCards = page.locator('.teacher-grid sfu-teacher-card');
  await expect(directoryCards).toHaveCount(8);
  expect(await directoryCards.first().locator('.teacher-card').evaluate(cardStyle)).toEqual(homeCard);
  await expect(directoryCards.first()).toContainText('124 reviews');
  await expect(directoryCards.nth(2).locator('.spotlight-rating')).toHaveCount(0);
  await expect(directoryCards.first().getByRole('link', { name: 'View lesson', exact: true })).toHaveAttribute('href', '/teachers/spotlight-0/book?offer=example-offer');
  await expect(directoryCards.getByText(/Sponsored|Promoted/)).toHaveCount(0);
  const folder = path.resolve('reports/product-usability/teacher-directory/regression', info.project.name);
  await mkdir(folder, { recursive: true });
  for (const [width, height, mode] of [[1440,1000,'light'], [1440,1000,'dark'], [768,1024,'light'], [390,844,'light'], [390,844,'dark'], [320,740,'light'], [844,390,'dark']] as const) {
    await page.setViewportSize({ width, height });
    await appearance(page, mode);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(folder, `directory-${width}-${mode}.png`), animations: 'disabled' });
    const trigger = page.getByRole('button', { name: 'Filters', exact: true });
    await trigger.click();
    const panel = page.getByRole('dialog', { name: 'Filters', exact: true });
    await expect(panel).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(11);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 11);
    expect(bounds.y).toBeGreaterThanOrEqual(11);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height - 11);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const audit = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target), reason: item.nodes.map(node => node.failureSummary) })), `${width} ${mode}`).toEqual([]);
    await page.screenshot({ path: path.join(folder, `filters-${width}-${mode}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test('directory hover and focus feedback stays consistent without moving the layout', async ({ page }, info) => {
  await fixtures(page, { promotedTeachers: spotlightTeachers.slice(0, 2) });
  await directoryCatalog(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(web.origin + '/teachers');
  const folder = path.resolve('reports/product-usability/teacher-directory/interaction', info.project.name);
  await mkdir(folder, { recursive: true });
  for (const mode of ['light', 'dark'] as const) {
    await appearance(page, mode);
    const card = page.locator('.teacher-grid .teacher-card').first();
    await card.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    const border = await card.evaluate(element => getComputedStyle(element).borderColor);
    const before = (await card.boundingBox())!;
    await card.hover();
    await expect.poll(() => card.evaluate(element => getComputedStyle(element).borderColor)).not.toBe(border);
    expect(await card.boundingBox()).toEqual(before);
    expect(await card.evaluate(element => getComputedStyle(element).transform)).toBe('none');
    expect(await card.evaluate(element => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThanOrEqual(.001);
    await card.screenshot({ path: path.join(folder, `card-hover-${mode}.png`), animations: 'disabled' });
    await page.mouse.move(0, 0);
    await card.locator('.spotlight-profile').focus();
    await tab(page);
    await tab(page, true);
    await expect.poll(() => card.evaluate(element => getComputedStyle(element).borderColor)).not.toBe(border);
    expect(await card.locator('.spotlight-profile').evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none');
    await page.locator('.filter-trigger').click();
    const category = page.getByRole('combobox', { name: 'Category', exact: true });
    await category.fill('Academic');
    const option = page.getByRole('option', { name: 'Academic learning', exact: true });
    await option.hover();
    expect(await option.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none');
    expect(await option.evaluate(element => getComputedStyle(element).transform)).toBe('none');
    await page.screenshot({ path: path.join(folder, `dropdown-hover-${mode}.png`), animations: 'disabled' });
    await category.press('Escape');
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('dialog', { name: 'Filters', exact: true })).toBeVisible();
    await category.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Filters', exact: true })).toBeHidden();
  }
});

test('directory preserves context while filtering and uses motion only when requested by device preferences', async ({ page }) => {
  await fixtures(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    (window as Window & { teacherMotion: string[] }).teacherMotion = [];
    document.addEventListener('animationstart', event => {
      if (event.animationName.endsWith('teacher-card-in')) (window as Window & { teacherMotion: string[] }).teacherMotion.push(event.animationName);
    });
  });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/teachers?**', async route => {
    const query = new URL(route.request().url()).searchParams.get('q');
    if (!query) { await route.fallback(); return; }
    if (query === 'Algebra') await pending;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { teachers: [{ ...teachers[0], teacherId: 'filtered-' + query }], page: 1, totalPages: 1, total: 1, limit: 12 } }) });
  });
  await page.goto(web.origin + '/teachers');
  const grid = page.locator('.teacher-grid');
  await expect(grid.locator('sfu-teacher-card')).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => (window as Window & { teacherMotion: string[] }).teacherMotion.length)).toBeGreaterThan(0);
  await page.evaluate(() => { (window as Window & { teacherMotion: string[] }).teacherMotion = []; });
  const search = page.getByRole('searchbox', { name: 'Search teachers', exact: true });
  await search.fill('Algebra');
  await search.press('Enter');
  await expect(grid).toHaveAttribute('aria-busy', 'true');
  await expect(grid).toHaveAttribute('inert', '');
  await expect(grid.locator('sfu-teacher-card')).toHaveCount(4);
  await expect(grid.locator('.ui-skeleton')).toHaveCount(0);
  release();
  await expect(grid.locator('sfu-teacher-card')).toHaveCount(1);
  await expect(grid).toHaveAttribute('aria-busy', 'false');
  await expect(grid).not.toHaveAttribute('inert', '');
  await expect.poll(() => page.evaluate(() => (window as Window & { teacherMotion: string[] }).teacherMotion.length)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { (window as Window & { teacherMotion: string[] }).teacherMotion = []; });
  await search.fill('Geometry');
  await search.press('Enter');
  await expect(grid.locator('[data-teacher-id="filtered-Geometry"]')).toHaveCount(1);
  expect(await page.evaluate(() => (window as Window & { teacherMotion: string[] }).teacherMotion)).toEqual([]);
});

test('directory filters stage changes, apply URL queries and restore state through back navigation', async ({ page }) => {
  await fixtures(page, { promotedTeachers: spotlightTeachers.slice(0, 2) });
  await directoryCatalog(page);
  const requests: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/v1/teachers') requests.push(request.url()); });
  await page.goto(web.origin + '/teachers');
  const trigger = page.locator('.filter-trigger');
  const panel = page.getByRole('dialog', { name: 'Filters', exact: true });
  await trigger.click();
  await panel.getByText('Weekend', { exact: true }).click();
  await page.keyboard.press('Escape');
  await trigger.click();
  await expect(panel.getByRole('radio', { name: 'Any time', exact: true })).toBeChecked();
  await panel.getByText('Weekend', { exact: true }).click();
  await panel.getByRole('combobox', { name: 'Category', exact: true }).fill('Academic');
  await panel.getByRole('option', { name: 'Academic learning', exact: true }).click();
  await panel.getByRole('combobox', { name: 'Subject', exact: true }).click();
  await expect(panel.getByRole('listbox', { name: 'Subject choices', exact: true }).getByRole('option')).toHaveCount(2);
  await panel.getByRole('option', { name: 'Mathematics', exact: true }).click();
  await panel.getByRole('combobox', { name: 'Category', exact: true }).fill('Languages');
  await panel.getByRole('option', { name: 'Languages', exact: true }).click();
  await expect(panel.getByLabel('Subject', { exact: true })).toHaveValue('');
  await panel.getByRole('combobox', { name: 'Subject', exact: true }).fill('English');
  await panel.getByRole('option', { name: 'English', exact: true }).click();
  await panel.getByText('Adult and professional learning', { exact: true }).click();
  await panel.getByLabel('Specific skill', { exact: true }).fill('Conversation');
  expect(new URL(page.url()).search).toBe('');
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/availability=weekend/);
  await expect.poll(() => requests.some(value => new URL(value).searchParams.get('skill') === 'Conversation')).toBe(true);
  await expect(page.locator('.applied-filter')).toHaveCount(5);
  await expect(trigger.locator('.filter-count')).toContainText('5');
  await page.getByRole('button', { name: 'Remove filter: Weekend', exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('availability')).toBe(false);
  await page.goBack();
  await expect(page).toHaveURL(/availability=weekend/);
  await trigger.click();
  await expect(panel.getByRole('radio', { name: 'Weekend', exact: true })).toBeChecked();
  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(panel.getByRole('radio', { name: 'Any time', exact: true })).toBeChecked();
  await expect(page).toHaveURL(/availability=weekend/);
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect.poll(() => new URL(page.url()).search).toBe('');
  await page.getByRole('combobox', { name: 'Teaching language', exact: true }).fill('English');
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(page).toHaveURL(/languageId=english/);
  await page.getByRole('searchbox', { name: 'Search teachers', exact: true }).fill('Algebra');
  await page.getByRole('searchbox', { name: 'Search teachers', exact: true }).press('Enter');
  await expect(page).toHaveURL(/q=Algebra/);
  await expect(page).toHaveURL(/languageId=english/);
  await page.getByRole('button', { name: 'Clear all', exact: true }).click();
  await expect.poll(() => new URL(page.url()).search).toBe('');
  await trigger.click();
  await page.getByRole('heading', { name: 'Find a teacher', exact: true }).click();
  await expect(panel).toBeHidden();
});

test('home spotlight caps eligible paid profiles at five, keeps attribution and works in both themes', async ({ page }, info) => {
  test.setTimeout(120000);
  const events: Array<{ token: string; kind: string }> = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await fixtures(page, { promotedTeachers: [
    ...spotlightTeachers,
    { ...spotlightTeachers[0], teacherId: 'search-only', promotionPlacement: 'search_boost' },
    { ...spotlightTeachers[0], teacherId: 'badge-only', promotionPlacement: 'profile_badge' },
  ] });
  await page.route('**/api/v1/promotion-commerce/events', async route => {
    events.push(route.request().postDataJSON());
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { accepted: true } }) });
  });
  await page.route('**/api/v1/teachers/spotlight-0/profile', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ data: { ...spotlightTeachers[0], id: 'spotlight-0', bio: 'Fixture teacher profile.', credentials: [], education: [], experience: [], socialLinks: [], gallery: [], demoClasses: [], batches: [] } }),
  }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(web.origin);
  const section = page.getByRole('region', { name: 'Meet your next teacher.', exact: true });
  const cards = section.locator('.spotlight-card');
  const slider = section.locator('wts-slider');
  const root = slider.locator('[part="root"]');
  const profileLinks = cards.locator('.spotlight-profile');
  await expect(cards).toHaveCount(5);
  await expect(cards.locator('h3')).toHaveText(spotlightTeachers.slice(0, 5).map(teacher => teacher.displayName));
  await expect(section.getByText('Promoted', { exact: true })).toHaveCount(0);
  await expect(cards.first().locator('.spotlight-rating')).toContainText('4.8');
  await expect(cards.first().locator('.spotlight-rating')).toContainText('124 reviews');
  await expect(cards.nth(1).locator('.spotlight-rating')).toContainText('1 review');
  await expect(cards.nth(2).locator('.spotlight-rating')).toHaveCount(0);
  await expect(cards.locator('.paid-placement')).toHaveCount(5);
  await expect(section.locator('[data-teacher-id="spotlight-5"], [data-teacher-id="search-only"], [data-teacher-id="badge-only"]')).toHaveCount(0);
  await expect(page.locator('.teachers-section sfu-teacher-card')).toHaveCount(3);
  await expect(cards.first()).toContainText('₹25.00 INR');
  const folder = path.resolve('reports/product-usability/teacher-spotlight', info.project.name);
  await mkdir(folder, { recursive: true });
  for (const [width, height, mode] of [[1440,1000,'light'],[1440,1000,'dark'],[1024,768,'light'],[768,1024,'dark'],[390,844,'light'],[390,844,'dark'],[320,740,'light'],[844,390,'dark']] as const) {
    await page.setViewportSize({ width, height });
    await appearance(page, mode);
    await section.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} ${mode}`).toBe(width);
    const sectionBounds = (await section.boundingBox())!;
    expect(sectionBounds.x).toBe(0);
    expect(sectionBounds.width).toBe(width);
    expect((await cards.first().boundingBox())!.width).toBeGreaterThanOrEqual((width > 620 ? 320 : (width - 40) * .9) - 1);
    expect(await cards.first().evaluate(element => getComputedStyle(element).backdropFilter)).toContain('blur(20px)');
    await expect(root).toHaveAttribute('data-auto-size', 'true');
    await expect.poll(() => slider.evaluate(element => (element as HTMLElement & { controller: { pageCount: number } }).controller.pageCount)).toBeGreaterThan(1);
    {
      const last = cards.last();
      await root.focus();
      await page.keyboard.press('Home');
      await expect(section.getByRole('button', { name: 'Previous featured teachers', exact: true })).toBeDisabled();
      const pages = await slider.evaluate(element => (element as HTMLElement & { controller: { pageCount: number } }).controller.pageCount);
      for (let step = 1; step < pages; step++) {
        await section.getByRole('button', { name: 'Next featured teachers', exact: true }).click();
        await expect.poll(() => slider.evaluate(element => (element as HTMLElement & { controller: { currentIndex: number } }).controller.currentIndex)).toBe(step);
        if (step === pages - 1) await expect(section.getByRole('button', { name: 'Next featured teachers', exact: true })).toBeDisabled();
      }
      await expect(section.getByRole('button', { name: 'Next featured teachers', exact: true })).toBeDisabled();
      expect(await last.evaluate(element => element.getBoundingClientRect().right <= element.closest('wts-slider')!.shadowRoot!.querySelector('[part="viewport"]')!.getBoundingClientRect().right + 1)).toBe(true);
      await section.getByRole('button', { name: 'Previous featured teachers', exact: true }).click();
      await expect(section.getByRole('button', { name: 'Next featured teachers', exact: true })).toBeEnabled();
      await root.focus();
      await page.keyboard.press('Home');
      await profileLinks.first().focus();
      await tab(page);
      await tab(page, true);
      await expect(profileLinks.first()).toBeFocused();
      await expect(profileLinks.first()).toBeInViewport();
      expect(await profileLinks.first().evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none');
    }
    const audit = await new AxeBuilder({ page }).include('.promotions-section').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
    expect(audit.violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => ({ target: node.target, failure: node.failureSummary })) })), `${width} ${mode}`).toEqual([]);
    await page.evaluate(() => document.fonts.ready);
    await section.screenshot({ path: path.join(folder, `spotlight-${width}-${height}-${mode}.png`), animations: 'disabled' });
  }
  await root.focus();
  await page.keyboard.press('Home');
  await expect.poll(() => events.some(event => event.kind === 'impression' && event.token === 'fixture-token-0')).toBe(true);
  await profileLinks.first().focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/teachers\/spotlight-0$/);
  await expect.poll(() => events.some(event => event.kind === 'profile_click' && event.token === 'fixture-token-0')).toBe(true);
  expect(errors).toEqual([]);
});

test('home spotlight supports package drag, keyboard navigation and clean remounting', async ({ page }) => {
  await fixtures(page, { promotedTeachers: spotlightTeachers.slice(0, 5) });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(web.origin);
  const slider = page.locator('wts-slider');
  const root = slider.locator('[part="root"]');
  await expect(root).toHaveAttribute('data-drag-enabled', 'true');
  await page.evaluate(() => document.fonts.ready);
  await slider.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const card = (await slider.locator('.spotlight-card').first().boundingBox())!;
  await page.mouse.move(card.x + card.width - 28, card.y + 50);
  await page.mouse.down();
  await page.mouse.move(card.x + 24, card.y + 50, { steps: 12 });
  await page.mouse.up();
  await expect(page).toHaveURL(web.origin + '/');
  await expect(page.getByRole('button', { name: 'Previous featured teachers', exact: true })).toBeEnabled();
  await root.focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('button', { name: 'Next featured teachers', exact: true })).toBeDisabled();
  await expect(slider.locator('.spotlight-slide').first()).toHaveAttribute('inert', '');
  await page.keyboard.press('Home');
  await expect(page.getByRole('button', { name: 'Previous featured teachers', exact: true })).toBeDisabled();
  await expect(slider.locator('.spotlight-slide').first()).not.toHaveAttribute('inert', '');
  await page.getByRole('link', { name: 'Explore all teachers', exact: true }).click();
  await expect(slider).toHaveCount(0);
  await page.goBack();
  await expect(slider.locator('.spotlight-card')).toHaveCount(5);
  await expect(root).toHaveAttribute('data-auto-size', 'true');
  await expect(page.getByRole('button', { name: 'Previous featured teachers', exact: true })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('reading page navigation stays above the content on narrow screens', async ({ page }, info) => {
  await fixtures(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const folder = path.resolve('reports/product-usability/portal-alignment/regression', info.project.name);
  await mkdir(folder, { recursive: true });
  for (const route of ['/faq', '/help', '/terms', '/privacy-policy', '/resources/prepare-for-your-first-lesson']) {
    await page.goto(web.origin + route);
    const navigation = page.locator('.topic-nav');
    await expect(navigation).toBeVisible();
    for (const width of [390, 820]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const body = (await page.locator('.cms-body').boundingBox())!;
      const nav = (await navigation.boundingBox())!;
      const content = (await page.locator('.cms-body > :not(.topic-nav)').first().boundingBox())!;
      expect(nav.width, route + ' navigation width at ' + width).toBeGreaterThan(body.width * .9);
      expect(content.x).toBeCloseTo(nav.x, 0);
      expect(content.y).toBeGreaterThanOrEqual(nav.y + nav.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.screenshot({ path: path.join(folder, route.slice(1).replaceAll('/', '-') + '-390.png'), fullPage: true, animations: 'disabled' });
  }
});

test('home spotlight preserves loading, retry and an honest empty state', async ({ page }, info) => {
  test.setTimeout(60000);
  await fixtures(page, { failTeachers: true, emptyTeachers: true });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route('**/api/v1/teachers?**', async route => {
    if (++calls === 1) await pending;
    await route.fallback();
  });
  await page.goto(web.origin);
  const section = page.getByRole('region', { name: 'Meet your next teacher.', exact: true });
  await expect(section.getByRole('status')).toContainText('Loading featured teachers');
  release();
  await expect(section).toContainText('Featured profiles are unavailable.');
  await section.getByRole('button', { name: 'Retry featured teachers', exact: true }).click();
  await expect(section).toHaveCount(0);
  const directory = page.locator('.teachers-section');
  await expect(directory).toContainText('Teacher profiles aren’t published yet.');
  await expect(directory.getByRole('link', { name: 'Ask about lessons', exact: true })).toHaveAttribute('href', '/contact-us#send-message');
  const folder = path.resolve('reports/product-usability/teacher-spotlight', info.project.name);
  await mkdir(folder, { recursive: true });
  await directory.screenshot({ path: path.join(folder, 'spotlight-empty.png'), animations: 'disabled' });
});

test('home lesson examples, navigation and both themes remain usable on desktop and mobile', async ({ page }, info) => {
  test.setTimeout(240000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await fixtures(page);
  await page.goto(web.origin);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator('h1').evaluate(element => getComputedStyle(element).fontFamily)).toContain('Newsreader');
  expect(await page.locator('h1').evaluate(element => getComputedStyle(element).fontWeight)).toBe('400');
  expect(await page.evaluate(() => [...document.fonts].some(font => font.family.replace(/["']/g, '') === 'Newsreader' && font.weight === '400' && font.status === 'loaded'))).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Make sense of it. With the right teacher.');
  await expect(page.locator('.teachers-section sfu-teacher-card')).toHaveCount(3);
  await expect(page.locator('[data-teacher-id="example-sponsored"]')).toHaveCount(0);
  await expect(page.locator('.teachers-section sfu-teacher-card').first().getByRole('link', { name: 'View lesson', exact: true })).toHaveAttribute('href', '/teachers/example-maths/book?offer=example-offer');
  const folder = path.resolve('reports/product-usability/learning-home', info.project.name);
  await mkdir(folder, { recursive: true });
  const journey = page.locator('sfu-learning-journey');
  const stageButtons = journey.getByRole('group', { name: 'Explore the stages of a lesson' }).getByRole('button');
  for (const [width, mode] of [[1440, 'light'], [1440, 'dark'], [1024, 'light'], [768, 'dark'], [390, 'light'], [390, 'dark'], [320, 'light'], [320, 'dark']] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await appearance(page, mode);
    for (const example of examples) {
      const topic = journey.getByRole('button', { name: example.topic, exact: true });
      await topic.focus();
      await page.keyboard.press('Enter');
      await expect(stageButtons.nth(0)).toHaveAttribute('aria-pressed', 'true');
      for (const [index, expected] of example.expected.entries()) {
        await stageButtons.nth(index).click();
        await expect(stageButtons.nth(index)).toHaveAttribute('aria-pressed', 'true');
        if (example.topic === 'A tricky concept') await expect(journey.getByRole('img', { name: expected, exact: true })).toBeVisible();
        else await expect(journey.locator('.lesson-scene')).toContainText(expected);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width} ${mode} ${example.topic} stage ${index}`).toBe(true);
      }
      await expect(journey.getByRole('link', { name: 'Explore the guide' })).toHaveAttribute('href', '/resources/' + example.resource);
      await journey.getByRole('button', { name: 'Try another question', exact: true }).click();
      await expect(stageButtons.nth(0)).toHaveAttribute('aria-pressed', 'true');
    }
    await journey.getByRole('button', { name: 'A tricky concept', exact: true }).click();
    for (const section of await page.locator('[sfuReveal]').all()) {
      await section.scrollIntoViewIfNeeded();
      await expect(section).not.toHaveClass(/reveal-pending/);
    }
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, failure: n.failureSummary })) })), `${width} ${mode}`).toEqual([]);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: path.join(folder, `home-${width}-${mode}.png`), fullPage: true, animations: 'disabled' });
    if (width === 1440 && mode === 'light') await page.screenshot({ path: path.join(folder, 'home-first-screen.png'), animations: 'disabled' });
  }
  await page.locator('.faq-list summary').first().click();
  await expect(page.locator('.faq-list details').first()).toHaveAttribute('open', '');
  await page.locator('.faq-list summary').first().click();
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.locator('sfu-header').getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Primary', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('sfu-header').getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  await page.getByRole('link', { name: 'See a lesson unfold', exact: true }).click();
  await expect(page).toHaveURL(/#lesson-experience$/);
  await page.getByRole('searchbox', { name: 'What would you like to learn?', exact: true }).fill('  Algebra  ');
  await page.getByRole('button', { name: 'Find a teacher', exact: true }).click();
  await expect(page).toHaveURL(/\/teachers\?q=Algebra$/);
  await expect(page.locator('sfu-header.editorial')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('published highlights require both attribution and a story, and unreviewed teachers have no rating', async ({ page }) => {
  await fixtures(page, { cms: {
    title: 'A published title before you book.',
    sections: [{ type: 'feature_grid', title: 'Learner stories', items: [
      { title: 'Fixture learner', body: 'A published classroom example.', label: 'Mathematics' },
      { title: 'No story' }, { body: 'No attribution' },
    ] }],
  } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(web.origin);
  await expect(page.locator('.published-highlights li')).toHaveCount(1);
  await expect(page.locator('.published-highlights li')).toContainText('A published classroom example.');
  await expect(page.locator('.published-highlights strong')).toHaveText('Fixture learner');
  await expect(page.locator('.teachers-section .teacher-card')).toHaveCount(3);
  await expect(page.locator('.teachers-section .spotlight-rating')).toHaveCount(0);
  await expect(page.locator('.teachers-section .lesson-time').first()).toHaveAttribute('datetime', '2027-01-12T10:00:00Z');
});

test('public page headings reflow, and mobile search leads into the classroom', async ({ page }) => {
  await fixtures(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(web.origin);
  const room = page.locator('.hero-visual');
  await expect(room).toBeInViewport();
  const bounds = (await room.boundingBox())!;
  const search = (await page.locator('#find-teacher').boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(search.y + search.height);
  expect(bounds.y).toBeLessThan(720);
  await expect(page.locator('.published-highlights')).toHaveCount(0);
  const footer = page.locator('sfu-footer');
  await expect(footer.getByRole('link', { name: 'Teaching resources' })).toHaveAttribute('href', '/resources#teaching-resources');
  await footer.getByRole('link', { name: 'Pricing and billing' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Understand the price before you book.');
  for (const route of ['pricing', 'how-it-works', 'contact-us', 'resources', 'terms', 'download', 'register']) {
    await page.goto(web.origin + '/' + route);
    const title = page.locator('main h1').first();
    await expect(title).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const style = await title.evaluate(element => {
      const css = getComputedStyle(element);
      return { font: css.fontFamily, size: parseFloat(css.fontSize), width: document.documentElement.scrollWidth };
    });
    expect(style.font, route).toContain('Newsreader');
    expect(style.size, route).toBeGreaterThanOrEqual(32);
    expect(style.width, route).toBe(390);
  }
});

test('homepage artwork leaves lesson details and teacher controls unobstructed', async ({ page }) => {
  await fixtures(page, { promotedTeachers: spotlightTeachers.slice(0, 2) });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(web.origin);
  await expect(page.locator('.spotlight-slide')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 620, 768, 1101, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const collisions = await page.locator('sfu-hero-classroom').evaluate(room => {
      const rect = (selector: string) => room.querySelector(selector)!.getBoundingClientRect();
      return [
        ['.question', '.chrome'], ['.question', '.fractions'], ['.question', '.toolbar'],
        ['.saved', '.toolbar'], ['.learner', '.teacher'], ['.learner', '.toolbar'],
        ['.avatar', '.learner span:last-child'],
      ].filter(([first, second]) => {
        const a = rect(first);
        const b = rect(second);
        return Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
          Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom);
      });
    });
    expect(collisions, `Classroom layout at ${width}px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width >= 1101) {
      await expect.poll(() => page.locator('.spotlight-grid').evaluate(el => {
        const bounds = el.getBoundingClientRect();
        return [...el.querySelectorAll('.spotlight-slide')].every(slide => {
          const card = slide.getBoundingClientRect();
          return card.width >= 320 && card.left >= bounds.left - 1 && card.right <= bounds.right + 1;
        });
      })).toBe(true);
    }
  }
  await expect(page.locator('sfu-lesson-sketch:not([aria-hidden="true"])')).toHaveCount(0);
  await expect(page.locator('.reveal-pending')).toHaveCount(0);
});

test('homepage line drawings play once and stop immediately when motion is reduced', async ({ page }) => {
  await fixtures(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(web.origin);
  const follow = page.locator('.continuity');
  await expect(follow).toHaveClass(/reveal-pending/);
  await follow.scrollIntoViewIfNeeded();
  const strokes = follow.locator('path[data-trace]');
  const drawing = () => strokes.evaluateAll(paths => paths.some(path =>
    path.getAnimations().some(animation => animation.playState === 'running')));
  await expect.poll(drawing).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(drawing).toBe(false);
  await expect(page.locator('.reveal-pending')).toHaveCount(0);
  await expect.poll(() => page.locator('sfu-hero-backdrop .grid').evaluate(el => getComputedStyle(el).translate)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('.closing').scrollIntoViewIfNeeded();
  await follow.scrollIntoViewIfNeeded();
  await expect(follow).not.toHaveClass(/reveal-pending/);
  expect(await drawing()).toBe(false);
});

test('motion reveals each section once, preserves focus and respects reduced motion', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixtures(page);
  await page.goto(web.origin);
  const continuity = page.locator('.continuity');
  await expect(continuity).toHaveClass(/reveal-pending/);
  await continuity.scrollIntoViewIfNeeded();
  await expect(continuity).not.toHaveClass(/reveal-pending/);
  await expect.poll(() => continuity.evaluate(element => element.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  const screenshotFolder = path.resolve('reports/product-usability/learning-home', info.project.name);
  await mkdir(screenshotFolder, { recursive: true });
  for (const section of await page.locator('[sfuReveal]').all()) {
    await section.scrollIntoViewIfNeeded();
    await expect(section).not.toHaveClass(/reveal-pending/);
  }
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  await page.screenshot({ path: path.join(screenshotFolder, 'home-motion-settled.png'), fullPage: true });
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.getByRole('button', { name: 'A new skill', exact: true }).click();
  const next = page.getByRole('button', { name: 'Work through it', exact: true });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'See the next step', exact: true })).toBeFocused();
  await expect(page.locator('sfu-learning-journey pre')).toContainText('count += 1;');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'See the next step', exact: true }).click();
  await expect(page.locator('.code-output')).toHaveText('0 1 2');
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  await page.reload();
  await expect(page.locator('[sfuReveal].reveal-pending')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'What would you like to learn?', exact: true }).focus();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.reload();
  await expect(page.locator('#find-teacher')).not.toHaveClass(/reveal-pending/);
  await page.getByRole('searchbox', { name: 'What would you like to learn?', exact: true }).focus();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await expect(page.locator('#find-teacher')).toBeInViewport();
});

test('teacher previews recover after an outage and published home content remains authoritative', async ({ page }) => {
  await fixtures(page, { failTeachers: true, cms: { title: 'An authored home page', summary: 'A published introduction.', bodyMarkdown: 'Published home content.', sections: [{ blockId: 'test-section', type: 'rich_text', title: 'A published section', body: 'The CMS section is preserved.', links: [{ label: 'Read the guide', url: '/resources/prepare-for-your-first-lesson' }, { label: 'External reference', url: 'https://example.test/reference' }] }] } });
  await page.goto(web.origin);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('An authored home page');
  await expect(page.locator('.hero-lead')).toHaveText('A published introduction.');
  await expect(page.getByText('Published home content.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A published section', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Read the guide', exact: true })).toHaveAttribute('href', '/resources/prepare-for-your-first-lesson');
  await expect(page.getByRole('link', { name: 'External reference', exact: true })).toHaveAttribute('href', 'https://example.test/reference');
  await expect(page.locator('.teacher-empty')).toContainText('Teacher previews are unavailable');
  await page.getByRole('button', { name: 'Retry teacher previews', exact: true }).click();
  await expect(page.locator('.teachers-section sfu-teacher-card')).toHaveCount(3);
});

test('full-screen hero keeps search usable and respects reduced motion', async ({ page }, info) => {
  await fixtures(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(web.origin);
  const backdrop = page.locator('sfu-hero-backdrop');
  const light = backdrop.locator('.light');
  await expect(backdrop).toBeVisible();
  await expect(page.getByRole('button', { name: /play background|pause background|motion reduced/i })).toHaveCount(0);
  const folder = path.resolve('reports/product-usability/hero-height', info.project.name);
  await mkdir(folder, { recursive: true });
  for (const [width, height] of [[1440,900], [1280,960], [390,844], [320,740]] as const) {
    await page.setViewportSize({ width, height });
    for (const mode of ['light', 'dark'] as const) {
      await appearance(page, mode);
      // The previous element screenshot can centre the hero by scrolling the page.
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      // Wait for the resized viewport units to take effect in all engines.
      const hero = page.locator('.hero');
      await expect.poll(() => hero.evaluate(element => element.getBoundingClientRect().bottom))
        .toBeGreaterThanOrEqual(height - 1);
      const bounds = await hero.boundingBox();
      expect(bounds!.x).toBe(0);
      expect(bounds!.width).toBe(width);
      const search = await page.locator('#find-teacher').boundingBox();
      expect(search!.y + search!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.locator('.hero').screenshot({ path: path.join(folder, `hero-${mode}-${width}.png`), animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => light.evaluate(element => element.getAnimations().length)).toBe(0);
  expect(await page.locator('h1').evaluate(element => getComputedStyle(element).backgroundImage)).toContain('linear-gradient');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => light.evaluate(element => element.getAnimations().some(animation => animation.playState === 'running'))).toBe(true);
  await page.locator('#for-teachers').scrollIntoViewIfNeeded();
  await expect.poll(() => light.evaluate(element => element.getAnimations().every(animation => animation.playState !== 'running'))).toBe(true);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => light.evaluate(element => element.getAnimations().some(animation => animation.playState === 'running'))).toBe(true);
  await expect(backdrop).toHaveClass(/settled/, { timeout: 7000 });
  await expect.poll(() => page.locator('.hero').evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length)).toBe(0);
});

test('search is available in the mobile hero and enlarged text reflows in every lesson state', async ({ page }, info) => {
  test.setTimeout(120000);
  await fixtures(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(web.origin);
  await expect(page.getByRole('searchbox', { name: 'What would you like to learn?', exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await tab(page);
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  const search = page.getByRole('searchbox', { name: 'What would you like to learn?', exact: true });
  const searchAction = page.getByRole('button', { name: 'Find a teacher', exact: true });
  await expect(search).toBeInViewport();
  await expect(searchAction).toBeInViewport();
  const searchBounds = await search.boundingBox();
  expect(searchBounds!.y + searchBounds!.height).toBeLessThan(844);
  await page.getByRole('link', { name: 'See a lesson unfold', exact: true }).click();
  await expect(page.getByRole('img', { name: examples[0].expected[0], exact: true })).toBeInViewport();
  const journey = page.locator('sfu-learning-journey');
  await journey.getByRole('button', { name: 'A new skill', exact: true }).focus();
  await tab(page);
  await expect(journey.getByRole('button', { name: 'Ask a question', exact: true })).toBeFocused();
  expect(await page.evaluate(() => ({ visible: document.activeElement!.matches(':focus-visible'), outline: getComputedStyle(document.activeElement!).outlineStyle }))).toEqual({ visible: true, outline: 'none' });
  const folder = path.resolve('reports/product-usability/learning-home', info.project.name);
  await mkdir(folder, { recursive: true });
  await page.locator('.notebook').screenshot({ path: path.join(folder, 'lesson-keyboard-focus.png') });
  const spacing = await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }' });
  for (const [width, mode] of [[320, 'light'], [320, 'dark'], [390, 'light'], [390, 'dark']] as const) {
    await page.setViewportSize({ width, height: 844 });
    await appearance(page, mode);
    for (const example of examples) {
      await journey.getByRole('button', { name: example.topic, exact: true }).click();
      for (const stage of await journey.locator('.lesson-stages button').all()) {
        await stage.click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} ${mode} ${example.topic}`).toBeLessThanOrEqual(width);
      }
    }
    await page.locator('.faq-list summary').first().click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('.faq-list summary').first().click();
    await page.screenshot({ path: path.join(folder, `home-spacing-${width}-${mode}.png`), fullPage: true });
  }
  await spacing.evaluate(element => element.remove());
  await search.fill('Algebra');
  await searchAction.click();
  await expect(page).toHaveURL(/\/teachers\?q=Algebra$/);
});

test('an empty catalogue gives learners a contact path from home and the directory', async ({ page }, info) => {
  await fixtures(page, { emptyTeachers: true });
  await page.goto(web.origin);
  const empty = page.locator('.teacher-empty');
  await expect(empty).toContainText('Teacher profiles aren’t published yet.');
  await empty.getByRole('link', { name: 'Ask about lessons', exact: true }).click();
  await expect(page).toHaveURL(/\/contact-us#send-message$/);
  await expect(page.locator('#send-message')).toBeVisible();
  await page.goto(web.origin + '/teachers');
  await expect(page.locator('.empty-state')).toContainText('Teacher profiles are not published yet.');
  await expect(page.locator('.empty-state').getByRole('link', { name: 'Ask about lessons', exact: true })).toHaveAttribute('href', '/contact-us#send-message');
  const folder = path.resolve('reports/product-usability/learning-home', info.project.name);
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, 'directory-empty.png'), fullPage: true });
});

test('currency search shows symbols, stays bounded and supports keyboard selection and persistence', async ({ page }, info) => {
  test.setTimeout(120000);
  await fixtures(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(web.origin);
  const selector = page.locator('sfu-header sfu-currency-selector');
  const trigger = selector.locator('.currency-trigger');
  const panel = page.getByRole('dialog', { name: 'Display currency', exact: true });
  const search = panel.getByRole('combobox', { name: 'Search currencies', exact: true });
  const folder = path.resolve('reports/product-usability/learning-home', info.project.name);
  await mkdir(folder, { recursive: true });
  await expect(trigger).toContainText('₹');
  await expect(trigger).toContainText('INR');
  await expect(page.locator('.teachers-section sfu-teacher-card').first()).toContainText('₹25.00 INR');
  for (const [width, height, mode] of [[1440,900,'light'],[1440,900,'dark'],[390,844,'light'],[390,844,'dark'],[320,740,'light'],[320,740,'dark'],[844,390,'light']] as const) {
    await page.setViewportSize({ width, height });
    await appearance(page, mode);
    if (!await trigger.isVisible()) await page.locator('sfu-header').getByRole('button', { name: 'Menu', exact: true }).click();
    await trigger.click();
    await expect(panel).toBeVisible();
    await expect(search).toBeFocused();
    const bounds = await panel.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height);
    expect(bounds!.height).toBeLessThanOrEqual(360);
    expect(await panel.locator('.currency-options').evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    await search.fill('rupee');
    await expect(panel.getByRole('option')).toHaveCount(1);
    await expect(panel.getByRole('option')).toContainText('Indian Rupee');
    await expect(panel.getByRole('option')).toBeInViewport({ ratio: 0.99 });
    await expect(panel.getByRole('option')).toContainText('₹');
    await expect.poll(async () => (await panel.boundingBox())!.height).toBeLessThan(bounds!.height);
    await search.fill('USD');
    await expect(panel.getByRole('option')).toHaveCount(1);
    await expect(panel.getByRole('option')).toContainText('$');
    await search.press('Enter');
    await expect(panel).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText('$');
    await expect(trigger).toContainText('USD');
    await trigger.click();
    await search.fill('€');
    await expect(panel.getByRole('option')).toHaveCount(1);
    await expect(panel.getByRole('option')).toContainText('EUR');
    await search.fill('zzzqqq');
    await expect(panel.getByRole('status')).toContainText('No currencies found');
    const emptyAudit = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
    expect(emptyAudit.violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => ({ target: node.target, failure: node.failureSummary })) }))).toEqual([]);
    await search.fill('');
    await search.press('End');
    await expect(panel.getByRole('option').last()).toHaveClass(/active/);
    await expect(panel.getByRole('option').last()).toBeInViewport();
    await search.press('Home');
    await search.fill('rupee');
    await page.screenshot({ path: path.join(folder, `currency-${width}-${height}-${mode}.png`), animations: 'disabled' });
    await search.press('Escape');
    await expect(panel).not.toBeVisible();
    await expect(trigger).toBeFocused();
    if (width < 1180) await expect(page.locator('sfu-header').getByRole('button', { name: 'Close', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const closeMenu = page.locator('sfu-header').getByRole('button', { name: 'Close', exact: true });
    if (await closeMenu.isVisible()) {
      await closeMenu.click();
      await expect(page.locator('sfu-header .menu-toggle')).toHaveAttribute('aria-expanded', 'false');
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await trigger.click();
  await page.locator('h1').click();
  await expect(panel).not.toBeVisible();
  await page.reload();
  await expect(trigger).toContainText('$');
  await expect(trigger).toContainText('USD');
  expect(await page.evaluate(() => localStorage.getItem('native-sfu.currency.guest'))).toBe('USD');
});
