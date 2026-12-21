import './browser-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { State, sourceArea } from '../../src/modules/core.js';
import { History } from '../../src/modules/history.js';
import {
  currentMarkdown, getBlockAtNode, commitSourceOrRender, commitMarkdown,
} from '../../src/modules/features/markdown-gateway.js';

test('markdown-gateway：currentMarkdown 区分 raw 与 canonical 两种读取语义', () => {
  const prevMode = State.sourceMode;
  const prevSettings = State.settings;
  const prevEol = State.eol;
  const prevValue = sourceArea.value;
  try {
    State.sourceMode = true;
    sourceArea.value = 'alpha\nbeta';
    State.settings = { markdown: { autoDraft: false, eol: 'lf' } };
    State.eol = 'lf';
    assert.equal(currentMarkdown(), 'alpha\nbeta');
    assert.equal(currentMarkdown({ canonical: true }), 'alpha\nbeta');
    State.eol = 'crlf';
    assert.equal(currentMarkdown(), 'alpha\nbeta');
    assert.equal(currentMarkdown({ canonical: true }), 'alpha\r\nbeta');
  } finally {
    State.sourceMode = prevMode;
    State.settings = prevSettings;
    State.eol = prevEol;
    sourceArea.value = prevValue;
  }
});

test('markdown-gateway：getBlockAtNode 委托 DOM 块定位', () => {
  const block = { className: 'md-block' };
  const parent = { closest: (s) => s === '.md-block' ? block : null };
  assert.equal(getBlockAtNode({ nodeType: 3, parentElement: parent }), block);
  assert.equal(getBlockAtNode(parent), block);
  assert.equal(getBlockAtNode(null), null);
});

test('markdown-gateway：commitSourceOrRender 源码模式写入并收敛光标', () => {
  const prevMode = State.sourceMode;
  const prevValue = sourceArea.value;
  const prevStart = sourceArea.selectionStart;
  const prevEnd = sourceArea.selectionEnd;
  const prevSet = sourceArea.setSelectionRange;
  try {
    State.sourceMode = true;
    sourceArea.value = 'abc';
    sourceArea.selectionStart = 2;
    sourceArea.selectionEnd = 2;
    sourceArea.setSelectionRange = function (s, e) { this.selectionStart = s; this.selectionEnd = e; };
    commitSourceOrRender('longer text');
    assert.equal(sourceArea.value, 'longer text');
    assert.equal(sourceArea.selectionStart, 2);
    assert.equal(sourceArea.selectionEnd, 2);
    sourceArea.selectionStart = 99;
    commitSourceOrRender('xy');
    assert.equal(sourceArea.value, 'xy');
    assert.equal(sourceArea.selectionStart, 2);
    assert.equal(sourceArea.selectionEnd, 2);
  } finally {
    State.sourceMode = prevMode;
    sourceArea.value = prevValue;
    sourceArea.selectionStart = prevStart;
    sourceArea.selectionEnd = prevEnd;
    sourceArea.setSelectionRange = prevSet;
  }
});

test('markdown-gateway：commitMarkdown 拒绝空值与完全相同文本', () => {
  const prevMode = State.sourceMode;
  const prevSettings = State.settings;
  const prevValue = sourceArea.value;
  const prevTimers = globalThis.setTimeout;
  const timers = [];
  globalThis.setTimeout = (fn, ms) => { timers.push(ms); return timers.length; };
  try {
    State.sourceMode = true;
    State.settings = { markdown: { autoDraft: false } };
    sourceArea.value = 'same';
    assert.equal(commitMarkdown('', '测试'), false);
    assert.equal(commitMarkdown(null, '测试'), false);
    assert.equal(commitMarkdown('same', '测试'), false);
    assert.equal(timers.filter(ms => ms !== 1800).length, 0);
  } finally {
    globalThis.setTimeout = prevTimers;
    State.sourceMode = prevMode;
    State.settings = prevSettings;
    sourceArea.value = prevValue;
  }
});

test('markdown-gateway：commitMarkdown 写入并完成脏标记与提示副作用', () => {
  const prevMode = State.sourceMode;
  const prevSettings = State.settings;
  const prevValue = sourceArea.value;
  const prevStart = sourceArea.selectionStart;
  const prevSet = sourceArea.setSelectionRange;
  const prevLocked = History.locked;
  const prevDirty = State.dirty;
  const prevRev = State.rev;
  const prevTimers = globalThis.setTimeout;
  const timers = [];
  globalThis.setTimeout = (fn, ms) => { timers.push(ms); return timers.length; };
  try {
    State.sourceMode = true;
    State.settings = { markdown: { autoDraft: false } };
    History.locked = true;
    sourceArea.value = 'old';
    sourceArea.selectionStart = 1;
    sourceArea.selectionEnd = 1;
    sourceArea.setSelectionRange = function (s, e) { this.selectionStart = s; this.selectionEnd = e; };
    State.dirty = false;
    const revBefore = State.rev;
    assert.equal(commitMarkdown('new content', '修改'), true);
    assert.equal(sourceArea.value, 'new content');
    assert.equal(sourceArea.selectionStart, 1);
    assert.equal(State.dirty, true);
    assert.ok(State.rev > revBefore);
    assert.ok(timers.includes(1800));
  } finally {
    globalThis.setTimeout = prevTimers;
    History.locked = prevLocked;
    State.sourceMode = prevMode;
    State.settings = prevSettings;
    sourceArea.value = prevValue;
    sourceArea.selectionStart = prevStart;
    sourceArea.setSelectionRange = prevSet;
    State.dirty = prevDirty;
    State.rev = prevRev;
  }
});