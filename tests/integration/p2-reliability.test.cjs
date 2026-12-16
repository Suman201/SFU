'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { Types } = require('mongoose');
const { startBookingStack } = require('../browser/helpers/booking-stack.cjs');
const { seedBookingHistory } = require('../browser/helpers/booking-history.cjs');

test('P2 reliability and history', { timeout: 240000 }, async t => {
  const stack = await startBookingStack({ paymentsEnabled: true });
  t.after(() => stack.stop());
  const db = stack.connection.db;
  const service = (file, name) => stack.app.get(require('../../apps/backend/dist/' + file + '.js')[name]);
  const comm = service('scheduling/class-communications.service', 'ClassCommunicationsService');
  const audit = service('audit-logs/audit-logs.service', 'AuditLogsService');
  comm.onModuleDestroy();
  audit.onModuleDestroy();
  while (comm.busy || audit.draining) await delay(10);

  const tokens = {};
  async function api(role, endpoint, status = 200, data) {
    const response = await fetch(stack.origin + '/api/v1/' + endpoint, {
      method: data ? endpoint === 'auth/login' ? 'POST' : 'PATCH' : 'GET',
      headers: { 'content-type': 'application/json', ...(tokens[role] ? { authorization: 'Bearer ' + tokens[role] } : {}) },
      body: JSON.stringify(data),
    });
    const body = await response.json();
    assert.equal(response.status, status, endpoint + ' ' + (body.message ?? response.status));
    return body.data ?? body;
  }
  for (const role of ['student', 'teacher', 'admin']) {
    tokens[role] = (await api(role, 'auth/login', 200, { email: stack.users[role].email, password: stack.password })).accessToken;
  }

  await t.test('commits finance changes with a pending audit, then retries without duplicates', async () => {
    const endpoint = 'admin/finance/settings';
    const settings = await api('admin', endpoint);
    const original = audit.auditLogs.updateOne;
    try {
      audit.auditLogs.updateOne = () => ({ exec: async () => { throw new Error('simulated write outage'); } });
      await api('admin', endpoint, 200, {
        version: settings.version, commissionBps: 1500, holdDays: 0,
        minimumPayoutMinor: 100, enabledCurrencies: ['USD'], teacherOverrides: [],
      });
    } finally {
      audit.auditLogs.updateOne = original;
    }
    assert.equal((await api('admin', endpoint)).version, settings.version + 1);
    const pending = db.collection('audit_outbox');
    const entry = await pending.findOne({ 'payload.action': 'finance.settings_updated' });
    assert.equal(entry.attempts, 1);
    const match = { _id: entry._id };
    assert.equal(await audit.auditLogs.countDocuments(match), 0);
    await pending.updateOne(match, { $set: { dueAt: new Date(0) } });
    await audit.flushPending();
    assert.equal(await pending.countDocuments(match), 0);
    // Replaying the same row simulates losing the acknowledgement after a successful write.
    await pending.insertOne({ ...entry, dueAt: new Date(0) });
    await audit.flushPending();
    assert.equal(await audit.auditLogs.countDocuments(match), 1);
    assert.equal(await pending.countDocuments(match), 0);
    const log = await audit.auditLogs.findById(entry._id);
    assert.equal(log.action, 'finance.settings_updated');
    assert.equal(+log.createdAt, +entry.createdAt);
  });

  await t.test('redacts before queueing and rolls back the business write if enqueue fails', async () => {
    const pending = db.collection('audit_outbox');
    const action = 'test.sensitive';
    const write = async session => {
      await audit.record({ action, actorId: stack.users.admin.id, metadata: { password: 'private-data' } }, session);
    };
    await audit.auditLogs.db.transaction(write);
    const row = await pending.findOne({ 'payload.action': action });
    assert.equal(row.payload.metadata.password, '[redacted]');
    assert.ok(!JSON.stringify(row).includes('private-data'));
    const logError = audit.logger.error;
    const alerts = [];
    audit.logger.error = value => alerts.push(value);
    try {
      await pending.updateOne({ _id: row._id }, { $set: { createdAt: new Date(Date.now() - 61000) } });
      await audit.flushPending();
      assert.ok(alerts.some(message => message.includes('Audit delivery delayed')));
    } finally {
      audit.logger.error = logError;
    }
    const roles = service('roles/roles.service', 'RolesService');
    const role = { slug: 'HISTORY_TEST', name: 'History reviewer' };
    const actor = stack.users.admin.id;
    Object.defineProperty(audit, 'pending', { configurable: true, value: {
      insertOne: async () => { throw new Error('outbox offline'); },
    } });
    try {
      await assert.rejects(roles.create(role, actor), /outbox offline/);
    } finally {
      delete audit.pending;
    }
    assert.equal(await roles.roles.countDocuments({ slug: role.slug }), 0);
    const created = await roles.create(role, actor);
    await roles.update(created.id, { description: 'Limited to booking history' }, actor);
    await roles.assignPermissions(created.id, { permissionSlugs: [] }, actor);
    await roles.remove(created.id, actor);
    const records = await audit.auditLogs.find({ actorId: actor, targetId: created.id }).sort({ _id: 1 });
    assert.deepEqual(records.map(record => record.action), [
      'roles.create', 'roles.update', 'roles.permissions_assign', 'roles.delete',
    ]);
  });

  await t.test('paginates equal timestamps, scopes each page and finds older bookings', async () => {
    const rows = await seedBookingHistory(stack);
    const expectedIds = rows.map(row => row._id).reverse();
    for (const role of ['student', 'teacher']) {
      const endpoint = role === 'teacher' ? 'bookings/teacher/orders' : 'bookings/orders';
      const legacy = await api(role, endpoint);
      assert.equal(legacy.length, 100);
      let page = await api(role, endpoint + '?limit=25');
      assert.equal(Boolean(page.items[0].invoiceId), role === 'student');
      const orders = db.collection('booking_orders');
      const newer = { ...rows[0], _id: randomUUID(), requestId: randomUUID(), invoiceId: randomUUID(), createdAt: new Date() };
      await orders.insertOne(newer);
      const ids = [];
      for (let i = 0; i < 5; i++) {
        ids.push(...page.items.map(item => item.id));
        if (!page.nextCursor) break;
        page = await api(role, endpoint + '?limit=25&after=' + encodeURIComponent(page.nextCursor));
      }
      assert.equal(page.nextCursor, undefined);
      assert.deepEqual(ids, expectedIds);
      await orders.deleteOne({ _id: newer._id });
      const result = await api(role, endpoint + '?status=closed&q=%5Breview%5D');
      assert.deepEqual(result.items.map(item => item.id), [rows[0]._id]);
      assert.equal((await api(role, endpoint + '?q=.*')).items.length, 0);
      for (const bad of ['after=oops', 'status=invalid', 'limit=101']) await api(role, endpoint + '?' + bad, 400);
    }
    await api('student', 'bookings/teacher/orders?limit=25', 403);
  });

  await t.test('removes closed-room quality labels during sustained churn', async () => {
    // Exercise the real metrics and cleanup paths without broadcasting synthetic scores to Redis.
    const rooms = Object.create(service('rooms/rooms.service', 'RoomsService'));
    rooms.consumerQualityEventListeners = new Set();
    const metrics = service('metrics/metrics.service', 'MetricsService');
    for (let wave = 0; wave < 3; wave++) {
      for (let i = 0; i < 200; i++) {
        const roomId = 'p2-' + wave + '-' + i;
        metrics.observeReceiverReport(roomId, 'receiver-' + i, 0.02, 2);
        rooms.handleConsumerQualityState({
          roomId, participantId: 'member-' + i, consumerId: 'c-' + i,
          score: { score: 97, reasons: [] },
          bitrate: { recommendedBitrate: 80, allocatedBitrate: 70, availableBitrate: 110 },
          network: { packetLoss: 0.01, rtt: 8, jitter: 3 }, pacingQueueDepth: 2,
        });
        if (i === 0) assert.match(await metrics.text(), /roomId="p2-/);
        rooms.applyLocalRoomCleanupMetrics(roomId, { participantIds: [] });
      }
      assert.doesNotMatch(await metrics.text(), /roomId="p2-/);
    }
  });

  await t.test('bounds reminder reads and writes, skips opt-outs and deduplicates repeated polls', async t => {
    const teacherId = stack.users.teacher.id;
    const scheduledAt = new Date(Date.now() + 59 * 60000);
    const createdAt = new Date(Date.now() - 86400000);
    const batches = Array.from({ length: 30 }, (_, i) => ({
      _id: randomUUID(), teacherId, name: 'p2-batch-' + i, startDate: createdAt,
      endDate: new Date(Date.now() + 86400000), status: 'ACTIVE', createdAt,
    }));
    const people = Array.from({ length: 20 }, (_, i) => ({
      _id: new Types.ObjectId(), email: 'bench' + i + '@example.test', timezone: 'UTC',
      settings: { notifications: { classReminders: i !== 0 } },
    }));
    await db.collection('users').insertMany(people);
    await db.collection('batches').insertMany(batches);
    await db.collection('class_sessions').insertMany(batches.map(({ _id }, i) => ({
      _id: randomUUID(), batchId: _id, teacherId, title: 'p2-' + i, status: 'scheduled', scheduledAt,
      sessionNumber: 1, durationMinutes: 45, roomId: _id, chatChannelId: _id, whiteboardChannelId: _id,
    })));
    await db.collection('student_enrollments').insertMany(batches.flatMap(batch => people.map(person => ({
      _id: randomUUID(), batchId: batch._id, studentId: String(person._id), status: 'active', enrolledAt: createdAt,
    }))));
    const notices = db.collection('class_notices');
    const collections = ['class_sessions', 'batches', 'batch_schedules', 'users', 'student_enrollments', 'class_notices'];
    for (let pass = 1; pass <= 2; pass++) {
      const operations = [];
      comm.notices.db.set('debug', (collection, method) => {
        if (collections.includes(collection) && method !== 'createIndex') operations.push(collection + '.' + method);
      });
      const start = performance.now();
      try { await comm.prepareReminders(); } finally { comm.notices.db.set('debug', false); }
      t.diagnostic('Pass ' + pass + ' took ' + Math.round(performance.now() - start) + 'ms for ' + operations.length + ' operations');
      assert.ok(operations.length > 0 && operations.length <= 12, operations.join(', '));
      assert.equal(operations.filter(op => op === 'class_notices.bulkWrite').length, pass === 1 ? 2 : 0);
      assert.equal(await notices.countDocuments({ kind: 'reminder' }), 600);
      assert.equal(await notices.countDocuments({ kind: 'reminder', userId: String(people[0]._id) }), 0);
      assert.equal(await notices.countDocuments({ kind: 'reminder', availableAt: { $lt: new Date(Date.now() - 15 * 60000) } }), 0);
    }
  });
});
