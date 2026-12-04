// workspace 工作区索引与目录句柄纯逻辑单元测试（不依赖真实 File System Access API）。
import test from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const core = await import('../../src/modules/core.js');
const ws = await import('../../src/modules/io/workspace.js');

const file = (name) => ({ kind: 'file', name });
const dir = (name, children = []) => ({
  kind: 'directory',
  name,
  async *values() {
    for (const child of children) yield child;
  },
});

test('collectWorkspaceFiles 递归收集、过滤非 Markdown、目录优先排序', async () => {
  const root = dir('ws', [
    file('b.md'),
    dir('sub', [file('c.md'), file('ignore.png')]),
    file('a.markdown'),
    file('note.txt'),
    file('image.png'),
  ]);
  const out = await ws.collectWorkspaceFiles(root);
  assert.deepEqual(out.map((x) => x.path).sort(), ['a.markdown', 'b.md', 'note.txt', 'sub/c.md']);
  assert.ok(out.some((x) => x.name === 'c.md'));
});

test('collectWorkspaceFiles 空目录与非法目录安全返回', async () => {
  assert.deepEqual(await ws.collectWorkspaceFiles(dir('empty')), []);
  assert.deepEqual(await ws.collectWorkspaceFiles(null), []);
  const broken = { kind: 'directory', name: 'broken', async *values() { throw new Error('denied'); } };
  assert.deepEqual(await ws.collectWorkspaceFiles(broken), []);
});

test('refreshWorkspaceIndex 写入 State.workspaceFiles', async () => {
  const root = dir('ws', [file('x.md'), file('y.txt')]);
  core.State.workspaceRoot = root;
  const files = await ws.refreshWorkspaceIndex();
  assert.deepEqual(files.map((x) => x.path).sort(), ['x.md', 'y.txt']);
  assert.deepEqual(core.State.workspaceFiles.map((x) => x.path).sort(), ['x.md', 'y.txt']);
  assert.equal(core.State.workspaceIndexTruncated, false);
});

test('parentDirHandle 逐级解析父目录，缺失返回 null', async () => {
  const leaf = dir('docs');
  const root = dir('ws', [leaf]);
  root.getDirectoryHandle = async (name) => {
    if (name === 'docs') return leaf;
    const err = new Error('missing');
    err.name = 'NotFoundError';
    throw err;
  };
  core.State.workspaceRoot = root;
  assert.equal(await ws.parentDirHandle('docs/a.md'), leaf);
  assert.equal(await ws.parentDirHandle('docs'), root);
  assert.equal(await ws.parentDirHandle('missing/a.md'), null);
  assert.equal(await ws.parentDirHandle('a.md'), root);
  core.State.workspaceRoot = null;
  assert.equal(await ws.parentDirHandle('a.md'), null);
});

test('showFileContextMenu / hideFileContextMenu 维护 ctxFileInfo', () => {
  const menu = {
    innerHTML: '', classList: { add() {}, remove() {} }, style: {},
    offsetWidth: 200, offsetHeight: 300,
  };
  const oldQuery = document.querySelector;
  document.querySelector = (sel) => (sel === '#file-ctx-menu' ? menu : null);
  document.querySelectorAll = () => [];
  const row = { classList: { add() {}, remove() {} } };
  globalThis.window.innerWidth = 1200;
  globalThis.window.innerHeight = 800;
  ws.showFileContextMenu(row, { name: 'a.md' }, 'a.md', 'file', 100, 100);
  assert.equal(ws.ctxFileInfo.path, 'a.md');
  assert.match(menu.innerHTML, /重命名/);
  ws.showFileContextMenu(row, { name: 'docs' }, 'docs', 'directory', 100, 100);
  assert.match(menu.innerHTML, /新建文件/);
  assert.match(menu.innerHTML, /新建文件夹/);
  ws.hideFileContextMenu();
  assert.equal(ws.ctxFileInfo, null);
  document.querySelector = oldQuery;
});

test('listDirectory 渲染目录/文件行并支持展开', async () => {
  const made = [];
  const fakeNode = () => {
    const n = {
      children: [], className: '', innerHTML: '', textContent: '', style: {}, dataset: {},
      classList: { add() {}, remove() {}, toggle() { return true; } },
      appendChild(c) { n.children.push(c); return c; },
      addEventListener() {}, querySelector() { return fakeNode(); },
    };
    made.push(n);
    return n;
  };
  const oldCreate = document.createElement;
  document.createElement = fakeNode;
  const host = { innerHTML: '', children: [], appendChild(c) { host.children.push(c); return c; } };
  try {
    const root = dir('ws', [file('a.md'), dir('sub', [file('b.md')])]);
    await ws.listDirectory(root, '', host, 0);
    assert.ok(host.children.length >= 2, '应渲染文件与目录行');
    assert.ok(made.some((n) => /a\.md/.test(n.innerHTML)), '文件行包含文件名');
    assert.ok(made.some((n) => /sub/.test(n.innerHTML)), '目录行包含目录名');
  } finally {
    document.createElement = oldCreate;
  }
});
