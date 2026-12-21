import './browser-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { State, sourceArea } from '../../src/modules/core.js';
import {
  setBlockType, WRAP_PAIRS, doWrap, wrapTextarea, wrapTextareaSel, setBlockTypeSource,
} from '../../src/modules/commands/format.js';
import { resetStateObject } from './helpers/editor-fixture.js';

function setSource(value, start = 0, end = start) {
  sourceArea.value = value;
  sourceArea.selectionStart = start;
  sourceArea.selectionEnd = end;
  State.sourceMode = true;
}

test('commands/format：WRAP_PAIRS 映射保持稳定', () => {
  assert.deepEqual(WRAP_PAIRS, {
    bold: ['**', '**'], italic: ['*', '*'], underline: ['<u>', '</u>'],
    strike: ['~~', '~~'], mark: ['==', '=='], code: ['`', '`'],
  });
});

test('commands/format：只读模式阻止 setBlockType 与 doWrap', () => {
  resetStateObject(State);
  State.view.readOnly = true;
  setSource('# old\nbody', 0, 5);
  setBlockType('heading', 2);
  assert.equal(sourceArea.value, '# old\nbody', '只读时不修改源码');

  setSource('hello', 0, 5);
  doWrap('bold');
  assert.equal(sourceArea.value, 'hello', '只读时不包裹选区');
  State.view.readOnly = false;
});

test('commands/format：doWrap 忽略未知类型，源码模式按 WRAP_PAIRS 包裹', () => {
  resetStateObject(State);
  setSource('hello', 0, 5);
  doWrap('unknown');
  assert.equal(sourceArea.value, 'hello');
  doWrap('bold');
  assert.equal(sourceArea.value, '**hello**');
  assert.equal(sourceArea.selectionStart, 2);
  assert.equal(sourceArea.selectionEnd, 7);
});

test('commands/format：wrapTextarea 包裹、移除选中标记、空选区插入与单字符嵌套', () => {
  resetStateObject(State);
  setSource('hello world', 0, 5);
  wrapTextarea(['**', '**']);
  assert.equal(sourceArea.value, '**hello** world');
  assert.deepEqual([sourceArea.selectionStart, sourceArea.selectionEnd], [2, 7]);

  setSource('**hi**', 0, 6);
  wrapTextarea(['**', '**']);
  assert.equal(sourceArea.value, 'hi', '选区含完整标记时移除');
  assert.deepEqual([sourceArea.selectionStart, sourceArea.selectionEnd], [0, 2]);

  setSource('ab', 1, 1);
  wrapTextarea(['`', '`']);
  assert.equal(sourceArea.value, 'a``b');
  assert.deepEqual([sourceArea.selectionStart, sourceArea.selectionEnd], [2, 2]);

  setSource('**b**', 2, 3);
  wrapTextarea(['*', '*']);
  assert.equal(sourceArea.value, '***b***', '单字符标记在 ** 内应嵌套');
  assert.deepEqual([sourceArea.selectionStart, sourceArea.selectionEnd], [3, 4]);
});

test('commands/format：wrapTextareaSel 直接包裹选区并保留内部文本', () => {
  resetStateObject(State);
  setSource('a link b', 2, 6);
  wrapTextareaSel('[', '](https://example.com)');
  assert.equal(sourceArea.value, 'a [link](https://example.com) b');
  assert.equal(sourceArea.selectionStart, 3);
  assert.equal(sourceArea.selectionEnd, 7);
});

test('commands/format：setBlockTypeSource 替换当前行前缀而不影响其它行', () => {
  resetStateObject(State);
  const src = '# H\n> Q\n- L\n1. O\n- [ ] T\nplain';
  setSource(src, src.indexOf('> Q'), src.indexOf('> Q') + 3);
  setBlockTypeSource('heading', 2);
  assert.equal(sourceArea.value, '# H\n## Q\n- L\n1. O\n- [ ] T\nplain');
  setBlockTypeSource('quote');
  assert.equal(sourceArea.value.split('\n')[1], '> Q');
  setBlockTypeSource('ul');
  assert.equal(sourceArea.value.split('\n')[1], '- Q');
  setBlockTypeSource('ol');
  assert.equal(sourceArea.value.split('\n')[1], '1. Q');
  setBlockTypeSource('task');
  assert.equal(sourceArea.value.split('\n')[1], '- [ ] Q');
  setBlockTypeSource('text');
  assert.equal(sourceArea.value.split('\n')[1], 'Q');
  assert.equal(sourceArea.value.split('\n')[0], '# H', '未选中的行保持不变');
});

test('commands/format：setBlockType 非源码模式且无活动块时不抛异常', () => {
  resetStateObject(State);
  State.sourceMode = false;
  State.activeBlock = null;
  State.view.readOnly = false;
  sourceArea.value = '- item';
  sourceArea.selectionStart = 0;
  sourceArea.selectionEnd = 6;
  const oldSel = globalThis.getSelection;
  globalThis.getSelection = () => null;
  try {
    assert.doesNotThrow(() => setBlockType('quote'));
    assert.equal(sourceArea.value, '- item');
  } finally { globalThis.getSelection = oldSel; }
});