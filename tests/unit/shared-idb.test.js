import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { txDone } from '../../src/shared/idb.js';
import { uniqueDbName, openTestDb, deleteTestDb } from './helpers/indexeddb.js';

test('shared/idb：事务 complete 时解析', async () => {
  const tx = {};
  const done = txDone(tx);
  tx.oncomplete();
  await done;
  assert.equal(typeof tx.onerror, 'function');
  assert.equal(typeof tx.onabort, 'function');
});

test('shared/idb：事务 error 时用 tx.error 拒绝', async () => {
  const tx = {};
  const boom = new Error('boom');
  const done = txDone(tx);
  tx.error = boom;
  tx.onerror();
  await assert.rejects(done, (err) => err === boom);
});

test('shared/idb：事务 abort 优先保留 tx.error，缺失时给出兜底错误', async () => {
  const tx = {};
  const boom = new Error('aborted with detail');
  const p1 = txDone(tx);
  tx.error = boom;
  tx.onabort();
  await assert.rejects(p1, (err) => err === boom);

  const tx2 = {};
  const p2 = txDone(tx2);
  tx2.error = null;
  tx2.onabort();
  await assert.rejects(p2, /transaction aborted/);
});

test('shared/idb：包装真实 fake-indexeddb 读写事务', async () => {
  const dbName = uniqueDbName('shared-idb');
  const db = await openTestDb(dbName, 1, (db) => db.createObjectStore('items', { keyPath: 'id' }));
  try {
    const tx = db.transaction('items', 'readwrite');
    tx.objectStore('items').put({ id: 'a', value: 1 });
    await txDone(tx);
    const read = db.transaction('items', 'readonly');
    const value = await new Promise((resolve, reject) => {
      const req = read.objectStore('items').get('a');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    assert.deepEqual(value, { id: 'a', value: 1 });
  } finally {
    db.close();
    await deleteTestDb(dbName);
  }
});