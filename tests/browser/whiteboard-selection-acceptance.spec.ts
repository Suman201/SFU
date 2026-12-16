import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClassroomHarness, enterTeacherClassroom, enterStudentClassroom, board, assertBoardsEqual, waitJoined } from './helpers/whiteboard-classroom';
import { settlePresentation } from './helpers/settle-presentation';

test('contextual formatting stays editable, synchronized and accessible across lesson layouts', async () => {
  const harness = await createClassroomHarness({ batchName: 'Selection tools ' + randomUUID() });
  const { teacher, student, urlFor } = harness;
  const root = teacher.locator('sfu-whiteboard');
  const canvas = root.locator('canvas.whiteboard-canvas');
  const toolbar = root.getByRole('toolbar', { name: 'Selection formatting', exact: true });
  const folder = path.resolve('reports/p0-whiteboard/selection');
  await mkdir(folder, { recursive: true });
  const errors: string[] = [];
  for (const page of [teacher, student]) page.on('pageerror', error => errors.push(error.message));
  const texts = async () => {
    const state = await board(teacher);
    return state.pages.find((page: { id: string }) => page.id === state.activePageId).elements.filter((element: { type: string }) => element.type === 'text');
  };
  try {
    await enterTeacherClassroom(teacher, urlFor('teacher'));
    await enterStudentClassroom(student, urlFor('student'));
    await root.getByRole('button', { name: 'Text', exact: true }).click();
    const box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: Math.min(240, box.width / 3), y: 260 } });
    const editor = root.getByRole('textbox', { name: 'Whiteboard text', exact: true });
    await editor.fill('Explain your thinking\nShow each step');
    await toolbar.getByRole('combobox', { name: 'Text font', exact: true }).selectOption('serif');
    await expect(editor).toBeVisible();
    await toolbar.getByRole('spinbutton', { name: 'Selected text size', exact: true }).fill('32');
    await toolbar.getByRole('spinbutton', { name: 'Selected text size', exact: true }).press('Tab');
    await toolbar.getByRole('button', { name: 'Bold', exact: true }).click();
    await toolbar.getByRole('button', { name: 'Italic', exact: true }).click();
    await toolbar.getByRole('combobox', { name: 'Line spacing', exact: true }).selectOption('1.5');
    await toolbar.getByRole('button', { name: 'Finish text', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(toolbar).toBeVisible();
    await expect.poll(texts).toMatchObject([{ fontSize: 32, format: { fontFamily: 'serif', bold: true, italic: true, lineHeight: 1.5 } }]);
    await assertBoardsEqual(teacher, student);
    const original = (await texts())[0];
    await toolbar.getByRole('button', { name: 'Underline', exact: true }).click();
    await expect.poll(async () => (await texts())[0].format.underline).toBe(true);
    await root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => (await texts())[0].format.underline).toBeUndefined();
    await root.getByRole('button', { name: 'Redo', exact: true }).click();
    await assertBoardsEqual(teacher, student);
    await teacher.setViewportSize({ width: 1440, height: 1000 });
    await settlePresentation(teacher);
    await root.locator('.fit-btn').click();
    const zoom = root.locator('.zoom-pill');
    const wideZoom = await zoom.innerText();
    await teacher.setViewportSize({ width: 390, height: 1000 });
    await settlePresentation(teacher);
    await expect(zoom).not.toHaveText(wideZoom);
    const narrowZoom = await zoom.innerText();
    await root.locator('.fit-btn').click();
    await expect(zoom).toHaveText(narrowZoom);
    await zoom.click();
    await teacher.setViewportSize({ width: 1440, height: 1000 });
    await settlePresentation(teacher);
    await expect(zoom).toHaveText('100%');
    await assertBoardsEqual(teacher, student);
    for (const theme of ['light', 'dark']) {
      await teacher.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
      for (const width of [1440, 820, 390]) {
        await teacher.setViewportSize({ width, height: 1000 });
        await settlePresentation(teacher);
        const beforeFit = await texts();
        await root.locator('.fit-btn').click();
        expect(await texts()).toEqual(beforeFit);
        if (width === 390) await teacher.screenshot({ path: path.join(folder, `selection-fit-${theme}-${width}.png`), fullPage: true, animations: 'disabled' });
        if (width === 390) {
          // Bring the same lesson content into a phone viewport with real zoom/pan controls.
          for (let step = 0; step < 3; step++) await root.locator('.canvas-floating-zoom .zoom-btn').first().click();
          await canvas.focus();
          await teacher.keyboard.down('Space');
          const phoneCanvas = (await canvas.boundingBox())!;
          await teacher.mouse.move(phoneCanvas.x + 200, phoneCanvas.y + 150);
          await teacher.mouse.down();
          await teacher.mouse.move(phoneCanvas.x + 60, phoneCanvas.y + 132, { steps: 8 });
          await teacher.mouse.up();
          await teacher.keyboard.up('Space');
          await settlePresentation(teacher);
        }
        const surface = (await root.locator('.whiteboard-surface').boundingBox())!;
        const tools = (await toolbar.boundingBox())!;
        expect(tools.x).toBeGreaterThanOrEqual(surface.x - 1);
        expect(tools.x + tools.width).toBeLessThanOrEqual(surface.x + surface.width + 1);
        if (width === 390) {
          expect(tools.height).toBeLessThan(80);
          const slides = root.locator('.teaching-slide-bar');
          expect(await slides.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
          expect((await slides.boundingBox())!.height).toBeLessThanOrEqual(60);
          const more = toolbar.locator('summary');
          const spacing = toolbar.getByRole('combobox', { name: 'Line spacing' });
          await expect(spacing).toBeHidden();
          await more.click();
          await spacing.selectOption('2');
          await expect.poll(async () => (await texts())[0].format.lineHeight).toBe(2);
          await spacing.selectOption('1.5');
          await expect(toolbar.getByRole('button', { name: 'Duplicate selection' })).toBeVisible();
          await expect(toolbar.getByRole('button', { name: 'Delete selection' })).toBeVisible();
          await more.press('Escape');
          await expect(more).toBeFocused();
          await expect(spacing).toBeHidden();
        }
        const navigation = (await root.locator('.canvas-floating-zoom').boundingBox())!;
        expect(tools.y + tools.height).toBeLessThanOrEqual(navigation.y);
        const audit = await new AxeBuilder({ page: teacher }).include('.selection-toolbar').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        expect(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => ({ target: node.target, detail: node.failureSummary })) }))).toEqual([]);
        await teacher.screenshot({ path: path.join(folder, `selection-${theme}-${width}.png`), fullPage: true, animations: 'disabled' });
      }
    }
    await teacher.setViewportSize({ width: 1440, height: 1000 });
    await root.locator('.fit-btn').click();
    await toolbar.getByRole('button', { name: 'Bold', exact: true }).focus();
    await teacher.keyboard.press('ArrowRight');
    await expect(toolbar.getByRole('button', { name: 'Italic', exact: true })).toBeFocused();
    await teacher.keyboard.press('Escape');
    await expect(canvas).toBeFocused();
    await teacher.keyboard.press('Control+b');
    await expect.poll(async () => (await texts())[0].format.bold).toBe(false);
    await teacher.keyboard.press('Control+b');
    await expect.poll(async () => (await texts())[0].format.bold).toBe(true);
    await toolbar.getByRole('button', { name: 'Duplicate selection', exact: true }).click();
    await expect.poll(async () => (await texts()).length).toBe(2);
    expect((await texts())[1].format).toEqual((await texts())[0].format);
    await toolbar.getByRole('button', { name: 'Delete selection', exact: true }).click();
    await expect.poll(async () => (await texts()).length).toBe(1);
    // Drawing changes synchronize; each participant keeps their own viewport.
    await root.locator('.zoom-pill').click();
    await assertBoardsEqual(teacher, student);
    await expect(student.getByRole('toolbar', { name: 'Selection formatting', exact: true })).toHaveCount(0);
    await teacher.getByRole('button', { name: 'Board history', exact: true }).click();
    await teacher.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
    await expect.poll(() => teacher.locator('sfu-teacher-class-session').evaluate(element => (window as unknown as { ng: { getComponent(element: Element): { whiteboardMemorySaveState(): string } } }).ng.getComponent(element).whiteboardMemorySaveState())).toBe('saved');
    await teacher.goto(urlFor('teacher'));
    await teacher.getByRole('button', { name: /^(?:Start|Enter) Live Class$/ }).click();
    await waitJoined(teacher, 'teacher');
    await expect.poll(async () => (await texts())[0]?.format).toMatchObject({ ...original.format, underline: true });
    expect(errors).toEqual([]);
  } finally { await harness.close(); }
});
