import './browser-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { State, editor } from '../../src/modules/core.js';
import * as insert from '../../src/modules/commands/insert.js';
import { resetStateObject } from './helpers/editor-fixture.js';
import { createElementStub } from './helpers/dom-stub.js';

function withNoSelection(fn) {
  const oldSel = globalThis.getSelection;
  globalThis.getSelection = () => null;
  resetStateObject(State);
  try { return fn(); } finally { globalThis.getSelection = oldSel; }
}

function fakeBlock(type, text = '') {
  const calls = { after: [], replaceWith: [] };
  const el = createElementStub('div', { dataset: { type }, textContent: text });
  el.after = (node) => { calls.after.push(node); };
  el.replaceWith = (node) => { calls.replaceWith.push(node); };
  el.calls = calls;
  return el;
}

test('commands/insert：导出全部 11 个插入命令', () => {
  for (const name of [
    'insertNewBlock', 'insertCodeblock', 'insertMath', 'insertMermaid', 'insertMarkmap',
    'insertWavedrom', 'insertChart', 'insertFunctionPlot', 'insertHr', 'insertToc', 'insertDate',
  ]) {
    assert.equal(typeof insert[name], 'function', `${name} 应为函数`);
  }
});

test('commands/insert：无活动块时追加到编辑器并补尾部段落与聚焦新块', () => {
  withNoSelection(() => {
    State.activeBlock = null;
    const appended = [];
    const oldAppend = editor.appendChild;
    editor.appendChild = (node) => { appended.push(node); return node; };
    try {
      const nb = fakeBlock('hr');
      let focused = null;
      const ret = insert.insertNewBlock(() => nb, (b) => { focused = b; });
      assert.equal(ret, nb);
      assert.equal(appended[0], nb, '新块应追加到编辑器');
      assert.ok(appended.length >= 1);
      assert.equal(focused, nb);
      assert.equal(nb.calls.after.length, 1, '新块后应追加尾部段落');
      assert.equal(nb.calls.after[0].dataset.type, 'paragraph');
    } finally { editor.appendChild = oldAppend; }
  });
});

test('commands/insert：活动空文本块被替换而非追加', () => {
  withNoSelection(() => {
    const old = fakeBlock('paragraph', '');
    State.activeBlock = old;
    const nb = fakeBlock('hr');
    let focused = null;
    const ret = insert.insertNewBlock(() => nb, (b) => { focused = b; });
    assert.equal(ret, nb);
    assert.deepEqual(old.calls.replaceWith, [nb]);
    assert.equal(old.calls.after.length, 0);
    assert.equal(nb.calls.after.length, 1);
    assert.equal(focused, nb);
  });
});

test('commands/insert：活动非文本块在后方插入新块', () => {
  withNoSelection(() => {
    const old = fakeBlock('codeblock', 'x');
    State.activeBlock = old;
    const nb = fakeBlock('hr');
    let focused = null;
    const ret = insert.insertNewBlock(() => nb, (b) => { focused = b; });
    assert.equal(ret, nb);
    assert.deepEqual(old.calls.after, [nb]);
    assert.equal(nb.calls.after.length, 1);
    assert.equal(focused, nb);
  });
});