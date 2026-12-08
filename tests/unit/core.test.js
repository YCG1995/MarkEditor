// core 模块纯逻辑单元测试：HTML 转义往返、安全链接白名单、字数统计、防抖、uid。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import 'fake-indexeddb/auto';
const core = await import('../../src/modules/core.js');

test('persistedMd 未绑定时返回空串', () => {
  assert.equal(core.persistedMd(), '');
});

test('escapeHtml / unescapeHtml 往返一致', () => {
  const raw = '<a href="x?a=1&b=2">标签 & "引号"</a>';
  const escaped = core.escapeHtml(raw);
  assert.equal(escaped.includes('<'), false);
  assert.equal(escaped.includes('>'), false);
  assert.equal(escaped.includes('"'), false);
  assert.equal(core.unescapeHtml(escaped), raw);
});

test('escapeAttr 额外处理单引号', () => {
  assert.equal(core.escapeAttr("it's"), "it&#39;s");
});

test('safeHref 放行安全协议与相对路径', () => {
  for (const u of ['https://e.com/a', 'http://e.com', 'mailto:a@b.com', '/abs/path', './rel', '../up', '#frag', 'plain'])
    assert.equal(core.safeHref(u), u);
});

test('safeHref 拦截危险协议，降级为 #', () => {
  for (const u of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)'])
    assert.equal(core.safeHref(u), '#');
});

test('safeHref 空白与空值安全（内部 trim）', () => {
  assert.equal(core.safeHref('  '), '');
  assert.equal(core.safeHref(''), '');
});

test('countWords 空字符串', () => {
  assert.deepEqual(core.countWords(''), { cjk: 0, words: 0, chars: 0 });
});

test('countWords 拉丁单词与非空白字符', () => {
  const r = core.countWords('hello world');
  assert.equal(r.words, 2);
  assert.equal(r.chars, 10);
  assert.equal(r.cjk, 0);
});

test('countWords 统计 CJK 字符', () => {
  assert.equal(core.countWords('你好').cjk, 2);
  const mix = core.countWords('hello你好');
  assert.equal(mix.cjk, 2);
  assert.equal(mix.words, 1);
  assert.equal(mix.chars, 7);
});

test('debounce 连续多次调用只在停顿后执行一次', async () => {
  let n = 0;
  const d = core.debounce(() => { n++; }, 20);
  d(); d(); d();
  assert.equal(n, 0);
  await new Promise(r => setTimeout(r, 45));
  assert.equal(n, 1);
  d();
  await new Promise(r => setTimeout(r, 45));
  assert.equal(n, 2);
});

test('uid 唯一且符合前缀格式', () => {
  const a = core.uid(), b = core.uid();
  assert.ok(a.startsWith('b'));
  assert.notEqual(a, b);
});


test('$, $$ 支持自定义根节点', () => {
  const root = { querySelector: () => 'one', querySelectorAll: () => ['a', 'b'] };
  assert.equal(core.$('#x', root), 'one');
  assert.deepEqual(core.$$('.x', root), ['a', 'b']);
});

test('setEditorRoot 同步 editor 与 ME.editor', () => {
  const oldME = globalThis.ME;
  const el = { id: 'editor' };
  core.setEditorRoot(el);
  assert.equal(core.editor, el);
  globalThis.ME = {};
  core.setEditorRoot(el);
  assert.equal(globalThis.ME.editor, el);
  globalThis.ME = oldME;
});

test('设置读写、默认值合并与外观变量', () => {
  core.lsRemove('me-settings');
  core.loadSettings();
  assert.equal(core.State.settings.image.mode, 'copy');
  assert.equal(core.State.settings.markdown.autoSave, true);

  core.State.settings.image.mode = 'base64';
  core.State.settings.appearance.fontSize = 18;
  core.saveSettings();
  core.State.settings.image.mode = 'copy';
  core.loadSettings();
  assert.equal(core.State.settings.image.mode, 'base64');
  assert.equal(core.State.settings.appearance.fontSize, 18);

  core.lsSet('me-temp', 'v');
  assert.equal(core.lsGet('me-temp'), 'v');
  core.lsRemove('me-temp');
  assert.equal(core.lsGet('me-temp'), null);

  const oldRoot = document.documentElement;
  const css = {};
  document.documentElement = { style: { setProperty: (k, v) => { css[k] = v; }, removeProperty: (k) => { delete css[k]; } } };
  try {
    core.State.zoom = 2;
    core.State.settings.appearance.fontFamily = 'Test Sans';
    core.applyAppearance();
    assert.equal(css['--editor-fs'], '36.0px');
    assert.equal(css['--editor-lh'], '1.7');
    assert.equal(css['--editor-font'], 'Test Sans');
    core.State.settings.appearance.fontFamily = '';
    core.applyAppearance();
    assert.equal(css['--editor-font'], undefined);
  } finally { document.documentElement = oldRoot; }
});

test('dirty / saved / confirmDiscard 状态流转', () => {
  core.State.dirty = false;
  core.State.filename = 'a.md';
  core.State.currentPath = '';
  core.markDirty();
  assert.equal(core.State.dirty, true);
  const rev = core.State.rev;
  core.bindPersistedMd(() => 'body');
  core.markSaved('body', rev - 1);
  assert.equal(core.State.dirty, true, '旧 rev 不清 dirty');
  core.markSaved('body', core.State.rev);
  assert.equal(core.State.dirty, false);
  assert.equal(core.persistedMd(), 'body');

  core.State.dirty = false;
  assert.equal(core.confirmDiscard(), true, '干净文档直接放行');
  core.State.dirty = true;
  const oldConfirm = globalThis.confirm;
  globalThis.confirm = () => false;
  assert.equal(core.confirmDiscard(), false);
  globalThis.confirm = () => true;
  assert.equal(core.confirmDiscard(), true);
  globalThis.confirm = oldConfirm;
  core.State.dirty = false;
});

test('保存序号：旧保存晚完成不能覆盖新保存', () => {
  core.State.saveSeq = 0;
  core.State.saveCompletedSeq = 0;
  const a = core.nextSaveSeq();
  const b = core.nextSaveSeq();
  assert.equal(a, 1);
  assert.equal(b, 2);
  assert.equal(core.saveSeqStillCurrent(a), true);
  assert.equal(core.commitSaveSeq(b), true);
  assert.equal(core.saveSeqStillCurrent(a), false);
  assert.equal(core.commitSaveSeq(a), false, '旧序号不能提交');
  assert.equal(core.commitSaveSeq(b), true, '同一最新序号可重入');
  core.State.saveSeq = 0;
  core.State.saveCompletedSeq = 0;
});

test('withSaveLock 同一句柄串行执行', async () => {
  const handle = {};
  let release;
  const gate = new Promise(r => { release = r; });
  const order = [];
  const p1 = core.withSaveLock(handle, async () => { order.push('a1'); await gate; order.push('a2'); });
  const p2 = core.withSaveLock(handle, async () => { order.push('b'); });
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(order, ['a1'], '第二个任务必须等第一个完成');
  release();
  await Promise.all([p1, p2]);
  assert.deepEqual(order, ['a1', 'a2', 'b']);
});

test('图片预览与未解析判断', () => {
  core.State.dirHandle = null;
  core.State.workspaceRoot = null;
  assert.equal(core.imagePreviewSrc('a.png'), 'a.png');
  core.State.workspaceRoot = {};
  assert.equal(core.imagePreviewSrc('a.png'), core.EMPTY_IMAGE_SRC);
  assert.equal(core.imagePreviewSrc('https://e.com/a.png'), 'https://e.com/a.png');
  core.State.workspaceRoot = null;

  const wrap = (src) => ({ querySelector: () => ({ getAttribute: () => src }) });
  assert.equal(core.isUnresolvedImageWrap(wrap('a.png')), true);
  assert.equal(core.isUnresolvedImageWrap(wrap(core.EMPTY_IMAGE_SRC)), true);
  assert.equal(core.isUnresolvedImageWrap(wrap('blob:x')), false);
  assert.equal(core.isUnresolvedImageWrap({ querySelector: () => null }), false);

  const oldAll = document.querySelectorAll;
  document.querySelectorAll = () => [wrap('a.png')];
  try { assert.equal(core.hasUnresolvedImages(), true); }
  finally { document.querySelectorAll = oldAll; }
});

test('toast 创建并移除提示', async () => {
  const oldCreate = document.createElement;
  const oldQuery = document.querySelector;
  const toastEl = { className: '', textContent: '', style: {}, remove() { this.removed = true; } };
  document.createElement = () => toastEl;
  document.querySelector = (sel) => (sel === '#toast-wrap' ? { appendChild() {} } : null);
  try {
    core.toast('hello', 1);
    assert.equal(toastEl.textContent, 'hello');
    await new Promise(r => setTimeout(r, 360));
    assert.equal(toastEl.removed, true);
  } finally {
    document.createElement = oldCreate;
    document.querySelector = oldQuery;
  }
});

test('recent / draft IndexedDB CRUD 与句柄权限', async () => {
  const db = await core.openRecentDb();
  assert.ok(db);
  assert.equal(await core.openRecentDb(), db, '缓存同一个 db');

  await core.idbDraftPut({ id: 'current', md: 'draft body' });
  assert.equal((await core.idbDraftGet()).md, 'draft body');
  await core.idbDraftClear();
  assert.equal(await core.idbDraftGet(), null);

  await core.recentPut({ id: 'r-file', kind: 'file', name: 'a.md', ts: 2 });
  await core.recentPut({ id: 'r-ws', kind: 'workspace', name: 'ws', ts: 1 });
  assert.equal((await core.recentAll('file')).length, 1);
  assert.equal((await core.recentAll()).length, 2);
  assert.equal((await core.getRecent('r-file')).name, 'a.md');
  await core.recentDelete('r-file');
  assert.equal(await core.getRecent('r-file'), null);

  const rec = await core.recordRecent('workspace', { name: 'my-ws' });
  assert.ok(rec && rec.id.startsWith('workspace-'));
  assert.equal(core.lsGet('me-last-workspace'), rec.id);

  assert.equal(await core.ensureHandlePermission(null), false);
  assert.equal(await core.ensureHandlePermission({ name: 'legacy' }), true);
  assert.equal(await core.ensureHandlePermission({ name: 'ok', queryPermission: async () => 'granted' }), true);
  assert.equal(await core.ensureHandlePermission({ name: 'no', queryPermission: async () => 'denied' }), false);
  assert.equal(await core.ensureHandlePermission({ name: 'ask', queryPermission: async () => 'prompt', requestPermission: async () => 'granted' }, 'readwrite', true), true);
  assert.equal(await core.ensureHandlePermission({ name: 'sec', queryPermission: async () => { const e = new Error('x'); e.name = 'SecurityError'; throw e; } }), false);
});

test('bootstrap_core 加载设置不抛异常', () => {
  const oldRoot = document.documentElement;
  document.documentElement = { style: { setProperty() {}, removeProperty() {} } };
  try { assert.doesNotThrow(() => core.bootstrap_core()); }
  finally { document.documentElement = oldRoot; }
});


test('核心工具边界：设置损坏、存储异常、外观默认值与状态分支', () => {
  core.lsSet('me-settings', '{bad json');
  core.loadSettings();
  assert.equal(core.State.settings.image.mode, 'copy');

  core.State.settings = {};
  core.State.zoom = 0;
  const oldRoot = document.documentElement;
  const css = {};
  document.documentElement = { style: { setProperty: (k, v) => { css[k] = v; }, removeProperty: (k) => { delete css[k]; } } };
  try {
    core.applyAppearance();
    assert.equal(css['--editor-fs'], '16.0px');
    assert.equal(css['--editor-lh'], '1.7');
  } finally { document.documentElement = oldRoot; }

  const oldSet = localStorage.setItem, oldGet = localStorage.getItem, oldRemove = localStorage.removeItem;
  localStorage.setItem = () => { throw new Error('denied'); };
  localStorage.getItem = () => { throw new Error('denied'); };
  localStorage.removeItem = () => { throw new Error('denied'); };
  try {
    assert.doesNotThrow(() => core.lsSet('x', 'y'));
    assert.equal(core.lsGet('x'), null);
    assert.doesNotThrow(() => core.lsRemove('x'));
  } finally {
    localStorage.setItem = oldSet; localStorage.getItem = oldGet; localStorage.removeItem = oldRemove;
  }

  const oldQuery = document.querySelector;
  document.querySelector = () => null;
  try { assert.doesNotThrow(() => core.updateFileStatus()); }
  finally { document.querySelector = oldQuery; }

  core.State.dirty = true;
  const rev = core.State.rev;
  core.markDirty();
  assert.equal(core.State.rev, rev + 1, 'dirty 时仍推进 rev');

  let n = 0;
  const d = core.debounce(() => n++, () => 5);
  d();
  return new Promise(resolve => setTimeout(() => { assert.equal(n, 1); resolve(); }, 25));
});

test('核心工具边界：safeHref / 图片 / 字数统计的空值分支', async () => {
  assert.equal(core.safeHref(0), '');
  assert.equal(core.imagePreviewSrc(0), '');
  assert.deepEqual(core.countWords('a1_- ，😀\n\t'), { cjk: 0, words: 1, chars: 7 });
  let n = 0;
  const d = core.debounce(() => n++, () => 5);
  d();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(n, 1);
});

test('recent 失败路径：IndexedDB 不可用时全部安全降级', async () => {
  const oldDB = globalThis.indexedDB;
  core.RecentStore.db = null;
  globalThis.indexedDB = undefined;
  try {
    await assert.rejects(() => core.openRecentDb(), /IndexedDB unavailable/);
    assert.equal(await core.idbDraftPut({ id: 'current', md: 'x' }), false);
    assert.equal(await core.idbDraftGet(), null);
    await core.idbDraftClear();
    assert.deepEqual(await core.recentAll(), []);
    assert.equal(await core.recentPut({ id: 'x' }), false);
    await core.recentDelete('x');
    assert.equal(await core.recordRecent('file', { name: 'x' }), null);
    assert.equal(await core.getRecent('x'), null);
  } finally {
    globalThis.indexedDB = oldDB;
    core.RecentStore.db = null;
  }
  await core.openRecentDb();
});

test('recent 记录复用、findRecentHandle 与裁剪', async () => {
  await core.openRecentDb();
  const proto = { isSameEntry: async function (other) { return other && other.name === this.name; } };
  const h1 = Object.assign(Object.create(proto), { name: 'reuse' });
  const r1 = await core.recordRecent('file', h1);
  assert.ok(r1);
  const h2 = Object.assign(Object.create(proto), { name: 'reuse' });
  const r2 = await core.recordRecent('file', h2);
  assert.equal(r2.id, r1.id, '同一条目复用 id');
  const found = await core.findRecentHandle('file', h2);
  assert.ok(found && found.id === r1.id);
  assert.equal(await core.findRecentHandle('file', { name: 'reuse' }), null, '无 isSameEntry 不匹配');

  for (let i = 0; i < 12; i++) await core.recordRecent('file', { name: 'bulk' + i });
  assert.ok((await core.recentAll('file')).length <= 10, '最近列表最多保留 10 条');
});

test('句柄权限：非安全异常走通用失败分支', async () => {
  const h = { name: 'boom', queryPermission: async () => { throw new Error('boom'); } };
  assert.equal(await core.ensureHandlePermission(h), false);
});


test('文件状态与图片未解析的兜底分支', () => {
  core.State.dirty = false; core.State.currentPath = '';
  const el = { textContent: '', title: '', classList: { toggle() {} } };
  const oldQ = document.querySelector;
  document.querySelector = (sel) => sel === '#st-file' ? el : oldQ.call(document, sel);
  try {
    core.updateFileStatus();
    assert.match(el.title, /已保存到磁盘/);
  } finally { document.querySelector = oldQ; }

  assert.equal(core.isUnresolvedImageWrap({ querySelector: () => ({ getAttribute: () => null }) }), true);
  assert.equal(core.isUnresolvedImageWrap({ querySelector: () => ({ getAttribute: () => 'https://x' }) }), false);
});

test('recent 记录的空句柄、名称兜底与比较异常', async () => {
  await core.openRecentDb();
  assert.equal(await core.recordRecent('file', null), null);
  assert.equal(await core.findRecentHandle('file', { isSameEntry: async () => { throw new Error('x'); } }), null);
  const a = await core.recordRecent('file', { name: '' }, { name: 'extra' });
  assert.equal(a.name, 'extra');
  const b = await core.recordRecent('file', Object.assign(Object.create({ isSameEntry: async () => false }), {}));
  assert.equal(b.name, '未命名');
  const plain = await core.recordRecent('file', { name: 'plain-no-entry' });
  assert.equal(plain.name, 'plain-no-entry');
  const c = await core.recordRecent('file', Object.assign(Object.create({ isSameEntry: async () => false }), { name: 'no-match' }));
  assert.ok(c);
  assert.equal(await core.findRecentHandle('file', { isSameEntry: async () => false }), null);
});

test('句柄权限：无查询能力、拒绝与 SecurityError', async () => {
  assert.equal(await core.ensureHandlePermission({ name: 'legacy' }), true);
  assert.equal(await core.ensureHandlePermission({ name: 'denied', queryPermission: async () => 'denied' }), false);
  const sec = { name: 'sec', queryPermission: async () => { const e = new Error('gesture'); e.name = 'SecurityError'; throw e; } };
  assert.equal(await core.ensureHandlePermission(sec), false);
});

test('countWords：标点、空白与纯符号', () => {
  assert.deepEqual(core.countWords('!!! ...'), { cjk: 0, words: 0, chars: 6 });
  assert.deepEqual(core.countWords('中文abc_def-1'), { cjk: 2, words: 1, chars: 11 });
});


test('文件状态：有路径时不带空分隔符', () => {
  core.State.dirty = false; core.State.currentPath = '/tmp/a.md';
  const el = { textContent: '', title: '', classList: { toggle() {} } };
  const oldQ = document.querySelector;
  document.querySelector = (sel) => sel === '#st-file' ? el : oldQ.call(document, sel);
  try { core.updateFileStatus(); assert.match(el.title, /^\/tmp\/a\.md · /); }
  finally { document.querySelector = oldQ; }
});

test('句柄权限：缺省名称走空串兜底', async () => {
  assert.equal(await core.ensureHandlePermission({}), true);
  assert.equal(await core.ensureHandlePermission({ queryPermission: async () => 'denied' }), false);
  const sec = { queryPermission: async () => { const e = new Error('x'); e.name = 'SecurityError'; throw e; } };
  assert.equal(await core.ensureHandlePermission(sec), false);
  const generic = { queryPermission: async () => { throw new Error('x'); } };
  assert.equal(await core.ensureHandlePermission(generic), false);
});

test('countWords：单词后接标点', () => {
  assert.deepEqual(core.countWords('abc!'), { cjk: 0, words: 1, chars: 4 });
});
