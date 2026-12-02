// core 模块纯逻辑单元测试：HTML 转义往返、安全链接白名单、字数统计、防抖、uid。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const core = await import('../../src/modules/core.js');

test('escapeHtml / unescapeHtml 往返一致', () => {
  const raw = '<a href="x?a=1&b=2">标签 & "引号"</a>';
  const escaped = core.escapeHtml(raw);
  assert.equal(escaped.includes('<'), false);
  assert.equal(escaped.includes('>'), false);
  assert.equal(escaped.includes('"'), false);
  assert.equal(core.unescapeHtml(escaped), raw);
});

test('escapeAttr 额外处理单引号', () => {
  assert.equal(core.escapeAttr("it's"), "it&#39;s");
});

test('safeHref 放行安全协议与相对路径', () => {
  for (const u of ['https://e.com/a', 'http://e.com', 'mailto:a@b.com', '/abs/path', './rel', '../up', '#frag', 'plain'])
    assert.equal(core.safeHref(u), u);
});

test('safeHref 拦截危险协议，降级为 #', () => {
  for (const u of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)'])
    assert.equal(core.safeHref(u), '#');
});

test('safeHref 空白与空值安全（内部 trim）', () => {
  assert.equal(core.safeHref('  '), '');
  assert.equal(core.safeHref(''), '');
});

test('countWords 空字符串', () => {
  assert.deepEqual(core.countWords(''), { cjk: 0, words: 0, chars: 0 });
});

test('countWords 拉丁单词与非空白字符', () => {
  const r = core.countWords('hello world');
  assert.equal(r.words, 2);
  assert.equal(r.chars, 10);
  assert.equal(r.cjk, 0);
});

test('countWords 统计 CJK 字符', () => {
  assert.equal(core.countWords('你好').cjk, 2);
  const mix = core.countWords('hello你好');
  assert.equal(mix.cjk, 2);
  assert.equal(mix.words, 1);
  assert.equal(mix.chars, 7);
});

test('debounce 连续多次调用只在停顿后执行一次', async () => {
  let n = 0;
  const d = core.debounce(() => { n++; }, 20);
  d(); d(); d();
  assert.equal(n, 0);
  await new Promise(r => setTimeout(r, 45));
  assert.equal(n, 1);
  d();
  await new Promise(r => setTimeout(r, 45));
  assert.equal(n, 2);
});

test('uid 唯一且符合前缀格式', () => {
  const a = core.uid(), b = core.uid();
  assert.ok(a.startsWith('b'));
  assert.notEqual(a, b);
});
