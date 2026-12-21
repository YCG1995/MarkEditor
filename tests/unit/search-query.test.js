import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearchTerms, matchAllTerms, findFirstTermIndex, highlightSearchTerms, previewSearchText } from '../../src/modules/search-query.js';

test('parseSearchTerms 支持空格分词、引号短语和去重', () => {
  assert.deepEqual(parseSearchTerms('  foo   bar  '), ['foo', 'bar']);
  assert.deepEqual(parseSearchTerms('"foo bar" baz'), ['foo bar', 'baz']);
  assert.deepEqual(parseSearchTerms("'a b' a"), ['a b', 'a']);
  assert.deepEqual(parseSearchTerms('Foo foo'), ['Foo']);
  assert.deepEqual(parseSearchTerms(''), []);
});

test('matchAllTerms 使用 AND 语义并支持大小写', () => {
  assert.equal(matchAllTerms('Foo bar baz', ['foo', 'baz']), true);
  assert.equal(matchAllTerms('Foo bar', ['foo', 'missing']), false);
  assert.equal(matchAllTerms('Foo bar', ['foo'], true), false);
  assert.equal(matchAllTerms('Foo bar', ['Foo'], true), true);
  assert.equal(matchAllTerms('anything', []), true);
});

test('findFirstTermIndex 返回最早命中', () => {
  assert.equal(findFirstTermIndex('alpha beta gamma', ['gamma', 'beta']), 6);
  assert.equal(findFirstTermIndex('alpha', ['missing']), -1);
});

test('highlightSearchTerms 合并重叠命中并转义 HTML', () => {
  const html = highlightSearchTerms('<foo> foo', ['foo', '<foo>']);
  assert.equal(html, '<mark>&lt;foo&gt;</mark> <mark>foo</mark>');
  assert.equal(highlightSearchTerms("it's", []), 'it&#39;s');
});

test('previewSearchText 生成带省略号和高亮的片段', () => {
  const out = previewSearchText('x'.repeat(80) + 'needle' + 'y'.repeat(120), ['needle'], false, 10, 20);
  assert.ok(out.text.startsWith('…'));
  assert.ok(out.text.endsWith('…'));
  assert.ok(out.html.includes('<mark>needle</mark>'));
  assert.equal(previewSearchText('short text', ['none']).index, -1);
});

test('parseSearchTerms 边界：空值、空引号、转义和未闭合引号', () => {
  assert.deepEqual(parseSearchTerms(null), []);
  assert.deepEqual(parseSearchTerms('   '), []);
  assert.deepEqual(parseSearchTerms('"   " foo'), ['foo']);
  assert.deepEqual(parseSearchTerms('"a\\"b" c'), ['a"b', 'c']);
  assert.deepEqual(parseSearchTerms('"unclosed'), ['unclosed']);
  assert.deepEqual(parseSearchTerms('A a'), ['A']);
});

test('匹配函数边界：空词表、空文本与大小写', () => {
  assert.equal(matchAllTerms(null, ['']), true);
  assert.equal(matchAllTerms('x', null), true);
  assert.equal(matchAllTerms('X', ['x'], true), false);
  assert.equal(findFirstTermIndex(null, ['x']), -1);
  assert.equal(findFirstTermIndex('abc', null), -1);
  assert.equal(findFirstTermIndex(null, ['']), 0);
  assert.equal(findFirstTermIndex('aXa', ['a'], true), 0);
});

test('highlightSearchTerms 处理空值、空词与重叠/多次命中', () => {
  assert.equal(highlightSearchTerms(null, ['']), '');
  assert.equal(highlightSearchTerms('abc', null), 'abc');
  assert.equal(highlightSearchTerms('<b>', []), '&lt;b&gt;');
  assert.equal(highlightSearchTerms('abc', ['abc', 'ab']), '<mark>abc</mark>');
  assert.equal(highlightSearchTerms('foo foo', ['foo']), '<mark>foo</mark> <mark>foo</mark>');
  assert.equal(highlightSearchTerms('aAa', ['a'], true), '<mark>a</mark>A<mark>a</mark>');
});

test('previewSearchText 覆盖无命中、无省略号和单侧省略号', () => {
  assert.deepEqual(previewSearchText(null, ['x']), { text: '', html: '', index: -1 });
  const exact = previewSearchText('needle', ['needle'], false, 0, 90);
  assert.equal(exact.text, 'needle');
  assert.equal(exact.html, '<mark>needle</mark>');
  const head = previewSearchText('a'.repeat(80) + 'needle', ['needle'], false, 10, 20);
  assert.ok(head.text.startsWith('…'));
  assert.ok(!head.text.endsWith('…'));
  const tail = previewSearchText('needle' + 'b'.repeat(80), ['needle'], false, 0, 10);
  assert.ok(!tail.text.startsWith('…'));
  assert.ok(tail.text.endsWith('…'));
});
