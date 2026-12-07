import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CJK_PAIRS, PAIRS, isPairOpen, shouldPair, shouldSkipClosing } from '../../src/modules/cjk-pairing.js';

test('中文括号、书名号和引号都有闭合配对', () => {
  assert.equal(CJK_PAIRS['（'], '）');
  assert.equal(CJK_PAIRS['【'], '】');
  assert.equal(CJK_PAIRS['《'], '》');
  assert.equal(CJK_PAIRS['「'], '」');
  assert.equal(CJK_PAIRS['『'], '』');
  assert.equal(CJK_PAIRS['“'], '”');
  assert.equal(CJK_PAIRS['‘'], '’');
  assert.equal(PAIRS['('], ')');
});

test('中文配对字符识别与 ASCII 引号上下文', () => {
  assert.equal(isPairOpen('（'), true);
  assert.equal(isPairOpen('）'), false);
  assert.equal(shouldPair('（'), true);
  assert.equal(shouldPair('“'), true);
  assert.equal(shouldPair('(', { rightChar: '中' }), true);
  assert.equal(shouldPair('"', { rightChar: '中' }), false);
  assert.equal(shouldPair('"', { rightChar: ' ' }), true);
  assert.equal(shouldPair('"', { rightChar: '）' }), true);
  assert.equal(shouldPair('"', { selectionLength: 2 }), true);
  assert.equal(shouldPair('x'), false);
});

test('已有闭合符号时跳过而不是重复插入', () => {
  assert.equal(shouldSkipClosing('）', '）'), true);
  assert.equal(shouldSkipClosing('”', '”'), true);
  assert.equal(shouldSkipClosing('】', '）'), false);
  assert.equal(shouldSkipClosing('（', '（'), false);
  assert.equal(shouldSkipClosing('x', 'x'), false);
});
