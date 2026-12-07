import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTextStyle, parseTextStyle, formatTextStyle, sanitizeTextStyle, stylizeInlineMarkdown, normalizeStyleValue, TEXT_STYLE_OPS } from '../../src/modules/text-stylize.js';
import { convertLineEndings, lineEndingName, renumberFootnotes, lineRangeAt, unwrapBlockMarkdown, addFenceLanguage, replaceFenceLanguage, headingPathAt } from '../../src/modules/easy-modify.js';
import { registerMenuPlugin, unregisterMenuPlugin, listMenuPlugins, listContextMenuItems, getContextMenuItem, resetContextMenuItemsForTest } from '../../src/modules/menu-registry.js';

test('P1-H 文字样式：颜色、背景与字体族', () => {
  assert.equal(applyTextStyle('', 'color', '#d93025'), 'color:#d93025');
  assert.equal(applyTextStyle('color:#d93025', 'color', '#d93025'), '');
  assert.equal(applyTextStyle('', 'background', 'rgba(0,0,0,.35)'), 'background-color:rgba(0,0,0,.35)');
  assert.equal(applyTextStyle('', 'background', '#fff3bf'), 'background-color:#fff3bf');
  assert.equal(applyTextStyle('', 'font-family', '"Microsoft YaHei", sans-serif'), 'font-family:"Microsoft YaHei", sans-serif');
  assert.equal(applyTextStyle('', 'font-family', '微软雅黑'), 'font-family:微软雅黑');
  assert.equal(applyTextStyle('font-size:12px', 'color', '#f00'), 'font-size:12px;color:#f00');
  assert.equal(applyTextStyle('font-size:12px', 'color', 'url(x)'), 'font-size:12px');
  assert.equal(applyTextStyle('', 'font-family', 'x;color:red'), '');
  assert.equal(applyTextStyle('', 'font-family', 'url(x)'), '');
  assert.equal(normalizeStyleValue('color', '#abc'), '#abc');
  assert.equal(normalizeStyleValue('color', 'not a color!'), '');
  assert.equal(normalizeStyleValue('font-family', 'Arial'), 'Arial');
  assert.equal(TEXT_STYLE_OPS.color, 'color');
  assert.equal(TEXT_STYLE_OPS.background, 'background');
  assert.equal(TEXT_STYLE_OPS['font-family'], 'font-family');
});

test('P1-H 文字样式：解析、别名、排序与源码包裹', () => {
  assert.deepEqual(parseTextStyle('background:red;font-family:"A",sans-serif'), {
    'background-color': 'red',
    'font-family': '"A",sans-serif',
  });
  assert.equal(formatTextStyle({ 'font-family': 'Arial', color: 'red', 'font-size': '12px' }), 'font-size:12px;color:red;font-family:Arial');
  assert.equal(sanitizeTextStyle('color:red;position:fixed;font-size:12px;vertical-align:super'), 'vertical-align:super;font-size:12px;color:red');
  const wrapped = stylizeInlineMarkdown('hello', 0, 5, 'color', '#0f0');
  assert.equal(wrapped.text, '<span style="color:#0f0">hello</span>');
  assert.equal(wrapped.changed, true);
  const inside = stylizeInlineMarkdown(wrapped.text, 0, wrapped.text.length, 'color', '#0f0');
  assert.equal(inside.text, 'hello');
  const bg = stylizeInlineMarkdown('a', 0, 1, 'background', 'red');
  assert.equal(bg.text, '<span style="background-color:red">a</span>');
  const font = stylizeInlineMarkdown('a', 0, 1, 'font-family', 'serif');
  assert.equal(font.text, '<span style="font-family:serif">a</span>');
  assert.equal(stylizeInlineMarkdown('a', 0, 1, 'color', 'url(x)').changed, false);
  const quoted = '<span style="font-family:&quot;A&quot;, sans-serif">x</span>';
  const recolored = stylizeInlineMarkdown(quoted, 0, quoted.length, 'color', 'red');
  assert.equal(recolored.changed, true);
  assert.equal(recolored.text, '<span style="color:red;font-family:&quot;A&quot;, sans-serif">x</span>');
});

test('P1-H 换行符：LF/CRLF 转换与检测', () => {
  assert.equal(convertLineEndings('a\nb', 'crlf'), 'a\r\nb');
  assert.equal(convertLineEndings('a\r\nb\rc\n', 'lf'), 'a\nb\nc\n');
  assert.equal(convertLineEndings('a\r\nb', 'lf'), 'a\nb');
  assert.equal(convertLineEndings('a\nb', 'lf'), 'a\nb');
  assert.equal(convertLineEndings('', 'crlf'), '');
  assert.equal(convertLineEndings(null, 'lf'), '');
  assert.equal(lineEndingName('a\r\nb'), 'CRLF');
  assert.equal(lineEndingName('a\nb'), 'LF');
  assert.equal(lineEndingName('plain'), 'NONE');
  assert.equal(lineEndingName(null), 'NONE');
  assert.deepEqual(lineRangeAt('a\r\nb\r\nc', 6, 8), [2, 2]);
  assert.deepEqual(lineRangeAt(null, 0, 0), [0, 0]);
});

test('P1-H 脚注：按首次引用重编号并重排定义块', () => {
  const md = '# Doc\n\nA[^b] B[^a] C[^b].\n\n[^a]: Alpha\n[^b]: Beta';
  assert.equal(renumberFootnotes(md), '# Doc\n\nA[^1] B[^2] C[^1].\n\n[^1]: Beta\n[^2]: Alpha');
  const ordered = 'A[^a] B[^b] C[^a]\n\n[^a]: A\n[^b]: B';
  assert.equal(renumberFootnotes(ordered), 'A[^1] B[^2] C[^1]\n\n[^1]: A\n[^2]: B');
  assert.equal(renumberFootnotes('plain text'), 'plain text');
  assert.equal(renumberFootnotes(''), '');
  assert.equal(renumberFootnotes(null), '');
  assert.equal(renumberFootnotes('[^] [^a]\n\n[^a]: A'), '[^] [^1]\n\n[^1]: A');
  assert.equal(renumberFootnotes('`[^a]'), '`[^a]');
});

test('P1-H 脚注：未引用定义、代码围栏与行内代码', () => {
  const unused = '[^b]: B\n[^a]: A';
  assert.equal(renumberFootnotes(unused), '[^1]: B\n[^2]: A');
  const fenced = '```\n[^a]\n```\n\n[^a]: A';
  assert.equal(renumberFootnotes(fenced), '```\n[^a]\n```\n\n[^1]: A');
  const separated = 'A[^b]\n\n[^a]: A\n\ntext\n\n[^b]: B';
  assert.equal(renumberFootnotes(separated), 'A[^1]\n\ntext\n\n[^1]: B\n[^2]: A');
  const trailing = 'A[^b]\n\n[^a]: A\n[^b]: B\n';
  assert.equal(renumberFootnotes(trailing), 'A[^1]\n\n[^1]: B\n[^2]: A\n');
  const inline = 'Use `[^a]` and [^b].\n\n[^a]: A\n[^b]: B';
  assert.equal(renumberFootnotes(inline), 'Use `[^a]` and [^1].\n\n[^1]: B\n[^2]: A');
  assert.equal(renumberFootnotes('A[^a]'), 'A[^1]');
  const crlf = 'A[^b]\r\n\r\n[^b]: B';
  assert.equal(renumberFootnotes(crlf), 'A[^1]\r\n\r\n[^1]: B');
  assert.equal(unwrapBlockMarkdown('- one\n\n  two'), 'one\n\ntwo');
  assert.equal(unwrapBlockMarkdown('  '), '  ');
  assert.equal(unwrapBlockMarkdown('plain'), 'plain');
  assert.equal(addFenceLanguage('```\nx\n```', 'bad lang'), '```\nx\n```');
  assert.equal(replaceFenceLanguage('```js\nx\n```', 'bad lang', 'ts'), '```js\nx\n```');
  assert.equal(replaceFenceLanguage('```js\nx\n```', 'python', 'ts'), '```js\nx\n```');
  assert.equal(headingPathAt('# A\n\ntext', 5, 'dir/f.md'), 'f.md > A');
});

test('P1-H 菜单插件 manifest：注册、列出、卸载与冲突', () => {
  resetContextMenuItemsForTest();
  const id = registerMenuPlugin({
    id: 'demo-plugin',
    name: '演示插件',
    version: '2.0.0',
    menus: [
      { id: 'demo-a', label: '演示 A', contexts: ['editor'], order: 2, run: () => {} },
      { id: 'demo-b', label: '演示 B', contexts: ['table'], command: 'easyModify' },
    ],
  });
  assert.equal(id, 'demo-plugin');
  assert.deepEqual(listMenuPlugins().map(p => p.id), ['demo-plugin']);
  assert.deepEqual(listMenuPlugins()[0].itemIds, ['demo-a', 'demo-b']);
  assert.equal(getContextMenuItem('demo-a').plugin, 'demo-plugin');
  assert.equal(listContextMenuItems('editor')[0].id, 'demo-a');
  assert.equal(unregisterMenuPlugin('demo-plugin'), true);
  assert.equal(getContextMenuItem('demo-a'), null);
  assert.equal(getContextMenuItem('demo-b'), null);
  assert.equal(listMenuPlugins().length, 0);
  assert.equal(unregisterMenuPlugin('demo-plugin'), false);
  resetContextMenuItemsForTest();
});

test('P1-H 菜单插件 manifest：无效输入与重复项', () => {
  resetContextMenuItemsForTest();
  assert.throws(() => registerMenuPlugin(null));
  assert.throws(() => registerMenuPlugin({ id: '', name: 'x', menus: [] }));
  assert.throws(() => registerMenuPlugin({ id: 'x', name: 'x', menus: [] }));
  assert.throws(() => registerMenuPlugin({ id: 'x', name: '', menus: [{ id: 'a', label: 'A', run: () => {} }] }));
  assert.throws(() => registerMenuPlugin({ id: 'x', name: 'X', menus: [{ id: 'a', label: 'A' }] }));
  assert.throws(() => registerMenuPlugin({ id: 'x', name: 'X', menus: [
    { id: 'a', label: 'A', run: () => {} },
    { id: 'a', label: 'A2', run: () => {} },
  ] }));
  registerMenuPlugin({ id: 'one', name: 'One', menus: [{ id: 'one-a', label: 'A', run: () => {} }] });
  assert.throws(() => registerMenuPlugin({ id: 'one', name: 'One', menus: [{ id: 'one-b', label: 'B', run: () => {} }] }));
  assert.throws(() => registerMenuPlugin({ id: 'two', name: 'Two', menus: [{ id: 'one-a', label: 'A', run: () => {} }] }));
  resetContextMenuItemsForTest();
});
