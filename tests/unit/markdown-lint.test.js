import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintMarkdown, lintSummary } from '../../src/modules/markdown-lint.js';

const codes = list => list.map(i => i.code);

test('干净文档没有检查问题', () => {
  const md = '# 标题\n\n正文 [链接](https://example.com)。\n\n## 小节\n\n- 一\n- 二\n\n| A | B |\n| --- | --- |\n| 1 | 2 |';
  assert.deepEqual(lintMarkdown(md), []);
  assert.deepEqual(lintSummary([]), { total: 0, error: 0, warning: 0, info: 0 });
});

test('未闭合代码围栏', () => {
  const issues = lintMarkdown('# 标题\n\n```js\nconst a = 1;');
  assert.ok(codes(issues).includes('fence-unclosed'));
  assert.equal(issues[0].severity, 'error');
});

test('标题层级跳跃与重复标题', () => {
  const issues = lintMarkdown('# A\n\n### C\n\n### C\n');
  const c = codes(issues);
  assert.ok(c.includes('heading-jump'));
  assert.ok(c.includes('heading-duplicate'));
});

test('空标题、空链接、空图片 alt 与链接空格', () => {
  const issues = lintMarkdown('#\n\n[文本]()\n\n![](a.png)\n\n[文本] (https://a.com)\n');
  const c = codes(issues);
  assert.ok(c.includes('heading-empty'));
  assert.ok(c.includes('link-empty'));
  assert.ok(c.includes('image-alt-empty'));
  assert.ok(c.includes('link-space'));
});

test('表格分隔行和列数不一致', () => {
  const issues = lintMarkdown('| A | B |\n| --- |\n| 1 | 2 | 3 |\n');
  const c = codes(issues);
  assert.ok(c.includes('table-divider'));
  assert.ok(c.includes('table-row'));
});

test('Front Matter 未闭合', () => {
  const issues = lintMarkdown('---\ntitle: demo\n# 标题\n');
  assert.ok(codes(issues).includes('frontmatter-unclosed'));
});

test('行尾单个空格提示，两个空格作为硬换行不提示', () => {
  assert.ok(codes(lintMarkdown('行尾单空格 \n下一行')).includes('trailing-space'));
  assert.ok(!codes(lintMarkdown('硬换行  \n下一行')).includes('trailing-space'));
});

test('围栏内标题与表格不参与检查', () => {
  const md = '```md\n#\n| A | B |\n| --- |\n```\n';
  const c = codes(lintMarkdown(md));
  assert.ok(!c.includes('heading-empty'));
  assert.ok(!c.includes('table-divider'));
});

test('问题按行号与严重级别排序', () => {
  const issues = lintMarkdown('# A\n\n### C\n\n[x]()\n');
  for (let i = 1; i < issues.length; i++) assert.ok(issues[i - 1].line <= issues[i].line);
  assert.equal(lintSummary(issues).total, issues.length);
});

test('Front Matter 使用 ... 闭合后正文正常检查', () => {
  const issues = lintMarkdown('---\ntitle: demo\n...\n# A\n\n### C\n');
  const c = codes(issues);
  assert.ok(c.includes('heading-jump'));
  assert.ok(!c.includes('frontmatter-unclosed'));
});

test('裸链接与正文制表符提示', () => {
  const c = codes(lintMarkdown('访问 //example.com\n\n正文\tTab\n'));
  assert.ok(c.includes('link-bare'));
  assert.ok(c.includes('tab-indent'));
});

test('链接内包含裸链接不重复提示', () => {
  assert.ok(!codes(lintMarkdown('[x](https://example.com)\n')).includes('link-bare'));
});

test('波浪线围栏、未闭合与围栏内链接不检查', () => {
  assert.ok(!codes(lintMarkdown('~~~\n#\n~~~\n')).includes('heading-empty'));
  assert.ok(codes(lintMarkdown('~~~\ntext\n')).includes('fence-unclosed'));
  assert.ok(!codes(lintMarkdown('```\n[x]()\n```\n')).includes('link-empty'));
});

test('表格无首尾竖线、转义竖线与空行结束', () => {
  const md = 'A | B\n--- | ---\n1 | 2\n\nC | D\n--- | ---\n1 | 2 | 3\n';
  const c = codes(lintMarkdown(md));
  assert.ok(c.includes('table-row'));
});

test('表格表头带链接与转义竖线', () => {
  const md = '| [A](https://a.com) | B \\| C |\n| --- | --- |\n| 1 | 2 |';
  assert.deepEqual(lintMarkdown(md), []);
});

test('闭合标题井号、重复标题大小写与 HTML 标题', () => {
  const c = codes(lintMarkdown('# Hello #\n\n## World\n\n# hello\n\n## <b>World</b>\n'));
  assert.ok(c.includes('heading-duplicate'));
  assert.ok(!c.includes('heading-empty'));
});

test('空输入、null 与 lintSummary 非数组', () => {
  assert.deepEqual(lintMarkdown(null), []);
  assert.deepEqual(lintMarkdown(''), []);
  assert.deepEqual(lintSummary(null), { total: 0, error: 0, warning: 0, info: 0 });
});


test('同一行多个问题按严重级别与列号稳定排序', () => {
  const issues = lintMarkdown('# A\n\n###\n');
  const sameLine = issues.filter(i => i.line === 3);
  assert.ok(sameLine.length >= 2);
  assert.ok(sameLine[0].code === 'heading-empty');
  assert.ok(sameLine[1].code === 'heading-jump');
});
