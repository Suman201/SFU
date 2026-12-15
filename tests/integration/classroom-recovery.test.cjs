'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtemp, mkdir, writeFile, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const mongoose = require('mongoose');
const { setupAdminOperationsIndexes } = require('../../scripts/setup-admin-operations.cjs');
const { startBookingStack } = require('../browser/helpers/booking-stack.cjs');

test('production classroom indexes protect data on fresh and populated deployments', async t => {
  const name = 'classroom_indexes_' + randomUUID().replaceAll('-', '');
  const uri = 'mongodb://127.0.0.1:27124/' + name + '?directConnection=true&replicaSet=booking-tests';
  const connection = await mongoose.createConnection(uri, { autoCreate: false, autoIndex: false }).asPromise();
  t.after(async () => {
    try { if (connection.name === name) await connection.dropDatabase(); }
    finally { await connection.close(); }
  });
  const db = connection.db;
  const check = () => setupAdminOperationsIndexes(connection, { checkOnly: true });
  await assert.rejects(check(), /Missing or incompatible/);
  assert.equal((await db.listCollections().toArray()).length, 0);
  const ops = db.collection('class_session_whiteboard_operations');
  const op = { sessionId: 'session', operationId: 'first', operationSeq: 1 };
  await ops.insertMany([{ ...op }, { ...op, operationId: 'second' }]);
  await ops.createIndex({ customDeploymentField: 1 });
  await assert.rejects(setupAdminOperationsIndexes(connection), /Resolve duplicate.*operationSeq/);
  assert.equal(await ops.countDocuments(), 2);
  await ops.updateOne({ operationId: 'second' }, { $set: { operationSeq: 2 } });
  await setupAdminOperationsIndexes(connection);
  await setupAdminOperationsIndexes(connection);
  await check();
  assert.equal(await ops.countDocuments(), 2);
  assert.ok((await ops.indexes()).some(index => index.key.customDeploymentField));
  const duplicate = promise => assert.rejects(promise, error => error.code === 11000);
  await duplicate(ops.insertOne({ ...op, operationId: 'third' }));
  await duplicate(ops.insertOne({ ...op, operationSeq: 3 }));
  const submissions = db.collection('assignment_submissions');
  const student = { assignmentId: 'assignment', studentId: 'student' };
  await submissions.insertOne({ ...student, submissionId: 'old', deletedAt: new Date() });
  await submissions.insertOne({ ...student, submissionId: 'active' });
  await duplicate(submissions.insertOne({ ...student, submissionId: 'second' }));
  const chat = db.collection('chat_read_states');
  const state = { sessionId: 'session', userId: 'student', scope: 'thread', threadKey: 'chat' };
  await chat.insertOne({ ...state, readStateKey: 'key1' });
  await duplicate(chat.insertOne({ ...state, readStateKey: 'key2' }));
  const progress = db.collection('recording_playback_progress');
  const key = { recordingId: 'video', studentId: 'student' };
  await Promise.all([1, 2].map(position => progress.updateOne(key, { $set: { position } }, { upsert: true })));
  assert.equal(await progress.countDocuments(key), 1);
  await duplicate(progress.insertOne({ ...key }));
  // An index with the right key but a different filter must fail the read-only check.
  await submissions.dropIndex('assignmentId_1_studentId_1');
  await submissions.createIndex({ assignmentId: 1, studentId: 1 }, { unique: true, partialFilterExpression: { active: true } });
  await assert.rejects(check(), /assignment_submissions/);
});

test('recording cleanup coordinates retention, archive, media leases and worker recovery', { timeout: 180000 }, async t => {
  const stack = await startBookingStack();
  t.after(() => stack.stop());
  const { DesktopService } = require('../../apps/backend/dist/desktop/desktop.service.js');
  const { RecordingsService } = require('../../apps/backend/dist/recordings/recordings.service.js');
  const desktop = stack.app.get(DesktopService);
  desktop.onModuleDestroy();
  const lifecycle = stack.app.get(RecordingsService);
  const admin = { sub: stack.users.admin.id, roles: ['SUPER_ADMIN'], permissions: [] };
  const directory = await mkdtemp(join(tmpdir(), 'sfu-cleanup-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  desktop.config = { get: () => directory };
  const media = join(directory, 'desktop-media');
  await mkdir(media);
  const rows = desktop.recordings.collection;
  const future = new Date(Date.now() + 86400000);
  const past = new Date(Date.now() - 3600000);
  async function fixture(fields = {}) {
    const recordingId = randomUUID(), mediaPath = join(media, recordingId + '.webm');
    await writeFile(mediaPath, 'recording');
    await rows.insertOne({ recordingId, mediaPath, status: 'stopped', storageDriver: 'local',
      scope: 'room', roomId: recordingId, startedAt: past, createdAt: past, updatedAt: past, retentionExpiresAt: past, ...fields });
    return { recordingId, mediaPath };
  }
  const original = desktop.lock.bind(desktop);
  for (const action of ['extend', 'archive', 'process']) {
    const { recordingId, mediaPath } = await fixture();
    desktop.lock = async (id, fn) => {
      assert.equal(id, recordingId);
      if (action === 'extend') await lifecycle.updateAdminRecordingRetention(id, future.toISOString(), admin);
      if (action === 'archive') await lifecycle.expireAdminRecording(id, admin);
      if (action === 'process') await rows.updateOne({ recordingId }, { $set: { mediaProcessingUntil: future } });
      return original(id, fn);
    };
    try { assert.equal(await desktop.cleanupExpiredMedia(), 0); }
    finally { desktop.lock = original; }
    assert.equal(await readFile(mediaPath, 'utf8'), 'recording');
    assert.equal((await rows.findOne({ recordingId })).mediaPurgedAt, undefined);
  }
  const grace = await fixture({ retentionExpiresAt: new Date(Date.now() - 5000) });
  assert.equal(await desktop.cleanupExpiredMedia(), 0);
  assert.equal(await readFile(grace.mediaPath, 'utf8'), 'recording');
  const claimed = await fixture({ mediaPurgeToken: randomUUID(), mediaProcessingUntil: future });
  await assert.rejects(lifecycle.updateAdminRecordingRetention(claimed.recordingId, future.toISOString(), admin), /cleanup/);
  await assert.rejects(lifecycle.expireAdminRecording(claimed.recordingId, admin), /cleanup/);
  assert.equal(await desktop.cleanupExpiredMedia(), 0);
  await rows.updateOne({ recordingId: claimed.recordingId }, { $set: { mediaProcessingUntil: past } });
  const otherWorker = Object.assign(Object.create(DesktopService.prototype), desktop, { locks: new Map() });
  const counts = await Promise.all([desktop.cleanupExpiredMedia(), otherWorker.cleanupExpiredMedia()]);
  assert.equal(counts[0] + counts[1], 1);
  const final = await rows.findOne({ recordingId: claimed.recordingId });
  assert.ok(final.mediaPurgedAt);
  assert.equal(final.mediaPath, undefined);
  assert.equal(final.mediaPurgeToken, undefined);
  await assert.rejects(readFile(claimed.mediaPath), { code: 'ENOENT' });
  await assert.rejects(lifecycle.updateAdminRecordingRetention(claimed.recordingId, future.toISOString(), admin), /cleanup/);
});
