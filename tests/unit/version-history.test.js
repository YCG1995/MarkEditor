import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import * as vh from '../../src/modules/version-history.js';
import { contentHash, docKeyOf, planRetention } from '../../src/modules/version-history.js';

function versions(n, opts = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'v' + i,
    ts: 1000 + i,
    bytes: opts.bytes || 100,
    label: opts.label ? opts.label(i) : '自动快照'
  }));
}

test('版本历史：内容哈希稳定且区分内容', () => {
  assert.equal(contentHash('alpha'), contentHash('alpha'));
  assert.notEqual(contentHash('alpha'), contentHash('beta'));
  assert.match(contentHash(''), /^[0-9a-f]{16}$/);
  assert.equal(contentHash('中文\n😀'), contentHash('中文\n😀'));
});

test('版本历史：docKey 优先路径，无路径用文件名', () => {
  assert.equal(docKeyOf('a.md', 'docs/a.md'), 'docs/a.md');
  assert.equal(docKeyOf('a.md', ''), 'a.md');
  assert.equal(docKeyOf('', ''), 'untitled.md');
});

test('版本历史：默认保留最新 50 个', () => {
  const list = versions(60);
  const plan = planRetention(list);
  assert.equal(plan.count, 50);
  assert.equal(plan.deleteIds.length, 10);
  assert.deepEqual(plan.deleteIds, list.slice(0, 10).map(v => v.id).reverse());
});

test('版本历史：旧的手动保存最多额外保护 10 个', () => {
  const list = versions(60, { label: i => (i >= 45 && i < 55 ? '手动保存' : '自动快照') });
  const plan = planRetention(list);
  assert.equal(plan.count, 50);
  for (let i = 45; i < 55; i++) assert.ok(plan.keepIds.includes('v' + i), 'v' + i + ' 应保留');
  assert.deepEqual(plan.deleteIds, list.slice(0, 10).map(v => v.id).reverse());
});

test('版本历史：字节上限优先淘汰最旧版本', () => {
  const list = versions(20, { bytes: 2 * 1024 * 1024 });
  const plan = planRetention(list, { maxBytes: 10 * 1024 * 1024, maxCount: 50 });
  assert.equal(plan.count, 5);
  assert.equal(plan.bytes, 10 * 1024 * 1024);
  assert.deepEqual(plan.deleteIds, list.slice(0, 15).map(v => v.id).reverse());
});

test('版本历史：空列表', () => {
  assert.deepEqual(planRetention([]), { keepIds: [], deleteIds: [], count: 0, bytes: 0 });
});

test('版本历史：缺失字节按 0 计入', () => {
  const plan = planRetention([{ id: 'zero', ts: 1 }], { keepRecent: 1, maxCount: 1 });
  assert.equal(plan.bytes, 0);
  assert.deepEqual(plan.keepIds, ['zero']);
});


test('版本历史：真实 IndexedDB 写入、列表、读取与去重', async () => {
  vh.resetVersionDb();
  const first = await vh.putVersion({ docKey: 'db/doc.md', docName: 'doc.md', md: '# 标题\n正文', label: '手动保存', appVersion: 'unit' });
  assert.equal(first.ok, true);
  assert.equal(first.skipped, false);
  assert.equal(first.record.docKey, 'db/doc.md');
  assert.equal(first.record.label, '手动保存');

  const list = await vh.listVersions('db/doc.md');
  assert.equal(list.length, 1);
  assert.equal(list[0].hash, contentHash('# 标题\n正文'));
  assert.equal(list[0].encoding, 'gzip');

  const got = await vh.getVersion(first.record.id);
  assert.equal(got.md, '# 标题\n正文');
  assert.equal(got.docName, 'doc.md');

  const latest = await vh.latestVersion('db/doc.md');
  assert.equal(latest.id, first.record.id);

  const again = await vh.putVersion({ docKey: 'db/doc.md', docName: 'doc.md', md: '# 标题\n正文' });
  assert.equal(again.ok, true);
  assert.equal(again.skipped, true);
  assert.equal((await vh.listVersions('db/doc.md')).length, 1);
});

test('版本历史：无压缩环境回退 raw 并可读回', async () => {
  const cs = globalThis.CompressionStream, ds = globalThis.DecompressionStream;
  globalThis.CompressionStream = undefined; globalThis.DecompressionStream = undefined;
  try {
    vh.resetVersionDb();
    const r = await vh.putVersion({ docKey: 'raw/doc.md', md: '纯文本 raw' });
    assert.equal(r.record.encoding, 'raw');
    const got = await vh.getVersion(r.record.id);
    assert.equal(got.md, '纯文本 raw');
    assert.equal(vh.gzipAvailable(), false);
  } finally {
    globalThis.CompressionStream = cs; globalThis.DecompressionStream = ds;
  }
  assert.equal(vh.gzipAvailable(), true);
});

test('版本历史：备份导出全部文档并可按原时间戳导入', async () => {
  vh.resetVersionDb();
  await vh.putVersion({ docKey: 'backup/a.md', docName: 'a.md', ts: 100, label: '手动保存', md: '# A1' });
  await vh.putVersion({ docKey: 'backup/b.md', docName: 'b.md', ts: 200, label: '快照', md: '# B1' });
  const exported = await vh.exportAllVersions();
  const mine = exported.filter(v => v.docKey.startsWith('backup/'));
  assert.equal(mine.length, 2);
  assert.equal(mine.find(v => v.docKey === 'backup/a.md').md, '# A1');
  await vh.clearVersions('backup/a.md');
  await vh.clearVersions('backup/b.md');
  const imported = await vh.importVersions(mine);
  assert.equal(imported.imported, 2);
  assert.equal(imported.failed, 0);
  assert.equal((await vh.listVersions('backup/a.md')).length, 1);
  assert.equal((await vh.getVersion((await vh.listVersions('backup/a.md'))[0].id)).md, '# A1');
  const duplicate = await vh.importVersions(mine);
  assert.equal(duplicate.skipped, 2);
});

test('版本历史：并发写入串行化且不丢版本', async () => {
  vh.resetVersionDb();
  await Promise.all([
    vh.putVersion({ docKey: 'race/doc.md', md: 'one' }),
    vh.putVersion({ docKey: 'race/doc.md', md: 'two' }),
    vh.putVersion({ docKey: 'race/doc.md', md: 'three' }),
  ]);
  const list = await vh.listVersions('race/doc.md');
  assert.equal(list.length, 3);
  const bodies = await Promise.all(list.map(v => vh.getVersion(v.id)));
  assert.deepEqual(bodies.map(x => x.md).sort(), ['one', 'three', 'two']);
});

test('版本历史：备份导入的非法列表与数据库失败分支', async () => {
  vh.resetVersionDb();
  const empty = await vh.importVersions(null);
  assert.deepEqual(empty, { imported: 0, skipped: 0, failed: 0 });
  const skipped = await vh.importVersions([null, { md: 1 }, { docKey: 'x', md: 'ok' }]);
  assert.equal(skipped.imported, 1);
  const idb = globalThis.indexedDB;
  globalThis.indexedDB = undefined;
  vh.resetVersionDb();
  try {
    assert.deepEqual(await vh.exportAllVersions(), []);
    const failed = await vh.importVersions([{ docKey: 'x', md: 'will fail' }]);
    assert.equal(failed.failed, 1);
  } finally {
    globalThis.indexedDB = idb;
    vh.resetVersionDb();
  }
});

test('版本历史：删除、清空与按保留策略裁剪', async () => {
  vh.resetVersionDb();
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const r = await vh.putVersion({ docKey: 'prune/doc.md', md: 'v' + i, ts: 1000 + i });
    ids.push(r.record.id);
  }
  assert.equal((await vh.listVersions('prune/doc.md')).length, 6);
  assert.equal(await vh.deleteVersion(ids[0]), true);
  assert.equal(await vh.deleteVersion('missing-id'), false);
  assert.equal((await vh.listVersions('prune/doc.md')).length, 5);

  const plan = await vh.pruneVersions('prune/doc.md', { maxCount: 2, keepRecent: 1, maxBytes: 1024 * 1024, keepManual: 0 });
  assert.equal(plan.count, 2);
  assert.equal((await vh.listVersions('prune/doc.md')).length, 2);

  const removed = await vh.clearVersions('prune/doc.md');
  assert.equal(removed, 2);
  assert.deepEqual(await vh.listVersions('prune/doc.md'), []);
  assert.equal(await vh.getVersion('missing-id'), null);
});

test('版本历史：IndexedDB 不可用时降级不抛异常', async () => {
  const old = globalThis.indexedDB;
  globalThis.indexedDB = undefined;
  vh.resetVersionDb();
  try {
    await assert.rejects(() => vh.openVersionDb(), /IndexedDB unavailable/);
    assert.equal(await vh.latestVersion('none/doc.md'), null);
    assert.deepEqual(await vh.listVersions('none/doc.md'), []);
    globalThis.indexedDB = old;
  } finally {
    globalThis.indexedDB = old;
  }
  vh.resetVersionDb();
});


test('版本历史：纯函数空值与缺失字段', () => {
  assert.equal(docKeyOf(null, null), 'untitled.md');
  assert.equal(docKeyOf('  ', '   '), 'untitled.md');
  assert.match(contentHash(null), /^[0-9a-f]{16}$/);
  const list = [
    { id: 'a', ts: undefined, bytes: 'x', label: '手动保存' },
    { id: 'b', ts: 1, bytes: undefined, label: '自动' },
    { id: 'c', ts: null, bytes: 1 },
    { id: 'd', ts: 2, bytes: 0, label: '自动' },
  ];
  const plan = planRetention(list, { keepRecent: 1, keepManual: 1, maxCount: 2, maxBytes: 10 });
  assert.ok(plan.keepIds.includes('d'));
  assert.ok(plan.count <= 2);
});

test('版本历史：putVersion 默认输入与 raw/null 数据读取', async () => {
  vh.resetVersionDb();
  const r = await vh.putVersion({});
  assert.equal(r.ok, true);
  assert.equal(r.record.docKey, 'untitled.md');
  const r2 = await vh.putVersion();
  assert.equal(r2.skipped, true);

  const db = await vh.openVersionDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(vh.VERSION_STORE, 'readwrite');
    tx.objectStore(vh.VERSION_STORE).put({
      id: 'v_raw_null', docKey: 'raw/doc', docName: 'raw', ts: 10, label: '快照',
      encoding: 'raw', data: null, bytes: 0, storedBytes: 0, hash: contentHash(''),
    });
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  const got = await vh.getVersion('v_raw_null');
  assert.equal(got.md, '');
});

test('版本历史：解压不可用与数据库异常降级', async () => {
  const db = await vh.openVersionDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(vh.VERSION_STORE, 'readwrite');
    tx.objectStore(vh.VERSION_STORE).put({
      id: 'v_gzip_missing', docKey: 'gzip/doc', docName: 'gzip', ts: 11, label: '快照',
      encoding: 'gzip', data: new ArrayBuffer(8), bytes: 0, storedBytes: 8, hash: 'h',
    });
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  const old = globalThis.DecompressionStream;
  delete globalThis.DecompressionStream;
  try { await assert.rejects(() => vh.getVersion('v_gzip_missing'), /不支持解压/); }
  finally { globalThis.DecompressionStream = old; }

  const oldDb = globalThis.indexedDB;
  globalThis.indexedDB = undefined; vh.resetVersionDb();
  try { assert.equal(await vh.latestVersion('x'), null); }
  finally { globalThis.indexedDB = oldDb; vh.resetVersionDb(); }
});


test('版本历史：空文档 latest 与 null md 写入', async () => {
  vh.resetVersionDb();
  assert.equal(await vh.latestVersion('no-such-doc'), null);
  const r = await vh.putVersion({ docKey: 'null-md', md: null });
  assert.equal(r.ok, true);
  assert.equal(r.record.hash, contentHash(''));
});


test('版本历史：保留计划中正字节数的分支', () => {
  const plan = planRetention([{ id: 'a', ts: 1, bytes: 5 }], { keepRecent: 0, maxCount: 1, maxBytes: 100 });
  assert.deepEqual(plan.keepIds, ['a']);
  assert.equal(plan.bytes, 5);
});
