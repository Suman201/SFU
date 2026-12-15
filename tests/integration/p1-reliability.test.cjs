'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { startBookingStack } = require('../browser/helpers/booking-stack.cjs');

test('class availability, scheduling, worker recovery and complete histories', { timeout: 420000 }, async (t) => {
  const stack = await startBookingStack({ paymentsEnabled: true, debug: Boolean(process.env.PAYMENT_MERGE_DEBUG) });
  t.after(() => stack.stop());
  const tokens = {};
  async function api(name, method, endpoint, data, expected = method === 'POST' ? 201 : 200) {
    const response = await fetch(stack.origin + '/api/v1/' + endpoint, {
      method,
      headers: { 'content-type': 'application/json', ...(tokens[name] ? { authorization: 'Bearer ' + tokens[name] } : {}) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const json = await response.json();
    assert.equal(response.status, expected, endpoint + ': ' + JSON.stringify(json));
    return json.data ?? json;
  }
  for (const [name, user] of Object.entries(stack.users))
    tokens[name] = (await api(name, 'POST', 'auth/login', { email: user.email, password: stack.password }, 200)).accessToken;
  async function batch(currency = 'USD', capacity = 2) {
    const id = randomUUID();
    const startsAt = new Date(Date.now() + 7 * 86400000);
    await stack.bookings.batches.create({
      _id: id, name: 'Payment integration ' + id.slice(0, 6), teacherId: stack.users.teacher.id,
      year: startsAt.getUTCFullYear(), startDate: startsAt, endDate: new Date(startsAt.getTime() + 3600000),
      maxCapacity: capacity, feeAmount: 100, feeMinor: 10000, feeCurrency: currency, status: 'ACTIVE',
    });
    await stack.bookings.classes.create({
      _id: randomUUID(), batchId: id, teacherId: stack.users.teacher.id, title: 'Integration class', sessionNumber: 1,
      scheduledAt: startsAt, durationMinutes: 30, status: 'scheduled', roomId: 'payment-' + id,
      chatChannelId: 'chat-' + id, whiteboardChannelId: 'board-' + id,
    });
    return id;
  }
  function reservation(name) {
    return { requestId: randomUUID(), expectedTotalMinor: 12000, billing: {
      name: 'Synthetic learner', email: stack.users[name].email, address: '123 Test Street', countryCode: 'US', vatNumber: '',
    } };
  }
  const settings = await api('admin', 'GET', 'admin/finance/settings');
  await api('admin', 'PATCH', 'admin/finance/settings', {
    version: settings.version, commissionBps: 1500, holdDays: 0, minimumPayoutMinor: 100, enabledCurrencies: ['USD'], teacherOverrides: [],
  });
  const direct = (batchId, name = 'student', status = 201) =>
    stack.withDirectCheckout(() => api(name, 'POST', 'payments/checkout', { batchId }, status));
  const db = stack.connection.db;
  const teacherId = stack.users.teacher.id;
  const studentId = stack.users.student.id;
  const payments = db.collection('payments');
  const ledger = db.collection('ledger_entries');
  const classes = db.collection('class_sessions');
  const year = new Date().getUTCFullYear() + 1;
  const profile = () => api('student', 'GET', 'teachers/' + teacherId + '/profile');
  async function listing(availability, zone = 'UTC') {
    const result = await api('student', 'GET', 'teachers?availability=' + availability + '&timeZone=' + encodeURIComponent(zone));
    return result.teachers.find(row => row.teacherId === teacherId);
  }

  await t.test('open classes match the actual next session in the learner zone and exclude private and cancelled classes', async () => {
    const id = await batch();
    const update = fields => stack.bookings.batches.updateOne({ _id: id }, { $set: fields });
    await update({ isPrivateBooking: true });
    assert.equal(await listing('open'), undefined);
    assert.equal((await profile()).batches.length, 0);
    const when = new Date(Date.UTC(year, 0, 1, 2));
    when.setUTCDate(when.getUTCDate() + (6 - when.getUTCDay()));
    await update({ isPrivateBooking: false, startDate: when, endDate: new Date(+when + 7200000) });
    await classes.updateOne({ batchId: id }, { $set: { scheduledAt: when } });
    const match = await listing('morning', 'Asia/Kolkata');
    assert.equal(match.activePublicBatchCount, 1);
    assert.equal(match.nextPublicBatchStartAt, when.toISOString());
    assert.equal((await listing('evening', 'America/Los_Angeles')).teacherId, teacherId);
    assert.equal(await listing('morning', 'America/Los_Angeles'), undefined);
    assert.equal(await listing('weekend', 'America/Los_Angeles'), undefined);
    assert.equal((await listing('weekend')).teacherId, teacherId);
    assert.equal((await profile()).batches[0].startsAt, when.toISOString());
    await api('student', 'GET', 'teachers?availability=morning&timeZone=BadZone', undefined, 400);
    await update({ feeCurrency: null });
    assert.equal(await listing('open'), undefined);
    await update({ paymentReservedCount: 2, feeCurrency: 'USD' });
    assert.equal(await listing('open'), undefined);
    await update({ paymentReservedCount: 0, endDate: new Date(0) });
    assert.equal(await listing('open'), undefined);
    await update({ endDate: new Date(+when + 7200000) });
    await classes.updateOne({ batchId: id }, { $set: { status: 'cancelled' } });
    assert.equal(await listing('open'), undefined);
    assert.equal((await profile()).batches.length, 0);
  });

  await t.test('direct holds block price and capacity edits and expire consistently across all catalogues', async () => {
    const id = await batch();
    const first = await direct(id);
    await direct(id, 'other');
    const catalogue = () => api('other', 'GET', 'bookings/batches/' + id);
    const explore = async () => (await api('other', 'GET', 'student-enrollments/batches')).find(row => row.id === id);
    assert.equal((await catalogue()).placesAvailable, 0);
    assert.equal((await explore()).placesAvailable, 0);
    assert.equal((await explore()).enrolledCount, 0);
    assert.equal(await listing('open'), undefined);
    await api('teacher', 'PATCH', 'teacher/batches/' + id, { maxCapacity: 1 }, 409);
    await api('teacher', 'PATCH', 'teacher/batches/' + id, { feeMinor: 9000 }, 409);
    await payments.updateOne({ _id: first.paymentId }, { $set: { seatHoldUntil: new Date(0) } });
    assert.equal((await catalogue()).placesAvailable, 1);
    assert.equal((await explore()).placesAvailable, 1);
    assert.equal((await listing('open')).activePublicBatchCount, 1);
    assert.equal((await profile()).batches[0].placesAvailable, 1);
    await api('teacher', 'PATCH', 'teacher/batches/' + id, { maxCapacity: 1 });
    assert.equal((await catalogue()).placesAvailable, 0);
  });

  await t.test('simultaneous capacity edit and last-place reservation cannot both consume the seat', async () => {
    const id = await batch();
    await direct(id);
    const call = (name, method, path, body) => fetch(stack.origin + '/api/v1/' + path, {
      method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokens[name] }, body: JSON.stringify(body),
    });
    const [edit, seat] = await Promise.all([
      call('teacher', 'PATCH', 'teacher/batches/' + id, { maxCapacity: 1 }),
      call('other', 'POST', 'bookings/batches/' + id + '/reserve', reservation('other')),
    ]);
    assert.deepEqual([edit.status, seat.status].sort(), edit.ok ? [200, 409] : [201, 409]);
    const current = await stack.bookings.batches.findById(id);
    assert.equal(current.maxCapacity, (current.paymentReservedCount ?? 0) + 1);
  });

  await t.test('lost leases on attempts 1–8 are recoverable, live leases survive and duplicate settlement is idempotent', async () => {
    const { PaymentEventsService } = require('../../apps/backend/dist/payments/payment-events.service.js');
    const worker = stack.app.get(PaymentEventsService);
    const events = db.collection('payment_gateway_events');
    const { paymentId } = await direct(await batch());
    const row = await payments.findOne({ _id: paymentId });
    const docs = Array.from({ length: 9 }, (_, i) => {
      const eventId = randomUUID();
      const event = { kind: 'checkout.completed', eventId, paymentRef: paymentId, sessionId: row.gatewaySessionId,
        gatewayPaymentId: 'test_pi_' + paymentId, amountMinor: row.amountMinor, currency: row.currency, paid: true };
      return { _id: 'test:' + eventId, gateway: 'test', type: event.kind, event, receivedAt: new Date(),
        status: 'processing', attempts: Math.min(i + 1, 8), leaseToken: randomUUID(), leaseUntil: new Date(i === 8 ? Date.now() + 120000 : 0) };
    });
    await events.insertMany(docs);
    await worker.tick();
    const states = await Promise.all(docs.map(row => events.findOne({ _id: row._id })));
    assert.deepEqual(states.map(r => r.status), [...Array(7).fill('done'), 'failed', 'processing']);
    assert.equal(states[7].leaseToken, undefined);
    assert.equal(await worker.countFailed(), 1);
    assert.equal((await worker.retry(docs[7]._id)).status, 'done');
    await assert.rejects(worker.retry(docs[7]._id));
    assert.equal(await worker.countFailed(), 0);
    assert.equal(await ledger.countDocuments({ paymentId, type: 'payment_captured' }), 1);
    assert.equal((await payments.findOne({ _id: paymentId })).enrollmentState, 'granted');
  });

  await t.test('old sessions, recordings, assignments and whiteboards remain searchable, drafts remain private', async () => {
    const id = await batch();
    const sample = await classes.findOne({ batchId: id });
    const docs = Array.from({ length: 501 }, (_, index) => {
      const key = randomUUID();
      const when = new Date(Date.UTC(year - 1, 0, -index, 12));
      return { ...sample, _id: key, sessionNumber: index + 2, title: index === 500 ? 'Historic Geometry' : 'Maths ' + index,
        status: 'completed', scheduledAt: when, completedAt: when, createdAt: when, updatedAt: when,
        roomId: 'room-' + key, chatChannelId: 'chat-' + key, whiteboardChannelId: 'board-' + key };
    });
    await classes.insertMany(docs);
    const oldest = docs.at(-1);
    const date = oldest.scheduledAt.toISOString().slice(0, 10);
    const resource = { sessionId: oldest._id, batchId: id, teacherId, createdAt: oldest.createdAt, updatedAt: oldest.createdAt };
    await db.collection('recordings').insertOne({ ...resource, recordingId: randomUUID(), status: 'ready', scope: 'class', publishedAt: oldest.createdAt });
    await db.collection('class_session_whiteboard_states').insertOne({ ...resource, pages: [{ title: 'Historic diagrams', tags: ['geometry'] }] });
    await db.collection('assignments').insertMany(docs.map((doc, index) => ({
      ...resource, assignmentId: randomUUID(), title: doc.title, updatedAt: doc.updatedAt, status: index === 500 ? 'draft' : 'published',
    })));
    await db.collection('student_enrollments').insertOne({ _id: randomUUID(), studentId, batchId: id, status: 'completed' });
    const search = (args, name = 'teacher') => api(name, 'GET', 'class-library/search?batchId=' + id + '&' + args);
    const page = await search('artifactType=session&limit=10&page=51');
    assert.equal(page.total, 501);
    assert.equal(page.items[0].title, oldest.title);
    assert.equal((await search('artifactType=session&dateFrom=' + date + '&dateTo=' + date)).total, 1);
    assert.equal((await search('artifactType=assignment')).total, 501);
    for (const type of ['session', 'whiteboard', 'recording', 'assignment'])
      assert.equal((await search('artifactType=' + type + '&q=Historic')).total, 1, type);
    assert.equal((await search('artifactType=whiteboard', 'student')).total, 0);
    assert.equal((await search('artifactType=assignment', 'student')).total, 500);
    assert.equal((await search('artifactType=recording', 'student')).total, 1);
    assert.equal((await search('artifactType=session', 'other')).total, 0);
  });

  await t.test('teacher and admin schedules reject overlaps, allow adjacent classes and serialize competing submissions', async () => {
    const schedule = (time, dayOfWeek = 'THURSDAY') => [{ dayOfWeek, startTime: time }];
    const make = (name, time, expected = 201, zone = 'UTC', day = 'THURSDAY') => api('teacher', 'POST', 'teacher/batches', {
      name, year, scheduleTimezone: zone, maxCapacity: 8, feeMinor: 0, schedule: schedule(time, day),
    }, expected);
    const first = await make('First course', '10:00');
    await make('Overlapping course', '10:30', 409);
    const next = await make('Adjacent course', '11:00');
    await api('teacher', 'PATCH', 'teacher/batches/' + first.id, { schedule: schedule('10:00') });
    await api('admin', 'PATCH', 'admin/batches/' + next.id, { schedule: schedule('10:30') }, 409);
    await api('teacher', 'PATCH', 'teacher/batches/' + next.id, { schedule: schedule('10:30') }, 409);
    const date = new Date(Date.UTC(year, 6, 1));
    date.setUTCDate(1 + ((4 - date.getUTCDay() + 7) % 7));
    const day = date.toISOString().slice(0, 10);
    const lesson = 'calendar/batches/' + first.id + '/classes/' + first.id + '-THURSDAY-' + day;
    const move = (time, expected) => api('teacher', 'PATCH', lesson, {
      action: 'reschedule', localTime: day + 'T' + time, timeZone: 'UTC', expectedScheduledAt: day + 'T10:00:00.000Z',
    }, expected);
    await move('11:15', 409);
    await move('16:00', 200);
    await make('Clashes with one reschedule', '16:30', 409);
    await api('teacher', 'PATCH', lesson, { action: 'cancel', expectedScheduledAt: day + 'T16:00:00.000Z' });
    await make('After cancellation', '16:30');
    await make('Local daylight class', '09:00', 201, 'America/New_York', 'WEDNESDAY');
    await make('Overlap only in daylight time', '13:00', 409, 'UTC', 'WEDNESDAY');
    const submit = name => fetch(stack.origin + '/api/v1/teacher/batches', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokens.teacher },
      body: JSON.stringify({ name, year, scheduleTimezone: 'UTC', maxCapacity: 8, feeMinor: 0, schedule: schedule('15:00') }),
    });
    const raced = await Promise.all([submit('Spanish course'), submit('French course')]);
    assert.deepEqual(raced.map(r => r.status).sort(), [201, 409]);
  });

  await t.test('one missing capture beyond 5,000 payments is found and repeated repairs post only once', async () => {
    const docs = Array.from({ length: 5001 }, (_, i) => ({
      _id: randomUUID(), status: 'succeeded', currency: 'USD', amountMinor: 2000, teacherMinor: 1700, commissionMinor: 300,
      description: 'History fixture', teacherId, studentId, batchId: randomUUID(), enrollmentState: 'granted', feeRecorded: true,
      paidAt: new Date(Date.UTC(year - 2, 1, 1) - i * 60000), earningsReleasedAt: new Date(),
    }));
    const oldest = docs.at(-1);
    await payments.insertMany(docs);
    await ledger.insertMany(docs.slice(0, -1).map(doc => ({
      _id: randomUUID(), key: 'payment:' + doc._id + ':captured', paymentId: doc._id, type: 'payment_captured', currency: 'USD', occurredAt: doc.paidAt,
      lines: [{ account: 'gateway_clearing', debitMinor: 1700, creditMinor: 0 }, { account: 'teacher_pending', teacherId, debitMinor: 0, creditMinor: 1700 }],
    })));
    const path = 'admin/finance/reconciliation';
    const report = await api('admin', 'GET', path);
    assert.equal(report.paymentsChecked, report.paymentsTotal);
    assert.ok(report.paymentsChecked >= 5001);
    assert.deepEqual(report.paymentsMissingLedger, [oldest._id]);
    for (let i = 0; i < 2; i++) {
      const after = await api('admin', 'POST', path + '/repair');
      assert.deepEqual(after.paymentsMissingLedger, []);
    }
    assert.equal(await ledger.countDocuments({ paymentId: oldest._id, type: 'payment_captured' }), 1);
    const more = Array.from({ length: 101 }, (_, i) => ({ ...oldest, _id: randomUUID(), batchId: 'historical-' + i % 10 }));
    await payments.insertMany(more);
    const { PaymentsService } = require('../../apps/backend/dist/payments/payments.service.js');
    const service = stack.app.get(PaymentsService);
    const settle = service.ensureSettled;
    const groups = new Map(more.map(row => [row._id, row.batchId]));
    const running = new Set();
    let peak = 0;
    let overlap = false;
    service.ensureSettled = async id => {
      const group = groups.get(id);
      if (running.has(group)) overlap = true;
      running.add(group);
      peak = Math.max(peak, running.size);
      try { return await settle.call(service, id); } finally { running.delete(group); }
    };
    let first;
    try {
      first = await api('admin', 'POST', path + '/repair');
    } finally {
      service.ensureSettled = settle;
    }
    assert.equal(overlap, false);
    assert.equal(peak, 4);
    assert.ok(first.nextRepairAfter);
    assert.equal(first.paymentsMissingLedger.length, 1);
    const last = await api('admin', 'POST', path + '/repair?paymentAfter=' + first.nextRepairAfter);
    assert.equal(last.nextRepairAfter, undefined);
    assert.deepEqual(last.paymentsMissingLedger, []);
    await api('admin', 'POST', path + '/repair?paymentAfter=unknown', undefined, 400);
    await payments.updateOne({ _id: oldest._id }, { $set: { enrollmentState: 'refund_required' } });
    const unresolved = await api('admin', 'GET', path);
    assert.ok(unresolved.paymentsAwaitingRefund.includes(oldest._id));
    assert.ok(unresolved.paymentsAwaitingEnrollment.includes(oldest._id));
  });
});
