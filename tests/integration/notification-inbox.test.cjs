'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { startBookingStack } = require('../browser/helpers/booking-stack.cjs');

test('notification inbox uses real owned updates and persists reads across sessions', { timeout: 180000 }, async t => {
  const stack = await startBookingStack(); t.after(() => stack.stop());
  const db = stack.connection.db, tokens = {};
  async function api(role, method, url, body, status = method === 'POST' ? 201 : 200) {
    const r = await fetch(stack.origin + '/api/v1/' + url, { method, headers: { 'content-type': 'application/json', ...(tokens[role] ? { authorization: 'Bearer ' + tokens[role] } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const value = await r.json(); assert.equal(r.status, status, url + ' ' + JSON.stringify(value));
    if(url.startsWith('notifications/inbox') && status<300) assert.match(r.headers.get('cache-control'),/no-store/);
    return value.data ?? value;
  }
  for (const role of ['student','teacher','other']) tokens[role] = (await api('', 'POST', 'auth/login', { email: stack.users[role].email, password: stack.password }, 200)).accessToken;
  await api('', 'GET', 'notifications/inbox', undefined, 401);
  assert.deepEqual(await api('student','GET','notifications/inbox'), []);
  const offer = await api('teacher','POST','bookings/teacher/offers',{ title:'Synthetic inbox lesson',description:'Isolated notification verification.',durationMinutes:30,amountMinor:0,currency:'EUR',active:true });
  const slot = await api('teacher','POST','bookings/teacher/slots',{ offerId:offer.id, startsAt:new Date(Math.ceil((Date.now()+96*3600000)/300000)*300000).toISOString() });
  const order = await api('student','POST',`bookings/slots/${slot.id}/reserve`,{ requestId:randomUUID(),expectedTotalMinor:0,expectedOfferVersion:offer.version,billing:{name:'Synthetic learner',email:stack.users.student.email,address:'12 Test Street',countryCode:'GB',vatNumber:''} });
  // A captured payment awaiting review is not proof that a lesson was confirmed.
  const original = await db.collection('booking_orders').findOne({_id:order.id}); assert.ok(original);
  await db.collection('booking_orders').insertOne({...original,_id:'review-only',requestId:randomUUID(),status:'payment_review',paidAt:new Date(),cancelledAt:undefined});
  const makeNotice = (id, userId, extra={}) => ({_id:id,userId,batchId:order.batchId,sessionId:order.sessionId,kind:'rescheduled',title:'Class rescheduled',body:'Open your calendar for the updated time.',availableAt:new Date(),emailStatus:'sent',...extra});
  await db.collection('class_notices').insertMany([
    makeNotice('own',stack.users.student.id),makeNotice('foreign',stack.users.other.id),
    makeNotice('future',stack.users.student.id,{availableAt:new Date(Date.now()+86400000)}),
    makeNotice('void',stack.users.student.id,{emailStatus:'void'}),
  ]);
  const student = await api('student','GET','notifications/inbox');
  assert.equal(student.length,2); assert.ok(student.some(n=>n.id===`booking:${order.id}:confirmed`)); assert.ok(student.some(n=>n.id==='class:own'));
  assert.ok(student.every(n=>!n.readAt));
  const teacher = await api('teacher','GET','notifications/inbox');
  assert.ok(teacher.some(n=>n.id===`booking:${order.id}:confirmed` && n.path==='/teacher/bookings'));
  await api('student','POST','notifications/inbox/read',{ids:['class:own','class:foreign']},400);
  assert.equal((await db.collection('class_notices').findOne({_id:'own'})).readAt,undefined);
  for (const ids of [[],['class:own','class:own'],Array.from({length:51},(_,i)=>'class:'+i),['class:future'],['class:void']]) await api('student','POST','notifications/inbox/read',{ids},400);
  await api('student','POST','notifications/inbox/read',{ids:student.map(n=>n.id)});
  assert.ok((await db.collection('class_notices').findOne({_id:'own'})).readAt instanceof Date);
  tokens.student=(await api('','POST','auth/login',{email:stack.users.student.email,password:stack.password},200)).accessToken;
  assert.ok((await api('student','GET','notifications/inbox')).every(n=>!!n.readAt));
  assert.ok((await api('teacher','GET','notifications/inbox')).every(n=>!n.readAt),'read receipts must be per account');
  assert.ok((await api('other','GET','notifications/inbox')).every(n=>n.id==='class:foreign'&&!n.readAt));
  await db.collection('class_notices').insertOne(makeNotice('new-arrival',stack.users.student.id));
  await api('student','POST','notifications/inbox/read',{ids:student.map(n=>n.id)});
  assert.ok(!(await api('student','GET','notifications/inbox')).find(n=>n.id==='class:new-arrival').readAt,'a new arrival must stay unread');
  const user = await db.collection('users').findOne({email:stack.users.teacher.email});
  await db.collection('users').updateOne({_id:user._id},{$push:{tutorOnboardingNotices:{id:'review-update',title:'Teaching profile approved',body:'Your application was approved.',status:'approved',createdAt:new Date().toISOString()}}});
  assert.ok((await api('teacher','GET','notifications/inbox')).some(n=>n.id==='tutor:review-update'));
  await api('teacher','POST','notifications/inbox/read',{ids:['tutor:review-update']});
  assert.ok((await api('teacher','GET','tutor-application/notices')).find(n=>n.id==='review-update').readAt,'legacy application updates share read status');
  await api('student','POST',`bookings/orders/${order.id}/cancel`,{requestId:randomUUID(),reason:'Synthetic cancellation test.'});
  const cancelled = await api('student','GET','notifications/inbox');
  assert.ok(cancelled.some(n=>n.id===`booking:${order.id}:cancelled`&&!n.readAt));
  assert.ok(!cancelled.some(n=>n.id===`booking:${order.id}:confirmed`),'a cancelled booking must not be presented as confirmed');
});
