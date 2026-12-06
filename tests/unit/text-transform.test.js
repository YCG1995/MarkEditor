import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toUpperText, toLowerText, toTitleText, toFullWidthText, toHalfWidthText,
  sortLines, uniqueLines, trimLineEnds, transformText,
} from '../../src/modules/text-transform.js';

test('大小写转换保护链接目标、行内代码和 URL', () => {
  const src = 'hello [docs](https://Example.com/Path) and `Code` https://Example.com';
  assert.equal(toUpperText(src), 'HELLO [DOCS](https://Example.com/Path) AND `Code` https://Example.com');
  assert.equal(toLowerText('HELLO [DOCS](https://Example.com/Path) AND `Code`'), 'hello [docs](https://Example.com/Path) and `Code`');
});

test('大小写转换保护标题、列表和引用前缀', () => {
  assert.equal(toUpperText('# hello\n- item\n> quote'), '# HELLO\n- ITEM\n> QUOTE');
});

test('全角转换保留 Markdown 语法与链接目标', () => {
  const out = toFullWidthText('hello, world! [链接](https://a.com/x) **粗体**');
  assert.ok(out.includes('ｈｅｌｌｏ，'));
  assert.ok(out.includes('［链接］') === false);
  assert.ok(out.includes('[链接]'));
  assert.ok(out.includes('https://a.com/x'));
  assert.ok(out.includes('**粗体**'));
  assert.ok(!out.includes('＊＊'));
});

test('半角转换处理全角字母和中文标点', () => {
  assert.equal(toHalfWidthText('Ｈｅｌｌｏ，世界。'), 'Hello,世界.');
  assert.equal(toHalfWidthText('中文（括号）'), '中文(括号)');
});

test('单词首字母大写不影响 CJK 与已有大写', () => {
  assert.equal(toTitleText('hello world foo-bar'), 'Hello World Foo-Bar');
  assert.equal(toTitleText('中文 hello'), '中文 Hello');
});

test('按行排序保留行数与末尾换行', () => {
  assert.equal(sortLines('b\na\nc\n'), 'a\nb\nc\n');
  assert.equal(sortLines('10\n2\n1'), '1\n2\n10');
});

test('按行去重保留首次出现和空行', () => {
  assert.equal(uniqueLines('a\nb\na\n\nb\n'), 'a\nb\n\n');
});

test('去除行尾空格只处理行尾', () => {
  assert.equal(trimLineEnds('a  \nb\t\n c '), 'a\nb\n c');
});

test('围栏代码内部完全不动', () => {
  const src = '```js\nconst a = "Hello, World!";\n```\nHello, World!';
  const out = toFullWidthText(src);
  assert.ok(out.includes('const a = "Hello, World!";'));
  assert.ok(out.includes('Ｈｅｌｌｏ，　Ｗｏｒｌｄ！'));
});

test('未知转换与空值安全', () => {
  assert.equal(transformText('abc', 'nope'), 'abc');
  assert.equal(transformText(null, 'upper'), '');
});

test('围栏、分隔线、表格分隔行与空行保持原样', () => {
  const src = '```\ncode\n```\n\n---\n\n| A | B |\n| --- | --- |\n| 1 | 2 |';
  const out = toFullWidthText(src);
  assert.ok(out.includes('```'));
  assert.ok(out.includes('\n---\n'));
  assert.ok(out.includes('| --- | --- |'));
});

test('未闭合行内代码、HTML 与实体按保护处理', () => {
  assert.equal(toUpperText('a `b'), 'A `B');
  assert.ok(toFullWidthText('<3 与 <span>x</span>').includes('＜３'));
  assert.ok(toFullWidthText('&amp; &lt;').includes('&amp;'));
  assert.ok(toLowerText('&AMP;').includes('&AMP;'));
});

test('链接目标支持嵌套括号与转义', () => {
  const src = '[x](https://a.com/a(b)c) [y](a\\)b)';
  const out = toUpperText(src);
  assert.ok(out.includes('https://a.com/a(b)c'));
  assert.ok(out.includes('a\\)b'));
});

test('图片语法、裸 URL 与转义字符保护', () => {
  assert.equal(toUpperText('![alt](a.png) www.a.com'), '![ALT](a.png) www.a.com');
  assert.equal(toUpperText('\\*not bold\\*'), '\\*NOT BOLD\\*');
});

test('有序列表、任务列表和引用前缀不转换', () => {
  assert.equal(toUpperText('1. hello\n- [ ] task\n> quote'), '1. HELLO\n- [ ] TASK\n> QUOTE');
});

test('全角与半角标点映射完整', () => {
  const full = toFullWidthText('a,b.c:d;e?f!g(h)i[j]k{l}');
  assert.ok(full.includes('ａ，ｂ。ｃ：ｄ；ｅ？ｆ！ｇ（ｈ）ｉ[ｊ]ｋ｛ｌ｝'));
  assert.equal(toHalfWidthText('，。：；？！（）【】“”‘’、》'), ',.:;?!()[]""\'\',>');
});

test('排序、去重与行尾空格的空值边界', () => {
  assert.equal(sortLines(''), '');
  assert.equal(uniqueLines(''), '');
  assert.equal(trimLineEnds(null), '');
  assert.equal(transformText('ABC', 'lower'), 'abc');
  assert.equal(transformText(undefined, 'trimLineEnds'), '');
});


