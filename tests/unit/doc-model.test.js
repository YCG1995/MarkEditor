// v2.0 文档模型：文档 id、默认字段与 State 捕获/回写。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const core = await import('../../src/modules/core.js');
const dm = await import('../../src/modules/doc-model.js');

test('文档模型：新文档默认值与字段', () => {
  const d = dm.newDoc({ filename: 'a.md' });
  assert.equal(d.filename, 'a.md');
  assert.equal(d.currentPath, '');
  assert.equal(d.md, '');
  assert.equal(d.mode, 'render');
  assert.equal(d.dirty, false);
  assert.ok(Array.isArray(d.history.stack));
  assert.equal(d.history.idx, -1);
  assert.equal(d.imageUrls instanceof Set, true);
  assert.equal(d.imageUrlCache instanceof Map, true);
});

test('文档模型：id 单调递增且可被查找', () => {
  const a = dm.newDoc({ filename: 'one.md' });
  const b = dm.newDoc({ filename: 'two.md' });
  assert.notEqual(a.id, b.id);
  dm.addDoc(a); dm.addDoc(b);
  assert.equal(dm.docById(a.id), a);
  assert.equal(dm.docById(b.id), b);
  dm.removeDoc(a.id); dm.removeDoc(b.id);
  assert.equal(dm.docById(a.id), null);
});

test('文档模型：captureDocFields / applyDocFields 往返', () => {
  const d = dm.newDoc({ filename: 'roundtrip.md' });
  const s = core.State;
  s.filename = 'roundtrip.md';
  s.currentPath = 'docs/roundtrip.md';
  s.dirty = true;
  s.rev = 7;
  s.encoding = 'gb18030';
  s.eol = 'crlf';
  s.sourceMode = true;
  dm.captureDocFields(d);
  assert.equal(d.filename, 'roundtrip.md');
  assert.equal(d.currentPath, 'docs/roundtrip.md');
  assert.equal(d.dirty, true);
  assert.equal(d.rev, 7);
  assert.equal(d.encoding, 'gb18030');
  assert.equal(d.eol, 'crlf');
  assert.equal(d.mode, 'source');

  s.filename = 'other.md';
  s.currentPath = '';
  s.dirty = false;
  s.rev = 0;
  s.encoding = 'utf-8';
  s.eol = 'lf';
  s.sourceMode = false;
  dm.applyDocFields(d);
  assert.equal(s.filename, 'roundtrip.md');
  assert.equal(s.currentPath, 'docs/roundtrip.md');
  assert.equal(s.dirty, true);
  assert.equal(s.rev, 7);
  assert.equal(s.encoding, 'gb18030');
  assert.equal(s.eol, 'crlf');
  assert.equal(s.sourceMode, true);
});

test('文档模型：未命名文档自动避让重名', () => {
  const d = dm.newDoc({ filename: 'untitled.md' });
  dm.addDoc(d);
  const name = dm.nextUntitledName();
  assert.equal(name, 'untitled-2.md');
  dm.removeDoc(d.id);
});


test('文档模型：活动文档回退、添加去重与删除缺失', () => {
  const docs = dm.DocStore.docs.slice();
  const activeId = dm.DocStore.activeId;
  try {
    const a = dm.newDoc({ filename: 'a.md' });
    dm.DocStore.docs = [a];
    dm.DocStore.activeId = 'missing';
    assert.equal(dm.activeDoc(), a, '活动 id 失效回退到首个文档');
    dm.DocStore.docs = [];
    assert.equal(dm.activeDoc(), null, '空文档列表返回 null');

    assert.equal(dm.addDoc(null), null);
    assert.equal(dm.addDoc(a), a);
    assert.equal(dm.addDoc(a), a, '重复 id 返回已有文档');
    assert.equal(dm.hasDoc(a.id), true);
    assert.equal(dm.hasDoc('missing'), false);
    assert.equal(dm.removeDoc('missing'), null);
  } finally {
    dm.DocStore.docs = docs;
    dm.DocStore.activeId = activeId;
  }
});

test('文档模型：空文档捕获/回写安全返回 null', () => {
  assert.equal(dm.captureDocFields(null), null);
  assert.equal(dm.applyDocFields(null), null);
});

test('文档模型：未命名名称从空列表和连续编号中避让', () => {
  const docs = dm.DocStore.docs.slice();
  try {
    dm.DocStore.docs = [];
    assert.equal(dm.nextUntitledName(), 'untitled.md');
    dm.DocStore.docs = [
      dm.newDoc({ filename: 'untitled.md' }),
      dm.newDoc({ filename: 'Untitled-2.md' }),
      dm.newDoc({ filename: 'untitled-3.md' }),
    ];
    assert.equal(dm.nextUntitledName(), 'untitled-4.md');
  } finally {
    dm.DocStore.docs = docs;
  }
});

test('文档模型：newDoc 接受显式 id 与 source/raw 分支', () => {
  const d = dm.newDoc({ id: 'doc-42', mode: 'source', md: 0, filename: '', lastDraftMd: null, _serDirty: false });
  assert.equal(d.id, 'doc-42');
  assert.equal(d.mode, 'source');
  assert.equal(d.md, '0');
  assert.equal(d.filename, 'untitled.md');
  assert.equal(d.lastDraftMd, null);
  assert.equal(d._serDirty, false);
  assert.ok(dm.DocStore.seq >= 42);
});


test('文档模型：空值、非数组与 source 往返分支', () => {
  const d = dm.newDoc({ id: 'custom-id', filename: null, _serCache: null, _astSource: null, referenceDefinitions: 'bad', mode: 'source' });
  assert.equal(d.filename, 'untitled.md');
  assert.equal(d._serCache, null);
  assert.equal(d._astSource, null);
  assert.deepEqual(d.referenceDefinitions, []);
  const docs = dm.DocStore.docs.slice(), active = dm.DocStore.activeId;
  const savedMode = core.State.sourceMode;
  try {
    dm.DocStore.docs = [d]; dm.DocStore.activeId = d.id;
    core.State.sourceMode = true;
    assert.equal(dm.captureDocFields(d).mode, 'source');
    assert.equal(dm.applyDocFields(d).id, d.id);
    assert.equal(core.State.sourceMode, true);
  } finally {
    dm.DocStore.docs = docs; dm.DocStore.activeId = active; core.State.sourceMode = savedMode;
  }
});

test('文档模型：未命名文件名空值不参与比较', () => {
  const docs = dm.DocStore.docs.slice();
  try {
    dm.DocStore.docs = [{ id: 'x', filename: null }, { id: 'y', filename: 'untitled.md' }];
    assert.equal(dm.nextUntitledName(), 'untitled-2.md');
  } finally { dm.DocStore.docs = docs; }
});


test('文档模型：缓存字段保留原值与渲染模式', () => {
  const d = dm.newDoc({ _serCache: { a: 1 }, _astSource: 'src', referenceDefinitions: ['x'] });
  assert.deepEqual(d._serCache, { a: 1 });
  assert.equal(d._astSource, 'src');
  assert.deepEqual(d.referenceDefinitions, ['x']);
  const docs = dm.DocStore.docs.slice(), active = dm.DocStore.activeId, mode = core.State.sourceMode;
  try {
    dm.DocStore.docs = [d]; dm.DocStore.activeId = d.id;
    core.State.sourceMode = false;
    assert.equal(dm.captureDocFields(d).mode, 'render');
  } finally { dm.DocStore.docs = docs; dm.DocStore.activeId = active; core.State.sourceMode = mode; }
});


test('文档模型：启动时使用 State.filename 作为首个文档名', async () => {
  const saved = core.State.filename;
  core.State.filename = 'seed.md';
  try {
    const fresh = await import('../../src/modules/doc-model.js?seed-name');
    assert.equal(fresh.DocStore.docs[0].filename, 'seed.md');
  } finally { core.State.filename = saved; }
});


test('文档模型：启动时文件名为空回退 untitled', async () => {
  const saved = core.State.filename;
  core.State.filename = '';
  try {
    const fresh = await import('../../src/modules/doc-model.js?empty-name');
    assert.equal(fresh.DocStore.docs[0].filename, 'untitled.md');
  } finally { core.State.filename = saved; }
});
