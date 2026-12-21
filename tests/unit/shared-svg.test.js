import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WIDE_CHAR, BASIC_WIDE_CHAR, escapeXml, charWidth, textWidth, truncateText,
} from '../../src/shared/svg.js';

test('shared/svg：escapeXml 覆盖空值、空串与五种 XML 字符', () => {
  assert.equal(escapeXml(null), '');
  assert.equal(escapeXml(undefined), '');
  assert.equal(escapeXml(''), '');
  assert.equal(escapeXml('&<>"\''), '&amp;&lt;&gt;&quot;&#39;');
});

test('shared/svg：charWidth 与 textWidth 的基础宽度和字号缩放', () => {
  assert.equal(charWidth('a'), 7.2);
  assert.equal(charWidth('中'), 13);
  assert.equal(charWidth('a', 24), 14.4);
  assert.equal(charWidth('中', 6), 6.5);
  assert.equal(textWidth('abcd'), 28.8);
  assert.equal(textWidth('中文'), 26);
  assert.equal(textWidth(''), 0);
  assert.equal(textWidth(null), 0);
  assert.equal(textWidth('ＡＢ'), 26);
  assert.equal(textWidth('ＡＢ', 12, BASIC_WIDE_CHAR), 14.4);
  assert.equal(WIDE_CHAR.test('Ａ'), true);
  assert.equal(BASIC_WIDE_CHAR.test('Ａ'), false);
});

test('shared/svg：truncateText 默认保留省略号宽度，结果不超过 maxWidth', () => {
  assert.equal(truncateText('', 10), '');
  assert.equal(truncateText(null, 10), '');
  assert.equal(truncateText('短文本', 100), '短文本');
  const cut = truncateText('这是一个很长的中文标题', 50);
  assert.equal(cut, '这是一…');
  assert.ok(textWidth(cut) <= 50);
});

test('shared/svg：truncateText 经典模式不预留省略号宽度，且不改变可容纳文本', () => {
  const opts = { widePattern: BASIC_WIDE_CHAR, reserveEllipsis: false };
  assert.equal(truncateText('short', 100, 12, opts), 'short');
  assert.equal(truncateText('', 100, 12, opts), '');
  const cut = truncateText('这是一个很长的中文标题', 50, 12, opts);
  assert.equal(cut, '这是一…');
  const narrow = truncateText('这是一个很长的中文标题', 45, 12, opts);
  assert.equal(narrow, '这是一…');
  assert.equal(truncateText('这是一个很长的中文标题', 45), '这是…');
  assert.ok(textWidth(narrow, 12, BASIC_WIDE_CHAR) > 45);
  assert.equal(truncateText('abc', 1, 12, opts), 'a…');
});