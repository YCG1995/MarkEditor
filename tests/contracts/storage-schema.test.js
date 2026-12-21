// 存储契约：锁定 localStorage key、IndexedDB 数据库/对象仓库/索引与备份格式。
// 重构只能移动实现位置，不能改变已发布数据的读写协议。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './../unit/browser-env.mjs';
import 'fake-indexeddb/auto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SRC = path.join(ROOT, 'src');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const sourceFiles = walk(SRC);
const allSource = sourceFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

const APPROVED_LOCAL_STORAGE_KEYS = [
  'me-settings',
  'me-draft',
  'me-draft:',
  'me-draft-backup-welcome',
  'me-welcome-rev',
  'me-sidebar',
  'me-last-workspace',
  'me-folded',
  'me-palette-recent',
  'me-p0-templates',
  'me-p0-hotkeys',
  'me-p0-actions',
  'me-p0-actions-visible',
  'me-p1-collapsed-lists',
  'me-p1-bookmarks',
  'me-show-markers',
  'me-running',
  'me-session-v2',
  'me-plugin-selfcheck-baseline',
  'me-plugin:',
];

test('已发布的 localStorage key 全部保留', () => {
  for (const key of APPROVED_LOCAL_STORAGE_KEYS) {
    if (key === 'me-p0-actions-visible') {
      assert.match(allSource, /me-p0-actions-visible|ACTION_KEY\s*\+\s*'-visible'/, '缺少 me-p0-actions-visible 派生键');
    } else {
      assert.ok(allSource.includes(key), `缺少 localStorage key：${key}`);
    }
  }
});

test('直接通过 ls* / localStorage.* 写入的字面量 key 必须在白名单内', () => {
  const approved = new Set(APPROVED_LOCAL_STORAGE_KEYS);
  const found = new Set();
  for (const file of sourceFiles) {
    const s = fs.readFileSync(file, 'utf8');
    for (const re of [
      /\bls(?:Set|Get|Remove)\(\s*['"]([^'"]+)['"]/g,
      /\blocalStorage\.(?:getItem|setItem|removeItem)\(\s*['"]([^'"]+)['"]/g,
    ]) {
      for (const m of s.matchAll(re)) found.add(m[1]);
    }
  }
  for (const key of found) {
    assert.ok(approved.has(key), `出现未登记的 storage key：${key}`);
  }
});

test('localStorage 键构造与恢复协议不变', async () => {
  const core = await import('../../src/modules/core.js');
  const { draftKeyFor } = await import('../../src/modules/io/drafts.js');
  const { RUNNING_KEY } = await import('../../src/modules/recovery.js');
  const { PALETTE_RECENT_KEY } = await import('../../src/modules/commands/palette-rank.js');
  const { PLUGIN_BASELINE_KEY } = await import('../../src/modules/plugins/self-check.js');

  assert.equal(draftKeyFor({ id: 'doc-1' }), 'me-draft');
  assert.equal(draftKeyFor({ id: 'doc-2' }), 'me-draft:doc-2');
  assert.equal(RUNNING_KEY, 'me-running');
  assert.equal(PALETTE_RECENT_KEY, 'me-palette-recent');
  assert.equal(PLUGIN_BASELINE_KEY, 'me-plugin-selfcheck-baseline');

  core.loadSettings();
  core.saveSettings();
  const raw = localStorage.getItem('me-settings');
  assert.ok(raw, 'saveSettings 必须写入 me-settings');
  const parsed = JSON.parse(raw);
  assert.equal(typeof parsed, 'object');
  assert.ok(parsed !== null);
});

test('IndexedDB：markeditor-history v2 stores(keyPath=id)', async () => {
  const core = await import('../../src/modules/core.js');
  core.RecentStore.db?.close();
  core.RecentStore.db = null;
  const db = await core.openRecentDb();
  try {
    assert.equal(db.name, 'markeditor-history');
    assert.equal(db.version, 2);
    assert.deepEqual([...db.objectStoreNames].sort(), ['drafts', 'handles']);
    assert.equal(db.transaction('handles').objectStore('handles').keyPath, 'id');
    assert.equal(db.transaction('drafts').objectStore('drafts').keyPath, 'id');
  } finally {
    db.close();
    core.RecentStore.db = null;
  }
});

test('IndexedDB：markeditor-trash v1 items + ts 索引', async () => {
  const trash = await import('../../src/modules/io/trash.js');
  assert.equal(trash.TRASH_DB_NAME, 'markeditor-trash');
  assert.equal(trash.TRASH_DB_VERSION, 1);
  assert.equal(trash.TRASH_STORE, 'items');
  trash.resetTrashDb();
  const db = await trash.openTrashDb();
  try {
    assert.equal(db.name, 'markeditor-trash');
    assert.equal(db.version, 1);
    assert.deepEqual([...db.objectStoreNames], ['items']);
    const store = db.transaction('items').objectStore('items');
    assert.equal(store.keyPath, 'id');
    assert.deepEqual([...store.indexNames], ['ts']);
  } finally {
    db.close();
    trash.resetTrashDb();
  }
});

test('IndexedDB：markeditor-versions v1 versions + docKey/docKeyTs 索引', async () => {
  const vh = await import('../../src/modules/version-history.js');
  assert.equal(vh.VERSION_DB_NAME, 'markeditor-versions');
  assert.equal(vh.VERSION_DB_VERSION, 1);
  assert.equal(vh.VERSION_STORE, 'versions');
  vh.resetVersionDb();
  const db = await vh.openVersionDb();
  try {
    assert.equal(db.name, 'markeditor-versions');
    assert.equal(db.version, 1);
    assert.deepEqual([...db.objectStoreNames], ['versions']);
    const store = db.transaction('versions').objectStore('versions');
    assert.equal(store.keyPath, 'id');
    assert.deepEqual([...store.indexNames].sort(), ['docKey', 'docKeyTs']);
  } finally {
    db.close();
    vh.resetVersionDb();
  }
});

test('备份格式 schema 与版本兼容范围不变', async () => {
  const bf = await import('../../src/modules/backup-format.js');
  assert.equal(bf.BACKUP_SCHEMA, 'markeditor-backup');
  assert.equal(bf.BACKUP_SCHEMA_VERSION, 2);
  assert.deepEqual(bf.SUPPORTED_BACKUP_SCHEMA_VERSIONS, [1, 2]);
});