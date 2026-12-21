import './browser-env.mjs';
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElementStub, createDocumentStub, createStyleStub } from './helpers/dom-stub.js';
import { createState, resetStateObject } from './helpers/editor-fixture.js';
import { freshImport, freshModuleUrl } from './helpers/fresh-module.js';
import { uniqueDbName, openTestDb, deleteTestDb, scopeIndexedDB } from './helpers/indexeddb.js';

test('unit helpers/dom-stub：样式与元素 stub 独立可用', () => {
  const style = createStyleStub();
  style.setProperty('--a', 1);
  assert.equal(style.getPropertyValue('--a'), '1');
  style.removeProperty('--a');
  assert.equal(style.getPropertyValue('--a'), '');
  const el = createElementStub('div', { classes: ['a'], dataset: { type: 'paragraph' } });
  assert.equal(el.classList.contains('a'), true);
  el.classList.add('b');
  assert.equal(el.classList.contains('b'), true);
  el.classList.remove('a');
  assert.equal(el.classList.contains('a'), false);
  el.setAttribute('role', 'textbox');
  assert.equal(el.getAttribute('role'), 'textbox');
  assert.ok(createDocumentStub().documentElement.style);
});

test('unit helpers/editor-fixture：工厂返回独立 State 并支持重置', () => {
  const a = createState({ zoom: 2 });
  const b = createState();
  assert.equal(a.zoom, 2);
  assert.equal(b.zoom, 1);
  assert.notEqual(a.settings, b.settings);
  a.settings.appearance.fontSize = 99;
  assert.notEqual(b.settings.appearance.fontSize, 99);
  const target = { extra: true, zoom: 1 };
  resetStateObject(target, { zoom: 3 });
  assert.equal(target.zoom, 3);
  assert.equal('extra' in target, false, '重置会移除未知字段');
  assert.equal(target.settings.appearance.fontSize, 16);
});

test('unit helpers/fresh-module：相同模块可按独立 URL 重新导入', async () => {
  const url = new URL('../../src/modules/core/state.js', import.meta.url);
  const before = url.href;
  const u1 = freshModuleUrl(url, 't');
  const u2 = freshModuleUrl(url, 't');
  assert.equal(url.href, before, 'freshModuleUrl 不应修改传入 URL');
  assert.notEqual(u1, u2);
  assert.match(u1, /fresh=t-\d+/);
  const m1 = await import(u1);
  const m2 = await import(u2);
  assert.ok(m1.State && m2.State);
  assert.notEqual(m1.State, m2.State, '重新导入应得到独立模块实例');
  assert.equal((await import(u1)).State, m1.State, '同一 fresh URL 仍命中模块缓存');
  const m3 = await freshImport(url, 't');
  assert.ok(m3.State && m3.State !== m1.State && m3.State !== m2.State);
});

test('unit helpers/indexeddb：独立库名、打开删除与作用域封装', async () => {
  assert.notEqual(uniqueDbName('x'), uniqueDbName('x'));
  const name = uniqueDbName('direct');
  const db = await openTestDb(name, 1, (d) => d.createObjectStore('items', { keyPath: 'id' }));
  assert.ok(db.objectStoreNames.contains('items'));
  db.close();
  await deleteTestDb(name);

  const real = globalThis.indexedDB;
  const scoped = scopeIndexedDB('helper');
  assert.notEqual(globalThis.indexedDB, real);
  try {
    const logical = 'logical-db';
    const req = indexedDB.open(logical, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('s', { keyPath: 'id' });
    const scopedDb = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    assert.ok(scopedDb.name.startsWith('me-unit-helper-'));
    assert.notEqual(scopedDb.name, logical);
    scopedDb.close();
  } finally {
    await scoped.cleanup();
  }
  assert.equal(globalThis.indexedDB, real);
});

