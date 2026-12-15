'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { startBookingStack } = require('../browser/helpers/booking-stack.cjs');

test('payment branch coexists with bookings, currency and staff access', { timeout: 420000 }, async (t) => {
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
  let payment;
  await t.test('retains original currency and blocks free paid enrollment', async () => {
    const euro = await batch('EUR');
    await api('student', 'POST', 'payments/checkout', { batchId: euro }, 400);
    const legacy = await batch();
    await stack.bookings.batches.updateOne({ _id: legacy }, { $unset: { feeCurrency: '', feeMinor: '' } });
    await api('student', 'POST', 'payments/checkout', { batchId: legacy }, 400);
    const paid = await batch();
    await api('student', 'POST', 'student-enrollments/me/batches/' + paid, undefined, 402);
    const first = await direct(paid);
    const again = await direct(paid);
    assert.equal(again.paymentId, first.paymentId);
    payment = await api('student', 'POST', 'payments/test-gateway/' + first.paymentId + '/complete', { outcome: 'succeed' });
    assert.equal(payment.status, 'succeeded');
    const stored = await api('admin', 'GET', 'admin/finance/payments/' + payment.id);
    assert.equal(stored.amountMinor, 10000);
    assert.equal(stored.currency, 'USD');
    assert.equal(stored.commissionMinor, 1500);
    assert.equal(stored.teacherMinor, 8500);
    assert.equal(stored.enrollmentState, 'granted');
    const receipt = await fetch(stack.origin + '/api/v1/payments/me/' + payment.id + '/receipt', { headers: { authorization: 'Bearer ' + tokens.student } });
    assert.equal(receipt.status, 200);
    assert.equal(Buffer.from(await receipt.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  });
  await t.test('booking reservations protect the last seat from new checkout', async () => {
    const id = await batch('USD', 1);
    await api('student', 'POST', 'bookings/batches/' + id + '/reserve', reservation('student'));
    await direct(id, 'other', 409);
  });
  await t.test('new checkout holds protect the last seat from bookings and admin enrollment', async () => {
    const id = await batch('USD', 1);
    await direct(id);
    await api('other', 'POST', 'bookings/batches/' + id + '/reserve', reservation('other'), 409);
    await api('admin', 'POST', 'admin/enrollments', { studentId: stack.users.other.id, batchId: id, status: 'active' }, 409);
  });
  await t.test('refund retries do not double reverse commission', async () => {
    const request = { amountMinor: 5000, reason: 'Synthetic merge acceptance refund', requestId: randomUUID() };
    const first = await api('admin', 'POST', 'admin/finance/payments/' + payment.id + '/refunds', request);
    const again = await api('admin', 'POST', 'admin/finance/payments/' + payment.id + '/refunds', request);
    assert.equal(first.id, again.id);
    const stored = await api('admin', 'GET', 'admin/finance/payments/' + payment.id);
    assert.equal(stored.refundedMinor, 5000);
    assert.equal(stored.refunds.length, 1);
  });
  await t.test('teacher earnings can be released and paid out exactly once', async () => {
    const { PaymentsService } = require('../../apps/backend/dist/payments/payments.service.js');
    await stack.app.get(PaymentsService).releaseDueEarnings();
    await api('teacher', 'POST', 'teacher/earnings/payout-account/onboarding');
    await api('teacher', 'POST', 'teacher/earnings/payout-account/refresh');
    const summary = await api('teacher', 'GET', 'teacher/earnings');
    assert.equal(summary.balances.find((b) => b.currency === 'USD').availableMinor, 4250);
    const input = { currency: 'USD', amountMinor: 4250, requestId: randomUUID() };
    const payout = await api('teacher', 'POST', 'teacher/earnings/payouts', input);
    const again = await api('teacher', 'POST', 'teacher/earnings/payouts', input);
    assert.equal(again.id, payout.id);
    const sent = await api('admin', 'POST', 'admin/finance/payouts/' + payout.id + '/approve', { note: 'Synthetic merge acceptance' });
    assert.equal(sent.status, 'paid');
    assert.ok(sent.gatewayTransferId);
    await api('admin', 'POST', 'admin/finance/payouts/' + payout.id + '/approve', {}, 409);
    const after = await api('teacher', 'GET', 'teacher/earnings');
    assert.equal(after.balances.find((b) => b.currency === 'USD').paidOutMinor, 4250);
    assert.equal(after.balances.find((b) => b.currency === 'USD').availableMinor, 0);
    const report = await api('admin', 'GET', 'admin/finance/reconciliation');
    assert.equal(report.ledgerBalanced, true);
  });
  await t.test('bookings own the taxable quote, with no parallel checkout even after a feature switch', async () => {
    const id = await batch('USD', 3);
    const explore = await api('student', 'GET', 'student-enrollments/batches');
    assert.equal(explore.find(item => item.id === id).paymentRequired, false);
    const quote = await api('student', 'GET', 'bookings/batches/' + id);
    assert.equal(quote.price.amountMinor, 12000);
    await api('student', 'POST', 'payments/checkout', { batchId: id }, 409);
    const request = reservation('student');
    const reserve = (data, status = 201) => api('student', 'POST', 'bookings/batches/' + id + '/reserve', data, status);
    await reserve({ ...request, expectedTotalMinor: 10000 }, 409);
    const order = await reserve(request);
    assert.equal((await reserve(request)).id, order.id);
    await reserve(reservation('student'), 409);
    await direct(id, 'student', 409);
    assert.equal(await stack.connection.db.collection('payments').countDocuments({ batchId: id }), 0);
    assert.equal((await stack.bookings.batches.findById(id)).paymentReservedCount, 1);
  });
  await t.test('legacy checkout holds survive cutover and compete with reservations and capacity edits', async () => {
    const id = await batch('USD', 3);
    await direct(id);
    await api('student', 'POST', 'bookings/batches/' + id + '/reserve', reservation('student'), 409);
    await direct(id, 'other');
    assert.equal((await api('student', 'GET', 'bookings/batches/' + id)).placesAvailable, 1);
    await api('teacher', 'PATCH', 'teacher/batches/' + id, { maxCapacity: 1 }, 409);
    assert.equal((await stack.bookings.batches.findById(id)).paymentReservedCount ?? 0, 0);
  });
  await t.test('a failed automatic refund write recovers once and never releases earnings', async () => {
    const { PaymentsService } = require('../../apps/backend/dist/payments/payments.service.js');
    const service = stack.app.get(PaymentsService);
    const id = await batch();
    const { paymentId } = await direct(id);
    await stack.bookings.batches.updateOne({ _id: id }, { $set: { status: 'INACTIVE' } });
    const create = service.refunds.create;
    try {
      service.refunds.create = async () => { throw new Error('Simulated temporary storage failure'); };
      await api('student', 'POST', 'payments/test-gateway/' + paymentId + '/complete', { outcome: 'succeed' });
      await service.releaseDueEarnings();
      const stuck = await service.payments.findById(paymentId);
      assert.equal(stuck.enrollmentState, 'refund_required');
      assert.equal(stuck.earningsReleasedAt, undefined);
      assert.equal(await service.refunds.countDocuments({ paymentId }), 0);
      const report = await api('admin', 'GET', 'admin/finance/reconciliation');
      assert.ok(report.paymentsAwaitingEnrollment.includes(paymentId));
    } finally { service.refunds.create = create; }
    await service.sweep();
    await service.sweep();
    await service.releaseDueEarnings();
    const final = await service.payments.findById(paymentId);
    assert.equal(final.status, 'refunded');
    assert.equal(final.refundedMinor, 10000);
    assert.equal(await service.refunds.countDocuments({ paymentId }), 1);
    assert.equal(await stack.bookings.enrollments.countDocuments({ batchId: id }), 0);
    for (const bucket of ['teacher_pending', 'teacher_available'])
      assert.equal(await service.ledger.paymentTeacherBalance(paymentId, final.teacherId, bucket), 0);
    assert.equal((await service.ledger.trialBalance()).balanced, true);
  });
  await t.test('a crash after refund confirmation repairs the ledger without another provider refund', async () => {
    const { PaymentsService } = require('../../apps/backend/dist/payments/payments.service.js');
    const service = stack.app.get(PaymentsService);
    const id = await batch();
    const { paymentId } = await direct(id);
    await stack.bookings.batches.updateOne({ _id: id }, { $set: { status: 'INACTIVE' } });
    const post = service.ledger.post;
    const refund = service.gateway.refund;
    let sends = 0;
    try {
      service.gateway.refund = async request => { sends++; return refund.call(service.gateway, request); };
      service.ledger.post = async entry => {
        if (entry.type === 'refund') throw new Error('Simulated ledger interruption');
        return post.call(service.ledger, entry);
      };
      await api('student', 'POST', 'payments/test-gateway/' + paymentId + '/complete', { outcome: 'succeed' });
      const receipt = await service.refunds.findOne({ paymentId });
      assert.equal(receipt.status, 'succeeded');
      assert.ok(receipt.gatewayRefundId);
      assert.equal(await service.ledger.exists('refund:' + receipt.id), false);
      service.ledger.post = post;
      await service.sweep();
      await service.ensureSettled(paymentId);
      assert.equal(sends, 1);
      assert.equal(await service.ledger.exists('refund:' + receipt.id), true);
      assert.equal((await service.payments.findById(paymentId)).status, 'refunded');
    } finally {
      service.ledger.post = post;
      service.gateway.refund = refund;
    }
  });
  async function cancelLesson(id, status = 200) {
    const item = await stack.bookings.classes.findOne({ batchId: id });
    await api('teacher', 'PATCH', 'calendar/batches/' + id + '/classes/' + item.id, {
      expectedScheduledAt: item.scheduledAt.toISOString(), action: 'cancel', reason: 'Teacher unavailable for this class',
    }, status);
  }
  await t.test('cancellation before checkout blocks a new charge and a direct payment for an unavailable class is refunded', async () => {
    const id = await batch();
    const order = await api('student', 'POST', 'bookings/batches/' + id + '/reserve', reservation('student'));
    await cancelLesson(id);
    await api('student', 'POST', 'bookings/orders/' + order.id + '/checkout', {}, 409);
    assert.equal(stack.gateway.sessions.has(order.id), false);
    await direct(id, 'other', 409);
    const legacy = await batch();
    const { paymentId } = await direct(legacy);
    await cancelLesson(legacy);
    const result = await api('student', 'POST', 'payments/test-gateway/' + paymentId + '/complete', { outcome: 'succeed' });
    assert.equal(result.status, 'refunded');
  });
  await t.test('verified payment after cancellation is refunded exactly once and releases the seat', async () => {
    const id = await batch();
    const order = await api('student', 'POST', 'bookings/batches/' + id + '/reserve', reservation('student'));
    await api('student', 'POST', 'bookings/orders/' + order.id + '/checkout');
    await cancelLesson(id);
    const remote = stack.gateway.pay(order.id);
    await stack.bookings.verifyPayment(remote);
    await stack.bookings.verifyPayment(remote);
    const pending = await stack.bookings.orders.findById(order.id);
    assert.equal(pending.status, 'refund_pending');
    assert.equal(pending.earningsEligible, false);
    assert.equal((await stack.bookings.batches.findById(id)).paymentReservedCount, 0);
    assert.equal(await stack.bookings.enrollments.countDocuments({ batchId: id }), 0);
    await stack.worker.tick();
    const final = await stack.bookings.orders.findById(order.id);
    assert.equal(final.status, 'refunded');
    assert.equal(final.refundedMinor, 12000);
    assert.equal(await stack.bookings.refunds.countDocuments({ orderId: order.id }), 1);
  });
  await t.test('the last lesson cannot be removed after confirmed paid enrollment', async () => {
    const id = await batch();
    const order = await api('student', 'POST', 'bookings/batches/' + id + '/reserve', reservation('student'));
    await api('student', 'POST', 'bookings/orders/' + order.id + '/checkout');
    await stack.bookings.verifyPayment(stack.gateway.pay(order.id));
    await cancelLesson(id, 409);
    assert.equal((await stack.bookings.classes.findOne({ batchId: id })).status, 'scheduled');
  });
  await t.test('managed Finance readers cannot mutate payments or payouts', async () => {
    const staff = await stack.bookings.users.create({ name: 'Finance Reader', displayName: 'Finance Reader', email: 'finance-reader@booking.test', passwordHash: await bcrypt.hash(stack.password, 4), roles: ['ADMIN'], permissions: [], status: 'active', disabled: false });
    const role = await api('admin', 'POST', 'admin/staff/roles', { name: 'Payment Finance reader', description: 'Synthetic acceptance profile', status: 'active', permissions: ['admin:finance:read'] });
    await api('admin', 'POST', 'admin/staff/members/' + staff.id + '/role', { roleId: role.id, expectedRoleId: null, reason: 'Verify payment merge permissions.' });
    tokens.reader = (await api('reader', 'POST', 'auth/login', { email: staff.email, password: stack.password }, 200)).accessToken;
    await api('reader', 'GET', 'admin/finance/payments/' + payment.id);
    await api('reader', 'POST', 'admin/finance/payments/' + payment.id + '/refunds', { amountMinor: 100, reason: 'Unauthorized refund attempt', requestId: randomUUID() }, 403);
    await api('reader', 'POST', 'admin/finance/payouts/not-allowed/approve', {}, 403);
    await api('reader', 'POST', 'admin/finance/reconciliation/repair', {}, 403);
  });
});
