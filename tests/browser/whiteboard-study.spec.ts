import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createClassroomHarness, enterTeacherClassroom, enterStudentClassroom, elementCount, pointerStroke, board } from './helpers/whiteboard-classroom';

test('teacher video, presentation, lesson search and study notes work across roles', async ({}, info) => {
  const room = await createClassroomHarness({ frontendPort: 4589, backendPort: 3489, batchName: 'Linear equations ' + randomUUID() });
  const { teacher, student, urlFor } = room;
  const root = teacher.locator('sfu-whiteboard');
  const viewer = student.locator('sfu-whiteboard');
  const tool = (name: string) => root.getByRole('button', { name, exact: true });
  const capture = async (page: Page, name: string) => {
    await page.mouse.move(1, 1);
    for (const theme of ['light','dark']) {
      await page.evaluate(t => document.documentElement.dataset['theme'] = t, theme);
      await page.screenshot({ path: info.outputPath(name + '-' + theme + '.png'), animations: 'disabled' });
    }
    await page.evaluate(() => document.documentElement.dataset['theme'] = 'light');
  };
  const errors: string[] = [];
  try {
    for (const page of [teacher, student]) {
      page.on('pageerror', error => errors.push(error.message));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1366, height: 768 });
    }
    await enterTeacherClassroom(teacher, urlFor('teacher'));
    await enterStudentClassroom(student, urlFor('student'));
    await expect(student.locator('video.stage-video')).toBeVisible();
    for (const [line, y] of [
      ['Example 1 · Solving linear equations', 76],
      ['Use the inverse operation on both sides.', 148],
      ['2x + 6 = 18', 214],
      ['Subtract 6 from both sides to isolate the term with x.', 280],
      ['2x = 12', 346],
      ['Solution: x = 6', 412]
    ] as const) {
      await tool('Text').click();
      await root.locator('canvas.whiteboard-canvas').click({ position: { x: 365, y } });
      const editor = root.getByRole('textbox', { name: 'Whiteboard text', exact: true });
      await editor.fill(line);
      await editor.press('Enter');
    }
    await tool('Writing Pen').click();
    await expect.poll(() => elementCount(student)).toBe(6);
    await viewer.locator('.fit-btn').click();
    await capture(student, 'student');
    await capture(teacher, 'teacher');
    await student.setViewportSize({ width: 390, height: 844 });
    await capture(student, 'phone');
    await tool('Slide Deck & Manager').click();
    await root.getByRole('searchbox', { name: 'Search slides' }).fill('inverse');
    await capture(teacher, 'search');
    await expect(root.locator('.slide-match')).toContainText('inverse operation');
    const query = root.getByRole('searchbox', { name: 'Search slides' });
    await query.fill('2x+6=18');
    await expect(root.locator('.page-card')).toHaveCount(1);
    await query.fill('wrong subject');
    await expect(root.locator('.slide-empty')).toBeVisible();
    await query.fill('');
    await root.locator('.tag-suggestions button').first().click();
    await expect.poll(async () => (await board(student)).pages[0].tags.length).toBe(1);
    await teacher.keyboard.press('Escape');
    await tool('Menu').click();
    await tool('Presentation mode').click();
    await expect(tool('Exit presentation mode')).toBeVisible();
    await expect.poll(() => root.evaluate(host => {
      const component = (window as any).ng.getComponent(host);
      const bounds = component.boundsForElements(component.elements.map((item: {id: string}) => item.id));
      const camera = host.querySelector('[boardCamera]')!.getBoundingClientRect();
      const canvas = host.querySelector('canvas.whiteboard-canvas')!.getBoundingClientRect();
      const workLeft = canvas.left + component.panX() + bounds.x * component.zoom();
      const workBottom = canvas.top + component.panY() + (bounds.y + bounds.height) * component.zoom();
      return workLeft >= camera.right || workBottom <= camera.top;
    })).toBe(true);
    await capture(teacher, 'present');
    await teacher.setViewportSize({ width: 320, height: 640 });
    await capture(teacher, 'narrow');
    await expect(tool('Exit presentation mode')).toBeInViewport({ ratio: 1 });
    await expect(tool('Hide presentation controls')).toBeInViewport({ ratio: 1 });
    await tool('Hide presentation controls').click();
    await expect(root.locator('.canvas-floating-zoom')).toBeHidden();
    await expect(root.locator('.presentation-controls button')).toHaveCount(1);
    await capture(teacher, 'clean');
    await teacher.keyboard.press('h');
    await tool('Exit presentation mode').click();
    await teacher.setViewportSize({ width: 1366, height: 768 });
    await expect(tool('Writing Pen')).toHaveAttribute('aria-pressed','true');
    for (const page of [student, teacher]) {
      const preview = page.locator('sfu-lesson-camera');
      await expect.poll(() => preview.locator('video').evaluate((el: HTMLVideoElement) => el.videoWidth > 0 && el.getVideoPlaybackQuality().totalVideoFrames > 0)).toBe(true);
      const move = preview.getByRole('button', { name: 'Move camera preview' });
      const box = (await move.boundingBox())!;
      const surface = (await page.locator('.whiteboard-surface').boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(surface.x + surface.width - 40, surface.y + 40, { steps: 5 });
      await page.mouse.up();
      await expect(preview).toHaveAttribute('data-corner', 'top-right');
      await move.press('ArrowDown');
      await move.press('ArrowLeft');
      await move.click();
      await expect(preview).toHaveAttribute('data-corner','top-left');
      await move.press('ArrowRight');
      await expect(preview).toHaveAttribute('data-corner','top-right');
      await preview.getByRole('button', { name: 'Hide camera preview' }).click();
      await expect(preview.locator('video')).toHaveCount(0);
      const otherCamera = (page === teacher ? student : teacher).locator('sfu-lesson-camera video');
      await expect(otherCamera).toBeVisible();
      const frameCount = () => otherCamera.evaluate((video: HTMLVideoElement) => video.getVideoPlaybackQuality().totalVideoFrames);
      const lastFrame = await frameCount();
      await expect.poll(frameCount).toBeGreaterThan(lastFrame);
      await preview.getByRole('button', { name: 'Show camera preview' }).click();
      await expect(preview.locator('video')).toBeInViewport();
      await move.press('ArrowLeft');
      await move.press('ArrowDown');
    }
    await tool('Menu').click();
    await tool('Study notes').click();
    const dialog = teacher.getByRole('dialog', { name: 'Study notes' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Lesson summary')).toHaveValue(/inverse|isolate/);
    await expect(dialog.getByLabel('Formulas and equations')).toHaveValue(/2x \+ 6 = 18/);
    await expect(dialog.getByLabel('Worked examples')).toHaveValue(/x = 6/);
    await expect(dialog.getByLabel('Practice questions')).toHaveValue(/2x \+ 6 = 20/);
    await expect(dialog.getByLabel('Topics')).toHaveValue('linear equations');
    await capture(teacher, 'notes');
    await teacher.setViewportSize({ width: 320, height: 640 });
    await expect(dialog.getByRole('button', { name: 'Share with class' })).toBeInViewport({ ratio: 1 });
    await capture(teacher, 'notes-mobile');
    await teacher.setViewportSize({ width: 1366, height: 768 });
    await dialog.getByLabel('Practice questions').fill('Check your solution using substitution.');
    await dialog.getByRole('button', { name: 'Share with class' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    const before = await board(teacher);
    const [pdf] = await Promise.all([teacher.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PDF' }).click()]);
    await pdf.saveAs(info.outputPath('lesson.pdf'));
    const bytes = await readFile(info.outputPath('lesson.pdf'));
    expect(bytes.subarray(0,5).toString()).toBe('%PDF-');
    expect(bytes.toString('latin1')).toContain('/Count 2');
    expect(bytes.toString('latin1')).toContain('/Width 1190 /Height 1684');
    expect(bytes.toString('latin1')).toContain('/Width 1600 /Height 1000');
    expect((await board(teacher)).pages[0].elements).toEqual(before.pages[0].elements);
    await dialog.getByRole('button', { name: 'Share with class' }).click();
    await dialog.getByRole('button', { name: 'Confirm sharing' }).click();
    await expect(dialog.getByRole('status')).toContainText('shared in class materials');
    await teacher.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(tool('Menu')).toBeFocused();
    await student.getByRole('button', { name: 'Open class materials' }).click();
    const panel = student.locator('#lesson-panel');
    await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
    const shared = panel.locator('.material-row').filter({hasText: /study[\s_-]+notes/i}).first();
    await expect(shared).toBeVisible();
    const [download] = await Promise.all([student.waitForEvent('download'),shared.getByRole('button',{name:'Save',exact:true}).click()]);
    await download.saveAs(info.outputPath('student-copy.pdf'));
    expect((await readFile(info.outputPath('student-copy.pdf'))).equals(bytes)).toBe(true);
    await student.keyboard.press('Escape');
    const people = teacher.getByRole('button', { name: /^Participants \(/ });
    await people.click();
    await teacher.getByRole('combobox', { name: 'Whiteboard mode' }).selectOption('draw');
    await teacher.getByRole('button', { name: /^Allow .+ to control the whiteboard$/ }).click();
    await expect(viewer.getByRole('button', {name:'Writing Pen'})).toBeEnabled();
    await pointerStroke(student, 1);
    await expect.poll(() => elementCount(teacher)).toBe(7);
    await teacher.locator('.board-activity summary').click();
    await expect(teacher.locator('.activity-row')).toContainText('1 pen edit');
    await expect(teacher.locator('.activity-row')).toContainText('1 slide');
    await expect(teacher.locator('.activity-row time')).toHaveAttribute('datetime', /T/);
    await expect(teacher.locator('.activity-header strong')).toHaveText('1 edit');
    await capture(teacher, 'activity');
    await expect(student.locator('.board-activity')).toHaveCount(0);
    await expect(viewer.getByRole('button',{name:'Study notes'})).toHaveCount(0);
    await teacher.keyboard.press('Escape');
    await tool('Menu').click();
    await tool('Study notes').click();
    await dialog.getByLabel('Lesson summary').fill('Keep this teacher edit.');
    await pointerStroke(student, 3);
    await expect(dialog.getByRole('button', { name: 'Refresh slides' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Share with class' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Refresh slides' }).click();
    await expect(dialog.getByLabel('Lesson summary')).toHaveValue('Keep this teacher edit.');
    await expect(dialog.getByRole('button', { name: 'Share with class' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close study notes' }).click();
    await expect(dialog).toBeHidden();
    await root.getByRole('button',{name:'End turn'}).click();
    await tool('Menu').click();
    await tool('Subject templates').click();
    await root.getByRole('searchbox',{name:'Search templates'}).fill('bisector');
    const match = root.locator('.subject-template-card');
    await expect(match).toHaveCount(1);
    await capture(teacher,'subjects');
    await match.getByRole('button',{name:'New page'}).click();
    await expect.poll(async () => (await board(teacher)).pages.length).toBe(2);
    // Ending the student turn returns the student to the live stage.
    await expect(viewer).toHaveCount(0);
    await expect(student.locator('sfu-lesson-camera')).toHaveCount(0);
    await teacher.getByRole('button', { name: 'Open class actions', exact: true }).click();
    await teacher.getByRole('menuitem', { name: 'Share whiteboard', exact: true }).click();
    const stageCamera = student.locator('sfu-lesson-camera.stage-camera video');
    await expect(stageCamera).toBeInViewport({ ratio: 1 });
    await expect.poll(() => stageCamera.evaluate((video: HTMLVideoElement) => video.videoWidth)).toBeGreaterThan(0);
    await expect.poll(() => student.locator('video.stage-video').evaluate((video: HTMLVideoElement) =>
      video.videoWidth > 0 && video.srcObject !== document.querySelector<HTMLVideoElement>('.stage-camera video')!.srcObject
    )).toBe(true);
    await capture(student, 'broadcast');
    await teacher.getByRole('button', { name: 'Open class actions', exact: true }).click();
    await teacher.getByRole('menuitem', { name: 'Stop whiteboard', exact: true }).click();
    await expect(stageCamera).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await room.close(); }
});
