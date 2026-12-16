import { expect, test, type Page } from '@playwright/test';
import { board, createClassroomHarness, draw, elementCount, enterStudentClassroom, enterTeacherClassroom } from './helpers/whiteboard-classroom';

// Page.view belongs to each device. Compare every shared page and element independently of it.
async function content(page: Page) {
  const snapshot = await board(page);
  return { ...snapshot, pages: snapshot.pages.map(({ view, ...data }: { view?: unknown }) => data) };
}

async function camera(page: Page) {
  return page.locator('sfu-whiteboard').evaluate(host => {
    const component = (window as any).ng.getComponent(host);
    const { width, height } = component.selectionSurfaceSize();
    const zoom = component.zoom();
    const x = component.panX();
    const y = component.panY();
    return { width, height, zoom, x, y, cx: (width / 2 - x) / zoom, cy: (height / 2 - y) / zoom };
  });
}

test('follow, explore, rotate and edit concurrently without covering the lesson', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium synthetic devices');
  const room = await createClassroomHarness({ frontendPort: 4581, backendPort: 3481, batchName: 'Solving linear equations' });
  const { teacher, student, urlFor } = room;
  const errors: string[] = [];
  const resize = async (page: Page, width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    if (await page.locator('sfu-whiteboard').isVisible()) {
      await expect.poll(async () => (await camera(page)).width).toBeGreaterThanOrEqual(width - 2);
      await expect.poll(async () => (await camera(page)).width).toBeLessThanOrEqual(width);
    }
  };
  const capture = async (page: Page, name: string) => {
    await page.mouse.move(1, 1);
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  };
  const root = teacher.locator('sfu-whiteboard');
  const viewer = student.locator('sfu-whiteboard');
  const canvas = root.locator('canvas.whiteboard-canvas');
  const tool = (name: string) => root.getByRole('button', { name, exact: true });
  const toolbar = root.getByRole('toolbar', { name: 'Selection formatting' });
  const follow = viewer.getByRole('button', { name: 'Follow teacher' });
  const checkPlacement = async () => {
    await expect(toolbar).toBeVisible();
    await expect.poll(async () => {
      const view = await camera(teacher);
      const box = (await canvas.boundingBox())!;
      const strip = (await toolbar.boundingBox())!;
      const zoom = (await root.locator('.canvas-floating-zoom').boundingBox())!;
      const left = box.x + 900 * view.zoom + view.x;
      const top = box.y + 140 * view.zoom + view.y;
      const right = left + 160 * view.zoom;
      const bottom = top + 110 * view.zoom;
      return strip.x >= box.x && strip.x + strip.width <= box.x + box.width &&
        strip.y + strip.height <= zoom.y && left >= box.x && top >= box.y &&
        right <= box.x + box.width && bottom <= box.y + box.height &&
        (strip.y + strip.height <= top || strip.y >= bottom || strip.x >= right || strip.x + strip.width <= left);
    }).toBe(true);
  };
  try {
    for (const page of [teacher, student]) {
      page.on('pageerror', error => errors.push(error.message));
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    await resize(teacher, 1366, 768);
    await resize(student, 390, 844);
    await enterTeacherClassroom(teacher, urlFor('teacher'));
    await enterStudentClassroom(student, urlFor('student'));
    await expect(follow).toHaveAttribute('aria-pressed', 'true');
    await tool('Menu').click();
    await root.locator('.menu-dropdown').getByRole('button', { name: 'Math tools', exact: true }).click();
    await root.locator('.math-tools-tabs').getByRole('button', { name: 'Subjects' }).click();
    await root.getByRole('searchbox', { name: 'Search templates' }).fill('Equation Solving');
    await root.locator('.subject-template-card').first().getByRole('button', { name: 'Current page' }).click();
    if (await tool('Close math tools').isVisible()) await tool('Close math tools').click();
    await expect.poll(() => elementCount(student)).toBeGreaterThan(0);
    await expect.poll(() => content(student)).toEqual(await content(teacher));
    await expect.poll(async () => (await camera(student)).zoom).toBeLessThan(0.6);
    await expect(root.locator('.shape-properties')).toBeHidden();
    await capture(teacher, 'teacher-template');
    await capture(student, 'student-template');
    await viewer.locator('.fit-btn').click();
    await expect(follow).toHaveAttribute('aria-pressed', 'false');
    await resize(student, 844, 390);
    const fitted = await camera(student);
    expect(fitted.y + 35 * fitted.zoom).toBeGreaterThanOrEqual(0);
    expect(fitted.y + 630 * fitted.zoom).toBeLessThanOrEqual(fitted.height);
    await capture(student, 'student-landscape');
    await resize(student, 390, 844);
    await follow.click();
    await tool('Shape options').click();
    const library = root.getByRole('dialog', { name: 'Shape library' });
    await library.getByRole('button', { name: 'All', exact: true }).click();
    await library.getByRole('button', { name: 'Rectangle', exact: true }).click();
    await canvas.click({ position: { x: 900, y: 140 } });
    await checkPlacement();
    await capture(teacher, 'teacher-shape');
    await toolbar.getByRole('button', { name: 'Edit text' }).click();
    const editor = root.getByRole('textbox', { name: 'Whiteboard text', exact: true });
    await editor.fill('Subtract 3');
    await editor.press('Enter');
    await expect.poll(() => content(student)).toEqual(await content(teacher));
    await expect.poll(async () => Math.abs((await camera(student)).cx - 980)).toBeLessThan(2);
    await capture(student, 'student-next-step');
    await resize(teacher, 390, 844);
    await checkPlacement();
    expect((await toolbar.boundingBox())!.height).toBeLessThan(75);
    await capture(teacher, 'shape-phone');
    await resize(teacher, 320, 640);
    await checkPlacement();
    await toolbar.locator('summary').click();
    await expect(toolbar.getByRole('button', { name: 'Change shape' })).toBeVisible();
    await checkPlacement();
    await capture(teacher, 'shape-more');
    await toolbar.locator('summary').press('Escape');
    await resize(teacher, 1366, 768);
    await root.locator('.zoom-pill').click();
    await expect.poll(async () => (await camera(student)).cx).toBeCloseTo(682, 0);
    await viewer.locator('.whiteboard-canvas').hover();
    await student.mouse.wheel(120, 0);
    await expect(follow).toHaveAttribute('aria-pressed', 'false');
    const independent = await camera(student);
    await resize(student, 844, 390);
    const rotated = await camera(student);
    expect(rotated.cx).toBeCloseTo(independent.cx);
    expect(rotated.cy).toBeCloseTo(independent.cy);
    await root.locator('.zoom-btn[title^="Zoom in"]').click();
    await expect(root.locator('.zoom-pill')).toHaveText('110%');
    await expect.poll(async () => student.locator('sfu-student-class-session').evaluate(el =>
      (window as any).ng.getComponent(el).interactiveWhiteboard.teacherFocus?.zoom)).toBeCloseTo(1.1);
    expect(await camera(student)).toEqual(rotated);
    await follow.click();
    await expect(viewer.locator('.zoom-pill')).toHaveText('110%');
    await resize(student, 390, 844);
    await root.locator('.zoom-pill').click();
    await teacher.getByRole('button', { name: /^Participants \(/ }).click();
    await teacher.locator('[aria-label="Whiteboard permission level"]').getByRole('combobox').selectOption('draw');
    await teacher.getByRole('button', { name: /^Allow .+ to control the whiteboard$/ }).click();
    await expect(viewer.getByRole('button', { name: 'Writing Pen' })).toBeEnabled();
    await expect(follow).toBeHidden();
    await teacher.keyboard.press('Escape');
    await tool('Select and move').click();
    await canvas.click({ position: { x: 935, y: 188 } });
    await checkPlacement();
    await capture(teacher, 'before-stroke');
    const n = await elementCount(teacher);
    await draw(student, 2);
    await expect.poll(() => elementCount(teacher)).toBeGreaterThan(n);
    await checkPlacement();
    await expect.poll(() => content(student)).toEqual(await content(teacher));
    await capture(teacher, 'after-stroke');
    expect(errors).toEqual([]);
  } finally {
    await room.close();
  }
});
