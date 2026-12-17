import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import AxeBuilder from '@axe-core/playwright';
import { board, createClassroomHarness, enterStudentClassroom, enterTeacherClassroom, login, seedClassroom } from './helpers/whiteboard-classroom';

async function peer(batchId: string) {
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!).asPromise();
  try {
    const db = connection.db!;
    const user = await db.collection('users').findOne({ email: 'student.one@example.com' });
    const enrollment = await db.collection('student_enrollments').findOne({ batchId });
    if (!user || !enrollment) throw new Error('Missing classroom fixture');
    const _id = new mongoose.Types.ObjectId();
    const email = randomUUID() + '@example.com';
    await db.collection('users').insertOne({ _id, name: 'Jamie', email, displayName: 'Jamie',
      roles: ['STUDENT'], status: 'active', permissions: user.permissions, disabled: false,
      passwordHash: user.passwordHash, refreshTokenIds: [] });
    const row = { ...enrollment, _id: randomUUID(), studentId: String(_id), studentName: 'Jamie', studentEmail: email };
    await db.collection<typeof row>('student_enrollments').insertOne(row);
    return { email, id: String(_id) };
  } finally { await connection.close(); }
}

async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}


test('teaching tools protect answer keys, reuse lessons, link measurements and isolate live group work', async ({}, info) => {
  test.setTimeout(320000);
  const calls: string[] = [];
  // Exercise the server adapter deterministically without downloading a model on CI.
  const model = createServer(async (req,res) => {
    const chunks: Buffer[] = [];
    for await (const part of req) chunks.push(part);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    calls.push(body.messages[1].content);
    const result = body.format.properties.steps ? { steps: ['Subtract 6 from each side.', 'Divide both sides by 2. The result is x = 4.'] } :
      { questions: [{ question: 'What is the value of x?', answer: '4' }, { question: 'What is 2x?', answer: '8' }] };
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({message:{content:JSON.stringify(result)}}));
  });
  model.listen(0,'127.0.0.1');
  await once(model,'listening');
  const prior = [process.env.WHITEBOARD_AI_URL,process.env.WHITEBOARD_AI_MODEL];
  process.env.WHITEBOARD_AI_URL = 'http://127.0.0.1:' + (model.address() as AddressInfo).port;
  process.env.WHITEBOARD_AI_MODEL = 'classroom-fixture';
  let room: Awaited<ReturnType<typeof createClassroomHarness>> | undefined;
  try {
    room = await createClassroomHarness({ frontendPort: 4590, backendPort: 3490, batchName: 'Studio ' + randomUUID(),
      teacherDevice: { hasTouch: true, viewport: { width: 1366, height: 900 } } });
    const { student, teacher, teacherTokens, studentTokens, fixture, stack, urlFor } = room;
    const errors: string[] = [];
    for (const page of [teacher,student]) page.on('pageerror', e => errors.push(e.message));
    const extra = await peer(fixture.batchId);
    const peerAuth = await login(stack.nodeAUrl,extra.email,'Password@12345');
    const request = (token: string, path: string, method = 'GET', body?: unknown, target = fixture) =>
      fetch(stack.nodeAUrl + '/api/v1/class-sessions/' + target.sessionId + '/whiteboard/studio/' + path + '?batchId=' + target.batchId, {
        method, headers: { authorization: 'Bearer ' + token, 'content-type':'application/json' },
        body: body ? JSON.stringify(body) : undefined
      });
    const data = async (response: Response) => {
      expect(response.ok, response.status + ' on ' + response.url).toBeTruthy();
      return (await response.json()).data;
    };
    await enterTeacherClassroom(teacher,urlFor('teacher'));
    await enterStudentClassroom(student,urlFor('student'));
    const t = teacherTokens.accessToken, s = studentTokens.accessToken;
    const root = (page: Page) => page.locator('sfu-teaching-studio > dialog[open]');
    const tools = root(teacher), viewer = root(student);
    const button = (page: Page, name: string) => root(page).getByRole('button',{name,exact:true});
    const close = async (page: Page) => {
      await button(page,'Close tools').click();
      await expect(root(page)).toHaveCount(0);
      await expect(page.locator('sfu-whiteboard')).toHaveCount(1);
    };
    const capture = async (page: Page, name: string, scan = false) => {
      await page.mouse.move(1,1);
      await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
      expect(await root(page).evaluate(el => el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      if (scan) {
        const axe = await new AxeBuilder({page}).include('sfu-teaching-studio > dialog[open]').analyze();
        expect(axe.violations.filter(v => ['critical','serious'].includes(v.impact ?? '')).map(v=>[v.id,v.nodes.map(n=>n.html)])).toEqual([]);
      }
    };
    expect((await request(s,'library')).status).toBe(403);
    expect((await request(s,'draft','POST',{kind:'math',text:'1+1'})).status).toBe(403);
    await menu(teacher,'Teaching tools');
    await tools.getByLabel('Problem',{exact:true}).fill('2x + 6 = 14');
    await tools.getByLabel('Proposed answer',{exact:false}).fill('x = 3');
    await button(teacher,'Check and explain').click();
    await expect(tools.getByText('Check your answer')).toBeVisible();
    await expect(tools.getByText('x = 4',{exact:true})).toBeVisible();
    await expect(tools.getByLabel('AI explanation')).toHaveValue(/Subtract 6/);
    await tools.getByLabel('Proposed answer',{exact:false}).fill('x = 4');
    await button(teacher,'Check and explain').click();
    await expect(tools.getByText('Correct',{exact:true})).toBeVisible();
    await capture(teacher,'math-coach',true);
    await tools.getByLabel('AI explanation').fill('2x + 6 = 14\nSubtract 6 from both sides.\nDivide by 2 to get x = 4.');
    await button(teacher,'Add explanation as slide').click();
    await expect.poll(async () => (await board(student)).pages[1]?.elements.length).toBe(1);
    const lesson = await board(student);
    expect(lesson.pages[1].elements[0].text).toContain('Divide by 2');
    await menu(teacher,'Teaching tools');
    await button(teacher,'My library').click();
    await tools.getByLabel('Lesson title').fill('Solving for x');
    await button(teacher,'Save copy').click();
    await expect(tools.getByLabel('Saved title')).toHaveValue('Solving for x');
    await tools.getByLabel('Saved title').fill('Intro to algebra');
    await button(teacher,'Rename').click();
    await expect(tools.getByText('Lesson renamed.')).toBeVisible();
    await capture(teacher,'library',true);
    const [copy] = await data(await request(t,'library'));
    const another = await seedClassroom({batchName:'Second class ' + randomUUID()});
    expect((await data(await request(t,'library/'+copy.id,'GET',undefined,another))).pages[0].elements[0].text).toContain('Divide by 2');
    expect((await request(s,'library/'+copy.id)).status).toBe(403);
    await close(teacher);
    await menu(teacher,'Teaching tools');
    await button(teacher,'My library').click();
    await tools.getByLabel('Find a saved lesson').fill('algebra');
    await tools.getByText('Intro to algebra',{exact:true}).click();
    await button(teacher,'Insert as new slides').click();
    await expect.poll(async () => (await board(student)).pages[2]?.elements.length).toBe(1);
    const pages = (await board(student)).pages;
    expect(pages[2].elements[0].id).not.toBe(pages[1].elements[0].id);
    await menu(teacher,'Class quiz');
    await expect(tools.getByLabel('Lesson text')).toHaveValue(/2x/);
    await tools.getByLabel('Question count').selectOption({label:'2 questions'});
    await button(teacher,'Generate quiz').click();
    await expect(tools.getByLabel('Question 1',{exact:true})).toHaveValue(/value of x/);
    await tools.getByLabel('Question 1',{exact:true}).fill('Solve for x in 2x + 6 = 14.');
    await capture(teacher,'quiz-draft');
    await button(teacher,'Publish quiz').click();
    await expect(tools.getByText('Quiz in progress')).toBeVisible();
    const quiz = await data(await request(s,'quiz'));
    expect(quiz.key).toBeUndefined();
    expect(quiz.responses).toBeUndefined();
    expect((await request(s,'quiz/'+quiz.id+'/close','POST',{})).status).toBe(403);
    await student.setViewportSize({width:390,height:844});
    await menu(student,'Class quiz');
    await viewer.getByLabel('Your answer 1').fill('4');
    await viewer.getByLabel('Your answer 2').fill('8');
    await capture(student,'quiz-phone',true);
    await button(student,'Submit answers').click();
    await expect(viewer.getByText(/Answers submitted/)).toBeVisible();
    expect((await request(s,'quiz/'+quiz.id,'PUT',{answers:['4','8']})).status).toBe(409);
    expect((await data(await request(peerAuth.accessToken,'quiz'))).submitted).toBeUndefined();
    await button(teacher,'Refresh').click();
    await expect(tools.getByText('1 response')).toBeVisible();
    await button(teacher,'Close and reveal answers').click();
    await expect(tools.getByText('Quiz closed',{exact:true})).toBeVisible();
    await button(student,'Refresh').click();
    await expect(viewer.getByText('Answer key · 4')).toBeVisible();
    await close(student);
    await student.setViewportSize({width:1280,height:820});
    expect(calls.length).toBe(3);
    expect(calls.join(' ')).not.toContain('example.com');
    await button(teacher,'Geometry lab').click();
    const canvas = tools.locator('canvas[aria-label="Linked construction"]');
    const box = (await canvas.boundingBox())!;
    const drag = async (x: number, y: number) => {
      await teacher.mouse.move(box.x+box.width*260/600,box.y+box.height*50/420);
      await teacher.mouse.down();
      await teacher.mouse.move(box.x+box.width*x/600,box.y+box.height*y/420,{steps:15});
      await teacher.mouse.up();
    };
    await drag(300,130);
    await expect(tools.getByRole('status')).toContainText('Area 20 u²');
    await capture(teacher,'triangle',true);
    await teacher.setViewportSize({width:1024,height:768});
    await teacher.evaluate(() => document.documentElement.dataset['theme']='dark');
    await capture(teacher,'triangle-dark');
    await button(teacher,'Add construction as slide').click();
    await expect.poll(async () => (await board(student)).pages[3]?.elements.length).toBe(1);
    const shape = (await board(student)).pages[3].elements[0];
    expect(shape.linked.kind).toBe('triangle');
    await teacher.getByRole('button',{ name:'Edit construction' }).click();
    await button(teacher,'Circle').click();
    const rim = tools.getByLabel('B x',{exact:true});
    await expect(rim).toHaveValue('10');
    await rim.fill('7');
    await rim.press('Enter');
    await expect(rim).toHaveValue('10');
    await rim.fill('9');
    await rim.press('Tab');
    await expect(rim).toHaveValue('9');
    await expect(tools.getByRole('status')).toContainText('Diameter 4');
    await teacher.setViewportSize({width:390,height:844});
    await capture(teacher,'circle-phone',true);
    await button(teacher,'Update construction').click();
    await expect.poll(async () => (await board(student)).pages[3].elements[0].linked.kind).toBe('circle');
    expect((await board(student)).pages[3].elements[0].id).toBe(shape.id);
    await teacher.setViewportSize({width:1366,height:900});
    await teacher.evaluate(() => document.documentElement.dataset['theme']='light');
    await menu(teacher,'Breakout boards');
    await expect(tools.getByLabel('Group 1 name')).toBeVisible();
    await capture(teacher,'assign');
    await button(teacher,'Start breakout').click();
    await expect(tools.getByText('Shared with this group and teacher')).toBeVisible();
    const own = await data(await request(s,'groups'));
    const sibling = await data(await request(peerAuth.accessToken,'groups'));
    expect(own.groups.length).toBe(1);
    const url = 'groups/'+own.round+'/'+own.groups[0].id;
    expect(sibling.groups[0].id).not.toBe(own.groups[0].id);
    expect((await request(peerAuth.accessToken,url)).status).toBe(404);
    expect((await request(peerAuth.accessToken,url,'PUT',{})).status).toBe(404);
    await tools.getByLabel('View group').selectOption(own.groups[0].id);
    await menu(student,'Breakout boards');
    const groupBoard = (page:Page) => root(page).locator('sfu-breakout-editor sfu-whiteboard');
    const count = (page:Page) => groupBoard(page).evaluate(el => (window as any).ng.getComponent(el).exportBoardState().pages[0].elements.length);
    const draw = async (page:Page,y:number) => {
      await groupBoard(page).getByRole('button',{name:'Writing Pen',exact:true}).click();
      const area = (await groupBoard(page).locator('canvas.whiteboard-canvas').boundingBox())!;
      await page.mouse.move(area.x+100,area.y+y);
      await page.mouse.down();
      await page.mouse.move(area.x+250,area.y+y+65,{steps:10});
      await page.mouse.move(area.x+340,area.y+y-15,{steps:10});
      await page.mouse.up();
    };
    await expect(viewer.getByText('Shared with this group and teacher')).toBeVisible();
    await Promise.all([draw(teacher,110),draw(student,270)]);
    await expect.poll(() => count(teacher)).toBe(2);
    await expect.poll(() => count(student)).toBe(2);
    await expect.poll(async () => (await data(await request(s,url))).snapshot.pages[0].elements.length).toBe(2);
    const saved = await data(await request(s,url));
    expect((await request(s,url,'PUT',{ revision:0, writeId:randomUUID(), snapshot:saved.snapshot })).status).toBe(409);
    await capture(teacher,'group-teacher');
    await capture(student,'group-student');
    await button(teacher,'Copy to class').click();
    await close(student);
    await expect.poll(async () => (await board(student)).pages.length).toBe(5);
    await expect.poll(async () => (await board(student)).pages[4]?.elements.length).toBe(2);
    await menu(teacher,'Breakout boards');
    await button(teacher,'End breakout').click();
    await button(teacher,'End all groups').click();
    await expect(tools).toHaveCount(0);
    expect((await request(s,url)).status).toBe(404);
    // Create a fresh round with two learners. A stale write to the previous round must never affect it.
    await menu(teacher,'Breakout boards');
    await button(teacher,'Fewer groups').click();
    await button(teacher,'Start breakout').click();
    await expect(tools.getByText('Shared with this group and teacher')).toBeVisible();
    const peerContext = await room.browser.newContext({ permissions:['camera','microphone'], viewport:{width:1100,height:850} });
    try {
      await peerContext.addInitScript(token => sessionStorage.setItem('native-sfu.auth.accessToken',token),peerAuth.accessToken);
      const other = await peerContext.newPage();
      await enterStudentClassroom(other,urlFor('student'));
      await menu(other,'Breakout boards');
      await menu(student,'Breakout boards');
      await expect(root(other).getByText('Shared with this group and teacher')).toBeVisible();
      await expect(viewer.getByText('Shared with this group and teacher')).toBeVisible();
      const fresh = await data(await request(s,'groups'));
      expect(fresh.round).not.toBe(own.round);
      expect(fresh.groups[0].size).toBe(2);
      expect((await request(s,url,'PUT',{revision:saved.revision,writeId:randomUUID(),snapshot:saved.snapshot})).status).toBe(404);
      await Promise.all([draw(student,120),draw(other,260)]);
      await expect.poll(() => count(other)).toBe(2);
      await expect.poll(() => count(student)).toBe(2);
      await expect.poll(() => count(teacher)).toBe(2);
      await capture(teacher,'two-students');
      await button(teacher,'End breakout').click();
      await button(teacher,'End all groups').click();
      await expect(viewer.getByText('The breakout has ended.')).toBeVisible();
      await close(student);
    } finally { await peerContext.close(); }
    await menu(teacher,'Teaching tools');
    await button(teacher,'My library').click();
    await tools.getByText('Intro to algebra',{exact:true}).click();
    await button(teacher,'Delete').click();
    await button(teacher,'Delete copy').click();
    await expect(tools.getByText('Removed the library copy.')).toBeVisible();
    expect((await request(t,'library/'+copy.id)).status).toBe(404);
    await close(teacher);
    await expect.poll(() => board(student)).toEqual(await board(teacher));
    expect(errors).toEqual([]);
  } finally {
    await room?.close();
    model.close();
    for (const [index,key] of ['WHITEBOARD_AI_URL','WHITEBOARD_AI_MODEL'].entries()) {
      if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index];
    }
  }
});
