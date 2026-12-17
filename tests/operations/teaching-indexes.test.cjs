'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { setupAdminOperationsIndexes } = require('../../scripts/setup-admin-operations.cjs');

test('classroom setup enforces one active quiz and breakout per class', { timeout: 90000 }, async () => {
  const database = 'p2_studio_' + randomUUID().replaceAll('-', '');
  const uri = 'mongodb://127.0.0.1:27028/' + database + '?directConnection=true&replicaSet=p0-tests';
  const db = await mongoose.createConnection(uri, { autoIndex: false }).asPromise();
  try {
    await assert.rejects(setupAdminOperationsIndexes(db, { checkOnly: true }), /setup:admin-operations/);
    await setupAdminOperationsIndexes(db);
    await setupAdminOperationsIndexes(db, { checkOnly: true });
    for (const [model, flag] of [['BoardQuizDocument','open'],['GroupRoundDocument','active']]) {
      const table = db.model(model).collection;
      const doc = { _id: randomUUID(), session: 'session-a', [flag]: true };
      await table.insertOne(doc);
      await assert.rejects(table.insertOne({ ...doc, _id: randomUUID() }), error => error.code === 11000);
      await table.insertOne({ ...doc, _id: randomUUID(), session: 'session-b' });
      await table.updateOne({ _id: doc._id }, { $set: { [flag]: false } });
      await table.insertOne({ ...doc, _id: randomUUID() });
    }
    await setupAdminOperationsIndexes(db);
    assert.equal(await db.model('GroupRoundDocument').countDocuments(), 3);
  } finally {
    if (db.name !== database) throw new Error('Unexpected test database.');
    await db.dropDatabase();
    await db.close();
  }
});
