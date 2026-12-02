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
