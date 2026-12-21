import { test } from 'node:test';
import assert from 'node:assert/strict';
import { $, $$, blockAtNode } from '../../src/modules/ui/dom.js';
import { flash } from '../../src/modules/ui/flash.js';
import { ensureModal, openModal, closeModal, focusFirst } from '../../src/modules/ui/modal.js';

test('ui/dom：$、$$ 支持自定义根并保持数组返回', () => {
  const root = { querySelector: (s) => s === '.a' ? 'A' : null, querySelectorAll: (s) => s === '.a' ? ['A', 'B'] : [] };
  assert.equal($('.a', root), 'A');
  assert.deepEqual($$('.a', root), ['A', 'B']);
  assert.equal($('.missing', root), null);
});

test('ui/dom：blockAtNode 兼容文本节点、元素节点与空值', () => {
  const block = { className: 'md-block' };
  const parent = { closest: (s) => s === '.md-block' ? block : null };
  assert.equal(blockAtNode({ nodeType: 3, parentElement: parent }), block);
  assert.equal(blockAtNode(parent), block);
  assert.equal(blockAtNode(null), null);
  assert.equal(blockAtNode({ nodeType: 1 }), null);
});

test('ui/flash：切换 p0-flash 并延迟 1200ms 移除', () => {
  const removed = [];
  const added = [];
  const el = {
    offsetWidth: 0,
    classList: { remove: (c) => removed.push(c), add: (c) => added.push(c) },
  };
  const timers = [];
  const oldSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  try {
    flash(el);
    assert.deepEqual(removed, ['p0-flash']);
    assert.deepEqual(added, ['p0-flash']);
    assert.equal(timers.length, 1);
    assert.equal(timers[0].ms, 1200);
    timers[0].fn();
    assert.deepEqual(removed, ['p0-flash', 'p0-flash']);
  } finally {
    globalThis.setTimeout = oldSetTimeout;
  }
  assert.doesNotThrow(() => flash(null));
});

test('ui/modal：创建复用、打开关闭与按钮焦点', () => {
  class FakeEl {
    constructor(id = '') {
      this.id = id;
      this.className = '';
      this.innerHTML = '';
      this.children = [];
      this.listeners = [];
      this.classes = new Set();
      this.classList = {
        add: (c) => this.classes.add(c),
        remove: (c) => this.classes.delete(c),
        contains: (c) => this.classes.has(c),
      };
      this.focused = false;
    }
    addEventListener(type, fn) { this.listeners.push({ type, fn }); }
    appendChild(el) { this.children.push(el); return el; }
    querySelector(sel) {
      if (this.children.length && sel.includes('button')) return this.children[0];
      return null;
    }
    focus() { this.focused = true; }
  }
  const body = new FakeEl('body');
  const created = [];
  const oldDocument = globalThis.document;
  globalThis.document = {
    body,
    createElement: () => { const el = new FakeEl(); el.children = [new FakeEl('button')]; created.push(el); return el; },
    getElementById: (id) => body.children.find(el => el.id === id) || null,
  };
  try {
    assert.throws(() => ensureModal({}), /modal id required/);
    let mounted = 0;
    const opts = {
      id: 'test-modal',
      html: '<div class="x"></div>',
      onMount: (m) => { mounted++; m.addEventListener('click', () => {}); },
    };
    const first = ensureModal(opts);
    const second = ensureModal(opts);
    assert.equal(first, second);
    assert.equal(created.length, 1);
    assert.equal(mounted, 1);
    assert.equal(first.className, 'modal-mask');
    assert.equal(first.innerHTML, '<div class="x"></div>');
    assert.equal(first.listeners.length, 1);
    assert.equal(openModal('test-modal'), first);
    assert.equal(first.classes.has('show'), true);
    assert.equal(openModal('missing'), null);
    const btn = openModal('test-modal', { focusSelector: 'button' });
    assert.equal(btn, first);
    assert.equal(first.children[0].focused, true);
    assert.equal(closeModal('test-modal'), first);
    assert.equal(first.classes.has('show'), false);
    assert.equal(closeModal('missing'), null);
    assert.equal(focusFirst(null), null);
    assert.equal(focusFirst(first, 'button'), first.children[0]);
  } finally {
    globalThis.document = oldDocument;
  }
});