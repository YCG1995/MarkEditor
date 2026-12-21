import './browser-env.mjs';
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RecentStore, openRecentDb, idbDraftPut, idbDraftGet, idbDraftClear,
  recentAll, recentPut, recentDelete, recordRecent, getRecent,
  findRecentHandle, ensureHandlePermission,
} from '../../src/modules/core/recent-store.js';
import { scopeIndexedDB } from './helpers/indexeddb.js';

async function withScopedDb(prefix, fn) {
  const env = scopeIndexedDB(prefix);
  if (RecentStore.db) { try { RecentStore.db.close(); } catch (e) {} }
  RecentStore.db = null;
  localStorage.removeItem('me-last-workspace');
  try {
    return await fn(env);
  } finally {
    if (RecentStore.db) { try { RecentStore.db.close(); } catch (e) {} }
    RecentStore.db = null;
    await env.cleanup();
  }
}

test('core/recent-store：openRecentDb 创建 handles/drafts 仓库并缓存连接', async () => {
  await withScopedDb('recent-open', async () => {
    const db = await openRecentDb();
    assert.ok(db.objectStoreNames.contains('handles'));
    assert.ok(db.objectStoreNames.contains('drafts'));
    assert.equal(await openRecentDb(), db);
  });
});

test('core/recent-store：草稿写入、读取与清理', async () => {
  await withScopedDb('recent-draft', async () => {
    assert.equal(await idbDraftGet(), null, '无草稿返回 null');
    assert.equal(await idbDraftPut({ id: 'current', md: 'hello', ts: 1 }), true);
    const rec = await idbDraftGet();
    assert.equal(rec.md, 'hello');
    assert.equal(rec.ts, 1);
    await idbDraftPut({ id: 'other', md: 'x' });
    assert.equal((await idbDraftGet('other')).md, 'x');
    await idbDraftClear();
    assert.equal(await idbDraftGet(), null);
    assert.equal((await idbDraftGet('other')).md, 'x', '清理只删 current');
  });
});

test('core/recent-store：最近文件按 kind 过滤并按时间倒序', async () => {
  await withScopedDb('recent-list', async () => {
    assert.equal(await recentPut({ id: 'f1', kind: 'file', name: 'a', ts: 10 }), true);
    await recentPut({ id: 'f2', kind: 'file', name: 'b', ts: 30 });
    await recentPut({ id: 'w1', kind: 'workspace', name: 'ws', ts: 20 });
    assert.deepEqual((await recentAll('file')).map((x) => x.id), ['f2', 'f1']);
    assert.deepEqual((await recentAll()).map((x) => x.name), ['b', 'ws', 'a']);
    assert.equal((await getRecent('w1')).name, 'ws');
    assert.equal(await getRecent('missing'), null);
    await recentDelete('f1');
    assert.equal(await getRecent('f1'), null);
    assert.equal((await recentAll('file')).length, 1);
  });
});

test('core/recent-store：recordRecent 复用同一条目并最多保留 10 条', async () => {
  await withScopedDb('recent-record', async () => {
    assert.equal(await recordRecent('file', null), null);
    const proto = { isSameEntry: async function (other) { return !!other && other.name === this.name; } };
    const h1 = Object.assign(Object.create(proto), { name: 'same' });
    const r1 = await recordRecent('file', h1, { extra: 1 });
    assert.ok(r1.id.startsWith('file-'));
    assert.equal(r1.extra, 1);
    const h2 = Object.assign(Object.create(proto), { name: 'same' });
    const r2 = await recordRecent('file', h2);
    assert.equal(r2.id, r1.id, 'isSameEntry 命中时复用记录 id');
    assert.equal(r2.extra, 1, '复用记录保留既有字段');
    assert.ok(await findRecentHandle('file', h2));
    assert.equal(await findRecentHandle('file', { name: 'same' }), null, '无 isSameEntry 不匹配');

    const throwing = { name: 'boom', isSameEntry: async () => { throw new Error('x'); } };
    assert.equal(await findRecentHandle('file', throwing), null);
    const fallback = await recordRecent('file', null, { name: 'extra' });
    assert.equal(fallback, null, '空句柄不写入');
    const emptyName = await recordRecent('file', {});
    assert.equal(emptyName.name, '未命名');

    for (let i = 0; i < 12; i++) await recordRecent('file', { name: 'bulk' + i });
    const list = await recentAll('file');
    assert.equal(list.length, 10, '最多保留 10 条');
    assert.ok(!list.some((x) => x.id === r1.id), '最旧记录被裁剪');
  });
});

test('core/recent-store：recordRecent workspace 写入 last-workspace 并支持改名兜底', async () => {
  await withScopedDb('recent-workspace', async () => {
    const ws = await recordRecent('workspace', { name: '我的工作区' });
    assert.ok(ws.id.startsWith('workspace-'));
    assert.equal(localStorage.getItem('me-last-workspace'), ws.id);
    assert.ok(await findRecentHandle('workspace', { isSameEntry: async (x) => x && x.name === '我的工作区' }));
    const extra = await recordRecent('workspace', {}, { name: 'extra-name' });
    assert.equal(extra.name, 'extra-name');
    assert.equal(localStorage.getItem('me-last-workspace'), extra.id);
  });
});

test('core/recent-store：IndexedDB 不可用时全部安全降级', async () => {
  const oldDB = globalThis.indexedDB;
  if (RecentStore.db) { try { RecentStore.db.close(); } catch (e) {} }
  RecentStore.db = null;
  globalThis.indexedDB = undefined;
  if (globalThis.window) globalThis.window.indexedDB = undefined;
  try {
    await assert.rejects(() => openRecentDb(), /IndexedDB unavailable/);
    assert.equal(await idbDraftPut({ id: 'current', md: 'x' }), false);
    assert.equal(await idbDraftGet(), null);
    await assert.doesNotReject(() => idbDraftClear());
    assert.deepEqual(await recentAll(), []);
    assert.equal(await recentPut({ id: 'x' }), false);
    await assert.doesNotReject(() => recentDelete('x'));
    assert.equal(await recordRecent('file', { name: 'x' }), null);
    assert.equal(await getRecent('x'), null);
  } finally {
    globalThis.indexedDB = oldDB;
    if (globalThis.window) globalThis.window.indexedDB = oldDB;
    RecentStore.db = null;
  }
});

test('core/recent-store：ensureHandlePermission 各分支', async () => {
  assert.equal(await ensureHandlePermission(null), false);
  assert.equal(await ensureHandlePermission({ name: 'legacy' }), true, '无 queryPermission 兼容通过');
  assert.equal(await ensureHandlePermission({ name: 'ok', queryPermission: async () => 'granted' }), true);
  assert.equal(await ensureHandlePermission({ name: 'no', queryPermission: async () => 'denied' }), false);
  assert.equal(await ensureHandlePermission({
    name: 'ask', queryPermission: async () => 'prompt', requestPermission: async () => 'granted',
  }, 'readwrite', true), true);
  assert.equal(await ensureHandlePermission({
    name: 'ask-deny', queryPermission: async () => 'prompt', requestPermission: async () => 'denied',
  }, 'read', true), false);
  assert.equal(await ensureHandlePermission({
    name: 'ask-no-req', queryPermission: async () => 'prompt', requestPermission: async () => 'granted',
  }, 'read', false), false, 'ask=false 时不调用 requestPermission');
  const sec = { name: 'sec', queryPermission: async () => { const e = new Error('gesture'); e.name = 'SecurityError'; throw e; } };
  assert.equal(await ensureHandlePermission(sec), false);
  const oldError = console.error;
  console.error = () => {};
  try {
    const boom = { name: 'boom', queryPermission: async () => { throw new Error('boom'); } };
    assert.equal(await ensureHandlePermission(boom), false);
  } finally {
    console.error = oldError;
  }
});