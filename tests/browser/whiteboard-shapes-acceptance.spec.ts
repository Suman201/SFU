import { selectAccountSection } from './helpers/settings-navigation';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClassroomHarness, enterTeacherClassroom, enterStudentClassroom, board, assertBoardsEqual, waitJoined } from './helpers/whiteboard-classroom';

// Real backend, database, teacher/student sockets and UI; no component or HTTP mocks.
test('expanded shape library, attached connectors and exports work in a shared lesson', async ({}, info) => {
  const harness=await createClassroomHarness({batchName:'Shape library '+randomUUID()});
  const {teacher,student,urlFor}=harness;
  const root=teacher.locator('sfu-whiteboard'), canvas=root.locator('canvas.whiteboard-canvas');
  const folder=path.resolve('reports/p0-whiteboard/shape-evidence'); await mkdir(folder,{recursive:true});
  const errors:string[]=[]; for (const page of [teacher,student]) page.on('pageerror',error => errors.push(error.message));
  const shapes=async () => { const state=await board(teacher); return state.pages.find((page:any) => page.id===state.activePageId).elements; };
  const point=async (x:number,y:number) => { await canvas.scrollIntoViewIfNeeded(); const box=(await canvas.boundingBox())!; const state=await board(teacher), view=state.pages.find((page:any) => page.id===state.activePageId).view; return {x:box.x+view.panX+x*view.zoom,y:box.y+view.panY+y*view.zoom}; };
  const library=() => root.getByRole('dialog',{name:'Shape library',exact:true});
  const open=async () => { await root.getByRole('button',{name:'Shape options',exact:true}).click(); await expect(library()).toBeVisible(); };
  const choose=async (name:string) => { await open(); await library().getByRole('button',{name:'All',exact:true}).click(); await library().getByRole('searchbox',{name:'Search shapes',exact:true}).fill(name); await library().getByRole('button',{name,exact:true}).click(); };
  const audit=async (selector:string) => { const result=await new AxeBuilder({page:teacher}).include(selector).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze(); expect(result.violations.map(({id,nodes}) => ({id,nodes:nodes.map(node => ({target:node.target,detail:node.failureSummary}))}))).toEqual([]); };
  try {
    await enterTeacherClassroom(teacher,urlFor('teacher')); await enterStudentClassroom(student,urlFor('student'));
    await open();
    await expect(library().getByRole('group',{name:'Available shapes',exact:true}).getByRole('button')).toHaveCount(54);
    await library().getByRole('button',{name:'Flowchart',exact:true}).click();
    await expect(library().getByRole('button',{name:'Database',exact:true})).toBeVisible();
    await expect(library().getByRole('button',{name:'Diamond',exact:true})).toBeVisible();
    await library().getByRole('button',{name:'All',exact:true}).click();
    await library().getByRole('searchbox',{name:'Search shapes',exact:true}).fill('not a shape');
    await expect(library()).toContainText('No shapes found');
    await library().getByRole('searchbox',{name:'Search shapes',exact:true}).fill('bracket');
    await expect(library().getByRole('button',{name:'Left square bracket',exact:true})).toBeVisible();
    const bracket=library().getByRole('button',{name:'Left square bracket',exact:true}); await bracket.focus(); await bracket.press('ArrowRight');
    await expect(library().getByRole('button',{name:'Right square bracket',exact:true})).toBeFocused();
    await library().getByRole('searchbox',{name:'Search shapes',exact:true}).fill('');
    for (const theme of ['light','dark']) {
      await teacher.keyboard.press('Escape');
      await teacher.setViewportSize({width:1440,height:1000});
      await teacher.goto(new URL('/account/settings',urlFor('teacher')).toString());
      await selectAccountSection(teacher, 'preferences');
      await teacher.getByRole('combobox',{name:'Appearance',exact:true}).selectOption(theme);
      await teacher.getByRole('button',{name:'Save preferences',exact:true}).click();
      await expect(teacher.getByRole('status')).toContainText('Preferences saved');
      await teacher.goto(urlFor('teacher'));
      await teacher.getByRole('button',{name:/^(?:Start|Enter) Live Class$/}).click();
      await expect(teacher.locator('.teacher-preflight-backdrop')).toHaveCount(0); await waitJoined(teacher,'teacher');
      await expect(teacher.locator('html')).toHaveAttribute('data-theme',theme);
      await open(); await library().getByRole('button',{name:'All',exact:true}).click();
      await library().getByRole('searchbox',{name:'Search shapes',exact:true}).fill('');
      for (const width of [1440,390]) {
        await teacher.setViewportSize({width,height:1000}); await audit('.shape-library-panel');
        const rect=await library().boundingBox(); expect(rect!.x).toBeGreaterThanOrEqual(0); expect(rect!.x+rect!.width).toBeLessThanOrEqual(width+1);
        expect(await teacher.evaluate(() => document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
        await teacher.screenshot({path:path.join(folder,`library-${theme}-${width}.png`),fullPage:true,animations:'disabled'});
      }
    }
    await teacher.setViewportSize({width:1440,height:1000}); await teacher.keyboard.press('Escape');
    await expect(root.getByRole('button',{name:'Shape options',exact:true})).toBeFocused();

    await choose('Rectangle'); let click=await point(65,65); await teacher.mouse.click(click.x,click.y);
    await expect.poll(async () => (await shapes()).length).toBe(1); const first=(await shapes())[0];
    expect(first.to.x-first.from.x).toBe(160); await assertBoardsEqual(teacher,student);
    await choose('Speech bubble'); click=await point(380,65); await teacher.mouse.click(click.x,click.y);
    const bubble=(await shapes()).at(-1); const properties=root.getByRole('region',{name:'Shape properties',exact:true});
    await properties.getByRole('button',{name:'Edit text',exact:true}).click();
    await root.getByRole('textbox',{name:'Whiteboard text',exact:true}).fill('Share an idea');
    await root.getByRole('textbox',{name:'Whiteboard text',exact:true}).press('Enter');
    await properties.locator('summary').click();
    await properties.getByRole('combobox',{name:'Shape border style',exact:true}).selectOption('dashed');
    await properties.getByRole('spinbutton',{name:'Shape border width',exact:true}).fill('4'); await properties.getByRole('spinbutton',{name:'Shape border width',exact:true}).press('Tab');
    await properties.getByRole('slider',{name:'Shape opacity',exact:true}).focus(); await teacher.keyboard.press('Home'); for(let i=0;i<5;i++) await teacher.keyboard.press('ArrowRight'); await teacher.keyboard.press('Tab');
    await properties.getByRole('button',{name:'Add fill',exact:true}).click();
    await expect.poll(async () => (await shapes()).find((shape:any) => shape.id===bubble.id)?.opacity).toBe(.6);
    await assertBoardsEqual(teacher,student); await audit('.shape-properties');
    await properties.getByRole('button',{name:'Change shape',exact:true}).click();
    const replacement=root.getByRole('dialog',{name:'Change shape',exact:true});
    await replacement.getByRole('searchbox',{name:'Search shapes',exact:true}).fill('Cloud'); await replacement.getByRole('button',{name:'Cloud',exact:true}).click();
    await expect.poll(async () => (await shapes()).find((shape:any) => shape.id===bubble.id)?.shape).toBe('cloud');
    expect((await shapes()).find((shape:any) => shape.id===bubble.id).text).toBe('Share an idea');
    await teacher.screenshot({path:path.join(folder,'styled-callout.png'),fullPage:true});

    await choose('Elbow connector'); const from=await point(225,120), to=await point(380,120);
    await teacher.mouse.move(from.x,from.y); await teacher.mouse.down(); await teacher.mouse.move(to.x,to.y,{steps:12}); await teacher.mouse.up();
    const link=(await shapes()).find((shape:any) => shape.shape==='elbow-connector'); expect(link.fromBinding.elementId).toBe(first.id); expect(link.toBinding.elementId).toBe(bubble.id);
    await root.getByRole('button',{name:'Select and move',exact:true}).click();
    click=await point(130,100); await teacher.mouse.click(click.x,click.y);
    await teacher.mouse.move(click.x,click.y); await teacher.mouse.down(); await teacher.mouse.move(click.x+45,click.y+30,{steps:8}); await teacher.mouse.up();
    await expect.poll(async () => (await shapes()).find((shape:any) => shape.id===link.id).from).toEqual({x:270,y:150});
    await assertBoardsEqual(teacher,student);
    await root.getByRole('button',{name:'Undo',exact:true}).click(); await expect.poll(async () => (await shapes()).find((shape:any) => shape.id===link.id).from).toEqual({x:225,y:120});
    await root.getByRole('button',{name:'Redo',exact:true}).click(); await assertBoardsEqual(teacher,student);
    await teacher.screenshot({path:path.join(folder,'attached-connector.png'),fullPage:true});

    // Native drag-and-drop from the library goes through the same validated board command path.
    await open(); await library().getByRole('searchbox',{name:'Search shapes',exact:true}).fill('Database');
    const drop=await point(620,260), tile=library().getByRole('button',{name:'Database',exact:true});
    await tile.dragTo(root.locator('.shape-dropdown-overlay').last(),{targetPosition:{x:drop.x,y:drop.y}});
    await expect.poll(async () => (await shapes()).some((shape:any) => shape.shape==='database')).toBe(true); await assertBoardsEqual(teacher,student);

    const transparent=teacher.waitForEvent('download'); await root.getByRole('button',{name:'Menu',exact:true}).click(); await root.getByRole('button',{name:'Export page PDF',exact:true}).click();
    await (await transparent).saveAs(path.join(folder,'shape-library-transparent.pdf'));
    await canvas.focus(); await teacher.keyboard.press('ControlOrMeta+a');
    if (!await properties.getByRole('slider',{name:'Shape opacity'}).isVisible()) await properties.locator('summary').click();
    // Ensure a real range-value change even when the first selected shape is already fully opaque.
    await properties.getByRole('slider',{name:'Shape opacity',exact:true}).focus(); await teacher.keyboard.press('Home'); await teacher.keyboard.press('End'); await teacher.keyboard.press('Tab');
    await expect.poll(async () => (await shapes()).every((shape:any) => shape.opacity===1)).toBe(true);
    const download=teacher.waitForEvent('download'); await root.getByRole('button',{name:'Menu',exact:true}).click(); await root.getByRole('button',{name:'Export page PDF',exact:true}).click();
    const file=await download; await file.saveAs(path.join(folder,'shape-library.pdf')); const bytes=await readFile(path.join(folder,'shape-library.pdf')); expect(bytes.subarray(0,5).toString()).toBe('%PDF-'); expect(bytes.toString('latin1')).toContain('(Share');
    await teacher.getByRole('button', { name: 'Board history', exact: true }).click();
    await teacher.getByRole('button',{name:'Save checkpoint',exact:true}).click();
    await expect.poll(() => teacher.locator('sfu-teacher-class-session').evaluate(element => (window as any).ng.getComponent(element).whiteboardMemorySaveState())).toBe('saved');
    const saved=await shapes();
    await teacher.goto(urlFor('teacher')); await teacher.getByRole('button',{name:/^(?:Start|Enter) Live Class$/}).click(); await expect(teacher.locator('.teacher-preflight-backdrop')).toHaveCount(0); await waitJoined(teacher,'teacher');
    await expect.poll(() => shapes()).toEqual(saved);
    expect(errors).toEqual([]);
  } finally { await harness.close(); }
});
