import './browser-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { State } from '../../src/modules/core/state.js';
import { DEFAULT_SETTINGS } from '../../src/modules/core/constants.js';
import { loadSettings, applyAppearance, lsSet, lsGet, lsRemove, saveSettings } from '../../src/modules/core/settings.js';
import { resetStateObject } from './helpers/editor-fixture.js';
import { createDocumentStub } from './helpers/dom-stub.js';

test('core/settings：空存储加载默认设置，部分保存项与默认值合并', () => {
  localStorage.clear();
  resetStateObject(State);
  loadSettings();
  assert.deepEqual(State.settings, DEFAULT_SETTINGS);
  assert.equal(State.settings.image.mode, 'copy');

  localStorage.setItem('me-settings', JSON.stringify({ appearance: { fontSize: 18 }, image: { path: 'absolute' } }));
  loadSettings();
  assert.equal(State.settings.appearance.fontSize, 18);
  assert.equal(State.settings.appearance.lineHeight, DEFAULT_SETTINGS.appearance.lineHeight);
  assert.equal(State.settings.image.path, 'absolute');
  assert.equal(State.settings.image.mode, 'copy');
  assert.equal(State.settings.markdown.autoDraft, true);
});

test('core/settings：损坏 JSON 回退到默认设置深拷贝', () => {
  localStorage.setItem('me-settings', '{bad json');
  State.settings = {};
  loadSettings();
  assert.deepEqual(State.settings, DEFAULT_SETTINGS);
  assert.notEqual(State.settings.image, DEFAULT_SETTINGS.image, '默认设置应为独立拷贝');
});

test('core/settings：saveSettings / lsSet / lsGet / lsRemove 往返与覆盖', () => {
  localStorage.clear();
  resetStateObject(State);
  State.settings.appearance.fontSize = 22;
  saveSettings();
  loadSettings();
  assert.equal(State.settings.appearance.fontSize, 22);
  lsSet('me-k', 'v');
  assert.equal(lsGet('me-k'), 'v');
  lsRemove('me-k');
  assert.equal(lsGet('me-k'), null);
});

test('core/settings：localStorage 抛错时安全降级', () => {
  const oldSet = localStorage.setItem, oldGet = localStorage.getItem, oldRemove = localStorage.removeItem;
  localStorage.setItem = () => { throw new Error('quota'); };
  localStorage.getItem = () => { throw new Error('denied'); };
  localStorage.removeItem = () => { throw new Error('denied'); };
  try {
    assert.doesNotThrow(() => lsSet('k', 'v'));
    assert.equal(lsGet('k'), null);
    assert.doesNotThrow(() => lsRemove('k'));
  } finally {
    localStorage.setItem = oldSet; localStorage.getItem = oldGet; localStorage.removeItem = oldRemove;
  }
});

test('core/settings：applyAppearance 将字号乘以缩放并设置字体变量', () => {
  const oldDocumentElement = document.documentElement;
  document.documentElement = createDocumentStub().documentElement;
  try {
    resetStateObject(State);
    State.zoom = 1.25;
    State.settings.appearance = { fontSize: 18, lineHeight: 1.8, fontFamily: 'Noto Serif SC, serif' };
    applyAppearance();
    assert.equal(document.documentElement.style.getPropertyValue('--editor-fs'), '22.5px');
    assert.equal(document.documentElement.style.getPropertyValue('--editor-lh'), '1.8');
    assert.equal(document.documentElement.style.getPropertyValue('--editor-font'), 'Noto Serif SC, serif');

    State.zoom = 0.5;
    State.settings.appearance = {};
    applyAppearance();
    assert.equal(document.documentElement.style.getPropertyValue('--editor-fs'), '8.0px');
    assert.equal(document.documentElement.style.getPropertyValue('--editor-lh'), '1.7');
    assert.equal(document.documentElement.style.getPropertyValue('--editor-font'), '', '未设字体时应移除变量');
  } finally {
    document.documentElement = oldDocumentElement;
  }
});