import { expect, test, type Page } from '@playwright/test';
import { createClassroomHarness, elementCount, enterStudentClassroom, enterTeacherClassroom, pointerStroke } from './helpers/whiteboard-classroom';

test('compact tools and permission-aware whiteboard turns stay usable throughout a lesson', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Synthetic classroom devices use Chromium');
  const room = await createClassroomHarness({ frontendPort: 4583, backendPort: 3483, batchName: 'Algebra practice' });
  const { teacher, student, urlFor } = room;
  const root = teacher.locator('sfu-whiteboard');
  const viewer = student.locator('sfu-whiteboard');
  const errors: string[] = [];
  const people = teacher.getByRole('button', { name: /^Participants \(/ });
  const capture = async (page: Page, name: string) => {
    await page.mouse.move(1, 1);
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => document.documentElement.dataset['theme'] = value, theme);
      await page.screenshot({ path: info.outputPath(name + '-' + theme + '.png'), animations: 'disabled' });
    }
    await page.evaluate(() => document.documentElement.dataset['theme'] = 'light');
  };
  const resize = async (page: Page, width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await page.locator('canvas.whiteboard-canvas').boundingBox())!.width).toBeGreaterThanOrEqual(width - 2);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  };
  const checkRibbon = async (page: Page) => {
    const bar = page.locator('.whiteboard-toolbar .tool-ribbon');
    await expect.poll(() => bar.evaluate(node => {
      const controls = [...node.querySelectorAll('button')].filter(button => button.getClientRects().length);
      const boxes = controls.map(button => button.getBoundingClientRect());
      return boxes.every(box => box.left >= 0 && box.right <= innerWidth && box.width >= 40 && box.height >= 40) &&
        [...node.querySelectorAll('.ribbon-row')].every(row => row.scrollWidth <= row.clientWidth + 1);
    })).toBe(true);
  };
  try {
    for (const page of [teacher, student]) {
      page.on('pageerror', error => errors.push(error.message));
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    await teacher.setViewportSize({ width: 1366, height: 768 });
    await student.setViewportSize({ width: 390, height: 844 });
    await enterTeacherClassroom(teacher, urlFor('teacher'));
    await enterStudentClassroom(student, urlFor('student'));
    await root.getByRole('button', { name: 'Menu', exact: true }).click();
    await root.locator('.menu-dropdown').getByRole('button', { name: 'Math tools', exact: true }).click();
    await root.locator('.math-tools-tabs').getByRole('button', { name: 'Subjects' }).click();
    await root.getByRole('searchbox', { name: 'Search templates' }).fill('Equation Solving');
    await root.locator('.subject-template-card').first().getByRole('button', { name: 'Current page' }).click();
    const closeMath = root.getByRole('button', { name: 'Close math tools', exact: true });
    if (await closeMath.isVisible()) await closeMath.click();
    await expect.poll(() => elementCount(student)).toBeGreaterThan(0);
    await root.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    await root.locator('.fit-btn').click();
    const tray = root.getByRole('button', { name: 'Board tools', exact: true });
    await tray.click();
    await expect(tray).toHaveAttribute('aria-expanded', 'true');
    await resize(teacher, 320, 640);
    await expect(tray).toHaveAttribute('aria-expanded', 'false');
    await checkRibbon(teacher);
    for (const name of ['Undo', 'Select and move', 'Pan', 'Writing Pen', 'Eraser', 'Board tools']) {
      await expect(root.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await capture(teacher, 'teacher-small');
    await tray.click();
    const extras = root.getByRole('group', { name: 'Board tools drawer' });
    await expect(extras).toBeInViewport({ ratio: 1 });
    await expect(extras.getByRole('button', { name: 'Shape options' })).toBeVisible();
    await capture(teacher, 'teacher-more');
    await teacher.keyboard.press('Escape');
    await expect(extras).toBeHidden();
    await expect(tray).toBeFocused();
    await tray.click();
    await extras.getByRole('button', { name: 'Text', exact: true }).click();
    await expect(extras).toBeHidden();
    await root.getByRole('button', { name: 'Writing Pen', exact: true }).click();
    await resize(teacher, 1366, 768);
    const zoom = viewer.locator('.zoom-pill');
    await expect(zoom).not.toHaveText('100%');
    const framing = () => viewer.evaluate(host => {
      const board = (window as any).ng.getComponent(host);
      return { zoom: board.zoom(), x: board.panX(), y: board.panY() };
    });
    // Measure the grant independently of any template edits still travelling to the student.
    const templateSize = await elementCount(teacher);
    await expect.poll(() => elementCount(student)).toBe(templateSize);
    await expect.poll(() => viewer.evaluate(host =>
      (window as any).ng.getComponent(host).focusTimer === undefined)).toBe(true);
    const beforeGrant = await zoom.innerText();
    const beforeView = await framing();
    await capture(student, 'student-following');
    await people.click();
    await teacher.getByRole('combobox', { name: 'Whiteboard mode' }).selectOption('draw');
    await teacher.getByRole('button', { name: /^Allow .+ to control the whiteboard$/ }).click();
    const pen = viewer.getByRole('button', { name: 'Writing Pen', exact: true });
    await expect(pen).toBeEnabled();
    await teacher.keyboard.press('Escape');
    await expect(teacher.locator('#lesson-panel')).toBeHidden();
    await expect(pen).toHaveAttribute('aria-pressed', 'true');
    await expect(viewer.locator('.writing-turn')).toContainText('Draw only');
    await expect(zoom).toHaveText(beforeGrant);
    await checkRibbon(student);
    await capture(student, 'student-turn');
    expect(await framing()).toEqual(beforeView);
    // Browsers can deliver the two resize axes on separate animation frames.
    await resize(student, 320, 844);
    await resize(student, 320, 640);
    await checkRibbon(student);
    await expect.poll(() => viewer.evaluate(host => {
      const board = (window as any).ng.getComponent(host);
      const page = board.activePage();
      const box = board.boundsForElements(page.elements.map((item: { id: string }) => item.id));
      const { width, height } = board.selectionSurfaceSize();
      const left = board.panX() + box.x * board.zoom();
      const top = board.panY() + box.y * board.zoom();
      const surface = host.querySelector('canvas.whiteboard-canvas')!.getBoundingClientRect();
      const controls = host.querySelector('.canvas-floating-zoom')!.getBoundingClientRect();
      return left >= 0 && top >= 0 && left + box.width * board.zoom() <= width &&
        top + box.height * board.zoom() <= Math.min(height, controls.top - surface.top);
    })).toBe(true);
    await capture(student, 'student-small');
    await viewer.getByRole('button', { name: 'Board tools', exact: true }).click();
    for (const name of ['Select and move', 'Text', 'Math tools', 'Eraser', 'Shape options', 'Clear whiteboard', 'Import image or PDF object']) {
      await expect(viewer.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
    await student.keyboard.press('Escape');
    await viewer.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(viewer.locator('.menu-dropdown')).not.toContainText(/Math tools|Import|Export|Customize/);
    await student.keyboard.press('Escape');
    for (const key of ['n', 'v', 't', 'e', 'r']) await student.keyboard.press(key);
    await expect(pen).toHaveAttribute('aria-pressed', 'true');
    await resize(student, 390, 844);
    const count = await elementCount(teacher);
    await pointerStroke(student, 2);
    await expect.poll(() => elementCount(teacher)).toBe(count + 1);
    const turn = root.locator('.active-turn');
    await expect(turn).toContainText('student.one');
    await capture(teacher, 'teacher-live');
    await people.click();
    await expect(teacher.locator('.whiteboard-control-banner')).toBeVisible();
    await capture(teacher, 'teacher-review');
    const review = teacher.locator('.whiteboard-control-banner');
    await review.getByRole('button', { name: 'Clear this attempt' }).click();
    const confirm = teacher.getByRole('dialog', { name: 'Clear this attempt?' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirm).toBeHidden();
    expect(await elementCount(teacher)).toBe(count + 1);
    if (await teacher.locator('#lesson-panel').isVisible()) await teacher.keyboard.press('Escape');
    await resize(teacher, 320, 640);
    await capture(teacher, 'teacher-turn-small');
    const end = turn.getByRole('button', { name: 'End turn' });
    await expect(end).toBeInViewport({ ratio: 1 });
    await end.click();
    await expect(turn).toBeHidden();
    await expect(viewer).toHaveCount(0);
    await student.locator('.student-whiteboard-button').click();
    await expect(viewer.getByRole('button', { name: 'Follow teacher' })).toBeVisible();
    await expect(pen).toHaveCount(0);
    await expect.poll(() => elementCount(student)).toBe(count + 1);
    expect(errors).toEqual([]);
  } finally {
    await room.close();
  }
});
