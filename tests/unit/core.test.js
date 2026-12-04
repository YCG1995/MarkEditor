// core 模块纯逻辑单元测试：HTML 转义往返、安全链接白名单、字数统计、防抖、uid。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import 'fake-indexeddb/auto';
const core = await import('../../src/modules/core.js');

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
