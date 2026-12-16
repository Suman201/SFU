#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const mongoose = require('mongoose');
const { setupBookingIndexes } = require('./setup-bookings.cjs');
const { classroomModels, missingClassroomIndexes, verifyClassroomIndexes } =
  require('../apps/backend/dist/database/classroom-indexes.js');

async function setupAdminOperationsIndexes(connection, { checkOnly = false } = {}) {
  const schemas = require('../apps/backend/dist/database/schemas.js');
  const models = [
    'Role',
    'ClassSessionWhiteboardState',
    'ClassSessionWhiteboardVersion',
    ...classroomModels,
  ].map(name => connection.models[name + 'Document'] || connection.model(name + 'Document', schemas[name + 'Schema']));
  if (checkOnly) return verifyClassroomIndexes(connection);

  // Check all missing uniqueness rules before creating any indexes. Never print student identifiers.
  for (const { collection, fields, filter } of await missingClassroomIndexes(connection)) {
    const key = Object.fromEntries(fields.map(field => [field, { $ifNull: ['$' + field, null] }]));
    const duplicate = await connection.db.collection(collection).aggregate([
      ...(filter ? [{ $match: filter }] : []),
      { $group: { _id: key, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $limit: 1 },
    ], { allowDiskUse: true }).hasNext();
    if (duplicate) throw new Error('Resolve duplicate ' + collection + ' records for ' + fields.join(', ') + ' before setup. No records were changed.');
  }
  const pending = connection.db.collection('audit_outbox');
  await pending.createIndex({ dueAt: 1, _id: 1 });
  await pending.createIndex({ createdAt: 1 });
  await setupBookingIndexes(connection);
  for (const model of models) {
    await model.createCollection();
    await model.createIndexes();
  }
  await verifyClassroomIndexes(connection);
}
module.exports = { setupAdminOperationsIndexes };
if (require.main === module) {
  (async () => {
    const uri =
      process.env.MONGODB_URI ||
      (process.env.MONGODB_URI_FILE
        ? fs.readFileSync(process.env.MONGODB_URI_FILE, 'utf8').trim()
        : '');
    if (!uri) throw new Error('Set MONGODB_URI or MONGODB_URI_FILE.');
    if (
      !['localhost', '127.0.0.1', 'mongo'].includes(new URL(uri).hostname) &&
      !process.argv.includes('--allow-remote')
    )
      throw new Error(
        'Use --allow-remote only for the intended reviewed database.',
      );
    const connection = await mongoose
      .createConnection(uri, {
        autoIndex: false,
        autoCreate: false,
        serverSelectionTimeoutMS: 10000,
      })
      .asPromise();
    try {
      const hello = await connection.db.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== 'isdbgrid')
        throw new Error(
          'Admin whiteboard recovery requires a MongoDB replica set or mongos.',
        );
      const checkOnly = process.argv.includes('--check-only');
      await setupAdminOperationsIndexes(connection, { checkOnly });
      process.stdout.write(checkOnly
        ? 'Required classroom uniqueness rules verified. No changes made.\n'
        : 'Admin, classroom and booking indexes are ready. Existing records and access assignments were preserved.\n');
    } finally {
      await connection.close();
    }
  })().catch((error) => {
    process.stderr.write(
      'Admin operations setup failed: ' + error.message + '\n',
    );
    process.exitCode = 1;
  });
}
