import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, escapeAttr, unescapeHtml, safeHref } from '../../src/shared/html.js';

test('shared/html：escapeHtml 覆盖空值、空串、双引号与默认不转义单引号', () => {
  assert.equal(escapeHtml(''), '');
  assert.equal(escapeHtml(null), 'null');
  assert.equal(escapeHtml(undefined), 'undefined');
  assert.equal(escapeHtml('<a href="x?a=1&b=2">') , '&lt;a href=&quot;x?a=1&amp;b=2&quot;&gt;');
  assert.equal(escapeHtml("it's"), "it's");
  assert.equal(escapeHtml("it's", true), 'it&#39;s');
});

test('shared/html：escapeAttr 同时转义单双引号', () => {
  assert.equal(escapeAttr(`<a title="x" data-y='z'>&`), '&lt;a title=&quot;x&quot; data-y=&#39;z&#39;&gt;&amp;');
  assert.equal(escapeAttr("it's"), 'it&#39;s');
  assert.equal(escapeAttr(''), '');
});

test('shared/html：unescapeHtml 逆序解码且可往返', () => {
  const raw = '<a href="x?a=1&b=2">it\'s & "quoted"</a>';
  assert.equal(unescapeHtml(escapeAttr(raw)), raw);
  assert.equal(unescapeHtml('&amp;lt;'), '&lt;');
  assert.equal(unescapeHtml(''), '');
});

test('shared/html：safeHref 放行安全协议、相对路径与锚点', () => {
  for (const url of ['https://example.com/a?b=1', 'http://example.com', 'mailto:a@b.com', '#frag', '/abs/path', './rel', '../up', 'plain/path', '  ./trimmed  ']) {
    assert.equal(safeHref(url), url.trim());
  }
});

test('shared/html：safeHref 拦截危险协议并处理空值', () => {
  for (const url of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,<script>', 'vbscript:msgbox(1)', 'file:///etc/passwd']) {
    assert.equal(safeHref(url), '#');
  }
  assert.equal(safeHref(''), '');
  assert.equal(safeHref('   '), '');
  assert.equal(safeHref(null), '');
  assert.equal(safeHref(undefined), '');
});