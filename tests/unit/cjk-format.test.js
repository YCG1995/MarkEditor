import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const { formatCjkSpacing, padCjkText } = await import('../../src/modules/cjk-format.js');

test('中英文与数字边界补空格', () => {
  assert.equal(padCjkText('中文English'), '中文 English');
  assert.equal(padCjkText('English中文'), 'English 中文');
  assert.equal(padCjkText('中文2026年'), '中文 2026 年');
  assert.equal(padCjkText('v2.0版本'), 'v2.0 版本');
});

test('强调标记不阻断边界空格', () => {
  assert.equal(formatCjkSpacing('**中文**English'), '**中文** English');
  assert.equal(formatCjkSpacing('中文**English**'), '中文 **English**');
  assert.equal(formatCjkSpacing('**English**中文'), '**English** 中文');
  assert.equal(formatCjkSpacing('中文**English**中文'), '中文 **English** 中文');
});

test('代码、Front Matter、链接目标不修改', () => {
  const src = '---\ntitle: 中文English\n---\n中文English\n\n```js\nconst 中文=1\n```\n\n[中文English](https://a.com/中文English)';
  const out = formatCjkSpacing(src);
  assert.ok(out.includes('title: 中文English'));
  assert.ok(out.includes('const 中文=1'));
  assert.ok(out.includes('https://a.com/中文English'));
  assert.ok(out.includes('中文 English'));
});

test('中文标点前后不保留多余空格', () => {
  assert.equal(formatCjkSpacing('中文 ，English'), '中文，English');
  assert.equal(formatCjkSpacing('中文（ English）'), '中文（English）');
});

test('空文档与无变化文档保持原样', () => {
  assert.equal(formatCjkSpacing(''), '');
  assert.equal(formatCjkSpacing('已经 有空格 的 English 文档'), '已经 有空格 的 English 文档');
});


test('HTML、数学、URL 与实体不参与排版，但周边中文正常补空格', () => {
  assert.equal(formatCjkSpacing('中文<strong>English</strong>'), '中文<strong>English</strong>');
  assert.equal(formatCjkSpacing('中文<!-- English -->English'), '中文<!-- English -->English');
  assert.equal(formatCjkSpacing('中文<strongEnglish'), '中文<strongEnglish');
  assert.equal(formatCjkSpacing('中文$E=mc^2$English'), '中文$E=mc^2$English');
  assert.equal(formatCjkSpacing('中文$E=\\$x$English'), '中文$E=\\$x$English');
  assert.equal(formatCjkSpacing('中文$未闭合English'), '中文$未闭合 English');
  assert.equal(formatCjkSpacing('中文https://a.com/English'), '中文https://a.com/English');
  assert.equal(formatCjkSpacing('中文www.a.com/English'), '中文www.a.com/English');
  assert.equal(formatCjkSpacing('中文&amp;English'), '中文&amp;English');
  assert.equal(formatCjkSpacing('中文&bad English'), '中文&bad English');
});

test('链接目标平衡括号与转义不破坏', () => {
  assert.equal(formatCjkSpacing('[中文English](https://a.com/a_(b))'), '[中文 English](https://a.com/a_(b))');
  assert.equal(formatCjkSpacing('[中文English](https://a.com/a\\)b)'), '[中文 English](https://a.com/a\\)b)');
  assert.equal(formatCjkSpacing('[中文English](未闭合'), '[中文 English](未闭合');
});

test('未闭合行内代码按普通文本处理', () => {
  assert.equal(formatCjkSpacing('中文`codeEnglish'), '中文`codeEnglish');
  assert.equal(formatCjkSpacing('中文``codeEnglish'), '中文``codeEnglish');
});

test('CRLF、波浪线 fence、数学块与缩进代码保持原样', () => {
  assert.equal(formatCjkSpacing('中文English\r\n下一行2026'), '中文 English\n下一行 2026');
  assert.equal(formatCjkSpacing('~~~\n中文English\n~~~'), '~~~\n中文English\n~~~');
  assert.equal(formatCjkSpacing('$$\n中文English\n$$'), '$$\n中文English\n$$');
  assert.equal(formatCjkSpacing('    中文English'), '    中文English');
  assert.equal(formatCjkSpacing('中文English\n| --- | --- |\n下一行2026'), '中文 English\n| --- | --- |\n下一行 2026');
  assert.equal(formatCjkSpacing('中文English\n---\n下一行2026'), '中文 English\n---\n下一行 2026');
});

test('空值与无换行文档安全', () => {
  assert.equal(formatCjkSpacing(null), '');
  assert.equal(formatCjkSpacing(undefined), '');
  assert.equal(formatCjkSpacing('中文English'), '中文 English');
});

test('粗体快捷键不拆空格', () => {
  assert.equal(formatCjkSpacing('** Ctrl+K**'), '**Ctrl+K**');
  assert.equal(formatCjkSpacing('**Ctrl+K **'), '**Ctrl+K**');
  assert.equal(formatCjkSpacing('使用**Ctrl+K**打开'), '使用**Ctrl+K**打开');
  assert.equal(formatCjkSpacing('中文**Ctrl+Shift+P**中文'), '中文**Ctrl+Shift+P**中文');
  // 普通中英混排仍保留边界空格
  assert.equal(formatCjkSpacing('中文**English**中文'), '中文 **English** 中文');
});
