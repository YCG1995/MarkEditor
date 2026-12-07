import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTextStyle, parseTextStyle, formatTextStyle, sanitizeTextStyle, stylizeInlineMarkdown, clearStyledMarkdown, textStyleLabel } from '../../src/modules/text-stylize.js';
import { changeHeadingLevels, addFenceLanguage, replaceFenceLanguage, unwrapBlockMarkdown, headingPathAt, headingCount, lineIndexAt, lineRangeAt } from '../../src/modules/easy-modify.js';
import { normalizeSidebarOrder, sortSidebarEntries, moveSidebarEntry, sidebarOrderKey, sameSidebarParent, sidebarOrderFor } from '../../src/modules/sidebar-order.js';
import { registerContextMenuItem, unregisterContextMenuItem, listContextMenuItems, contextMenuItems, getContextMenuItem, resetContextMenuItemsForTest } from '../../src/modules/menu-registry.js';

test('文字样式：白名单与样式串', () => {
  assert.equal(applyTextStyle('', 'superscript'), 'vertical-align:super');
  assert.equal(applyTextStyle('vertical-align:super', 'superscript'), '');
  assert.equal(applyTextStyle('vertical-align:sub', 'superscript'), 'vertical-align:super');
  assert.equal(applyTextStyle('', 'font-up'), 'font-size:1.1em');
  assert.equal(applyTextStyle('font-size:1.1em', 'font-down'), '');
  assert.equal(applyTextStyle('', 'font-down'), 'font-size:0.9em');
  assert.equal(applyTextStyle('', 'spacing-up'), 'letter-spacing:1pt');
  assert.equal(applyTextStyle('letter-spacing:1pt', 'spacing-down'), '');
  assert.equal(applyTextStyle('', 'clear'), '');
  assert.equal(sanitizeTextStyle('color:red;position:fixed;font-size:12px;vertical-align:super'), 'vertical-align:super;font-size:12px;color:red');
  assert.deepEqual(parseTextStyle('vertical-align:super;letter-spacing:1pt'), { 'vertical-align': 'super', 'letter-spacing': '1pt' });
  assert.equal(formatTextStyle({ 'letter-spacing': '1pt', 'font-size': '12px' }), 'font-size:12px;letter-spacing:1pt');
});

test('文字样式：px / % 字号步进', () => {
  assert.equal(applyTextStyle('font-size:16px', 'font-up'), 'font-size:17px');
  assert.equal(applyTextStyle('font-size:100%', 'font-up'), 'font-size:110%');
  assert.equal(applyTextStyle('font-size:8px', 'font-down'), 'font-size:8px');
});

test('文字样式：包裹、完整 span 更新与清除', () => {
  const a = stylizeInlineMarkdown('hello world', 0, 5, 'superscript');
  assert.equal(a.text, '<span style="vertical-align:super">hello</span> world');
  assert.equal(a.start, 0);
  const spanEnd = a.text.indexOf('</span>') + 7;
  assert.equal(a.end, spanEnd);
  const b = stylizeInlineMarkdown(a.text, 0, spanEnd, 'superscript');
  assert.equal(b.text, 'hello world');
  const src = 'a <span style="font-size:12px">b</span> c';
  const c = stylizeInlineMarkdown(src, src.indexOf('<span'), src.indexOf('</span>') + 7, 'clear');
  assert.equal(c.text, 'a b c');
  assert.equal(clearStyledMarkdown('x <span style="color:red">y</span>'), 'x y');
  assert.equal(clearStyledMarkdown('plain'), 'plain');
  const empty = stylizeInlineMarkdown('abc', 1, 1, 'superscript');
  assert.equal(empty.changed, false);
});

test('快速修改：批量标题升降级，跳过围栏', () => {
  const md = '# A\n\n```\n# not heading\n```\n\n###### F\n\n### C #';
  assert.equal(changeHeadingLevels(md, 1), '## A\n\n```\n# not heading\n```\n\nF\n\n#### C #');
  assert.equal(changeHeadingLevels(md, -1), '# A\n\n```\n# not heading\n```\n\n##### F\n\n## C #');
  assert.equal(changeHeadingLevels(md, 0), md);
  assert.equal(changeHeadingLevels('## X', -1), '# X');
  assert.equal(changeHeadingLevels('# X', -1), '# X');
});

test('快速修改：围栏语言补全与替换', () => {
  const md = '```\ncode\n```\n\n```js\nx\n```\n\n~~~\ny\n~~~';
  assert.equal(addFenceLanguage(md, 'python'), '``` python\ncode\n```\n\n```js\nx\n```\n\n~~~ python\ny\n~~~');
  assert.equal(addFenceLanguage(md, ''), md);
  assert.equal(addFenceLanguage(md, 'bad lang'), md);
  assert.equal(replaceFenceLanguage(md, 'js', 'javascript'), '```\ncode\n```\n\n```javascript\nx\n```\n\n~~~\ny\n~~~');
  assert.equal(replaceFenceLanguage(md, '', 'python'), addFenceLanguage(md, 'python'));
  assert.equal(replaceFenceLanguage(md, 'ruby', 'python'), md);
});

test('快速修改：解包引用、列表、任务与标题', () => {
  assert.equal(unwrapBlockMarkdown('> quote\n> next'), 'quote\nnext');
  assert.equal(unwrapBlockMarkdown('- item\n  continuation'), 'item\ncontinuation');
  assert.equal(unwrapBlockMarkdown('- [x] done'), 'done');
  assert.equal(unwrapBlockMarkdown('### Heading'), 'Heading');
  assert.equal(unwrapBlockMarkdown('plain'), 'plain');
});

test('快速修改：标题路径与行号', () => {
  const md = '# Doc\n\ntext\n\n## Part\n\n### Child\n\nbody';
  assert.equal(headingPathAt(md, md.indexOf('body'), 'notes.md'), 'notes.md > Doc > Part > Child');
  assert.equal(headingPathAt(md, md.indexOf('text'), 'notes.md'), 'notes.md > Doc');
  assert.equal(headingPathAt('plain', 0, 'a/b.md'), 'b.md');
  assert.equal(headingCount(md), 3);
  assert.equal(lineIndexAt(md, md.indexOf('Part')), 4);
});

test('侧栏顺序：目录优先与自定义顺序', () => {
  const entries = [
    { name: 'b.md', kind: 'file' },
    { name: 'a.md', kind: 'file' },
    { name: 'zdir', kind: 'directory' },
    { name: 'adir', kind: 'directory' },
  ];
  const sorted = sortSidebarEntries(entries, ['b.md', 'a.md', 'zdir', 'adir']);
  assert.deepEqual(sorted.map(e => e.name), ['zdir', 'adir', 'b.md', 'a.md']);
  const fallback = sortSidebarEntries(entries, ['b.md']);
  assert.deepEqual(fallback.map(e => e.name), ['adir', 'zdir', 'b.md', 'a.md']);
});

test('侧栏顺序：移动条目与持久化规范化', () => {
  assert.deepEqual(moveSidebarEntry(['a', 'b', 'c'], ['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(moveSidebarEntry(['a', 'b', 'c'], ['a', 'b', 'c'], 'a', 'b', true), ['b', 'a', 'c']);
  assert.deepEqual(moveSidebarEntry(['a'], ['a', 'b'], 'x', 'a'), ['a', 'b']);
  assert.deepEqual(normalizeSidebarOrder({ k: ['a', 'a', '', 'b'], bad: 'x' }), { k: ['a', 'b'] });
  assert.equal(sidebarOrderKey('ws', 'dir'), 'ws::dir');
  assert.equal(sameSidebarParent('a/x.md', 'a/y.md'), true);
  assert.equal(sameSidebarParent('a/x.md', 'b/y.md'), false);
});

test('右键菜单注册表：注册、排序、上下文与注销', () => {
  resetContextMenuItemsForTest();
  assert.throws(() => registerContextMenuItem({ label: 'x' }));
  assert.throws(() => registerContextMenuItem({ id: 'x', label: 'x' }));
  const id = registerContextMenuItem({ id: 'demo', label: '演示', command: 'easyModify', contexts: ['editor', 'file'], order: 5 });
  assert.equal(id, 'demo');
  assert.equal(listContextMenuItems('editor').length, 1);
  assert.equal(contextMenuItems('file', ['open'])[0], 'open');
  assert.equal(contextMenuItems('file')[0].id, 'demo');
  assert.equal(getContextMenuItem('demo').label, '演示');
  assert.equal(unregisterContextMenuItem('demo'), true);
  assert.equal(listContextMenuItems('editor').length, 0);
  resetContextMenuItemsForTest();
});


test('文字样式：默认值、无效值与边界', () => {
  assert.equal(formatTextStyle(''), '');
  assert.equal(formatTextStyle({ 'font-size': '12px', 'vertical-align': 'super' }), 'vertical-align:super;font-size:12px');
  assert.equal(formatTextStyle(null), '');
  assert.deepEqual(parseTextStyle('bad;color:red;font-size:12px!important'), { color: 'red' });
  assert.equal(applyTextStyle('', 'subscript'), 'vertical-align:sub');
  assert.equal(applyTextStyle('', null), '');
  assert.equal(applyTextStyle('font-size:12pt', 'font-up'), 'font-size:13pt');
  assert.equal(applyTextStyle('font-size:0.5em', 'font-down'), 'font-size:0.5em');
  assert.equal(applyTextStyle('letter-spacing:20pt', 'spacing-up'), 'letter-spacing:20pt');
  assert.equal(applyTextStyle('letter-spacing:-5pt', 'spacing-down'), 'letter-spacing:-5pt');
  assert.equal(applyTextStyle('letter-spacing:1em', 'spacing-up'), 'letter-spacing:2em');
  assert.equal(applyTextStyle('letter-spacing:1%', 'spacing-up'), 'letter-spacing:2pt');
  assert.equal(applyTextStyle('font-size:100%', 'font-down'), 'font-size:90%');
  assert.equal(applyTextStyle('font-size:12pt', 'noop'), 'font-size:12pt');
  assert.equal(clearStyledMarkdown(null), '');
  assert.equal(textStyleLabel('unknown'), '文字样式');
  assert.equal(textStyleLabel('font-up'), '增大字号');
  const nochange = stylizeInlineMarkdown('abc', 0, 3, 'clear');
  assert.equal(nochange.changed, false);
  const invalid = stylizeInlineMarkdown('abc', 0, 3, 'unknown');
  assert.equal(invalid.changed, false);
  const clamp = stylizeInlineMarkdown('abc', -5, 99, 'superscript');
  assert.equal(clamp.text, '<span style="vertical-align:super">abc</span>');
  const spanNoChange = stylizeInlineMarkdown('<span style="vertical-align:super">a</span>', 0, 45, 'superscript');
  assert.equal(spanNoChange.changed, true);
});

test('快速修改：空输入、换行与无效语言', () => {
  assert.equal(changeHeadingLevels(null, 1), '');
  assert.equal(changeHeadingLevels('', 0), '');
  assert.equal(addFenceLanguage(null, 'js'), '');
  assert.equal(addFenceLanguage('```', ''), '```');
  assert.equal(replaceFenceLanguage('```', '', ''), '```');
  assert.equal(replaceFenceLanguage('```js', 'js', 'bad lang'), '```js');
  assert.equal(unwrapBlockMarkdown(''), '');
  assert.equal(unwrapBlockMarkdown('   '), '   ');
  assert.equal(unwrapBlockMarkdown('plain\ntext'), 'plain\ntext');
  assert.equal(unwrapBlockMarkdown('> a\n\n> b'), 'a\n\nb');
  assert.equal(unwrapBlockMarkdown('1. one\n  two'), 'one\ntwo');
  assert.equal(unwrapBlockMarkdown('  - item'), 'item');
  assert.equal(changeHeadingLevels('# A\r\n\r\n## B', 1), '## A\r\n\r\n### B');
  assert.equal(changeHeadingLevels('# A\n\n## B', -1, [0, 0]), '# A\n\n## B');
  assert.equal(changeHeadingLevels('## A\n\n### B', 1, [0, 0]), '### A\n\n### B');
  assert.equal(addFenceLanguage('```\na\n```\n\n```js\nb\n```', 'python'), '``` python\na\n```\n\n```js\nb\n```');
  assert.equal(replaceFenceLanguage('```js title\na\n```', 'js', 'ts'), '```ts title\na\n```');
  assert.equal(headingPathAt('```\n# not heading\n```\n\n## Real', 30, ''), 'untitled.md > Real');
  assert.equal(headingPathAt('### **Bold** [link](x)', 0, 'a/b/c.md'), 'c.md > Bold link');
  assert.equal(lineIndexAt('a\nb', -10), 0);
  assert.deepEqual(lineRangeAt('a\nb\nc', 0, 2), [0, 1]);
  assert.equal(headingCount('```\n# fake\n```'), 0);
});

test('侧栏顺序：空值、非数组与缺失目标', () => {
  assert.equal(sidebarOrderKey(), '::');
  assert.deepEqual(normalizeSidebarOrder(null), {});
  assert.deepEqual(normalizeSidebarOrder([]), {});
  assert.deepEqual(normalizeSidebarOrder({ a: 'x', b: [1, 'ok', 'ok'] }), { b: ['ok'] });
  assert.deepEqual(sidebarOrderFor(null, 'ws', ''), []);
  assert.deepEqual(sidebarOrderFor({ sidebar: { order: {} } }, 'ws', ''), []);
  assert.deepEqual(sidebarOrderFor({ sidebar: { order: { 'ws::': 'bad' } } }, 'ws', ''), []);
  assert.deepEqual(sidebarOrderFor({ sidebar: { order: { 'ws::': ['x'] } } }, 'ws', ''), ['x']);
  const entries = [{ name: 'b', kind: 'file' }, { name: 'a', kind: 'file' }];
  assert.deepEqual(sortSidebarEntries(entries, null).map(e => e.name), ['b', 'a'].sort((a,b)=>a.localeCompare(b,'zh-CN')));
  assert.deepEqual(moveSidebarEntry(null, null, 'a', 'b'), []);
  assert.deepEqual(moveSidebarEntry(['a', 'a'], ['b'], 'a', 'b', true), ['b', 'a']);
  assert.deepEqual(moveSidebarEntry(['a'], ['a'], 'a', 'a'), ['a']);
  assert.deepEqual(moveSidebarEntry(['a'], ['a'], 'b', 'a'), ['a']);
  assert.deepEqual(moveSidebarEntry(['a', 'b'], ['a', 'b'], 'a', 'c'), ['a', 'b']);
  assert.equal(sameSidebarParent(null, 'a/b'), false);
  assert.equal(sameSidebarParent('x', 'x'), true);
});

test('右键菜单：默认字段、无上下文与缺失项', () => {
  resetContextMenuItemsForTest();
  assert.throws(() => registerContextMenuItem(null));
  assert.throws(() => registerContextMenuItem({ id: 'x', label: 'x', contexts: [] }));
  assert.throws(() => registerContextMenuItem({ id: 'x', label: 'x', contexts: 'editor' }));
  registerContextMenuItem({ id: 'cmd', label: 'Cmd', command: 'easyModify' });
  const cmd = getContextMenuItem('cmd');
  assert.equal(cmd.order, 100);
  assert.equal(cmd.danger, false);
  assert.equal(cmd.icon, '•');
  assert.equal(cmd.run, null);
  registerContextMenuItem({ id: 'run', label: 'Run', run: () => {}, danger: true, icon: '★', order: 2 });
  const run = getContextMenuItem('run');
  assert.equal(run.command, '');
  assert.equal(run.danger, true);
  assert.equal(run.icon, '★');
  assert.equal(listContextMenuItems().length, 2);
  assert.equal(getContextMenuItem('missing'), null);
  assert.equal(unregisterContextMenuItem('missing'), false);
  assert.equal(contextMenuItems('editor').length, 2);
  resetContextMenuItemsForTest();
});

test('P1-G 纯函数边界补充', () => {
  assert.equal(changeHeadingLevels('', 1), '');
  assert.equal(addFenceLanguage('```\na\n```', null), '```\na\n```');
  assert.equal(replaceFenceLanguage('```js', 'js', null), '```js');
  assert.equal(unwrapBlockMarkdown(null), '');
  assert.equal(stylizeInlineMarkdown(null, 0, 1, 'superscript').changed, false);
  const noop = stylizeInlineMarkdown('<span style="vertical-align:super">a</span>', 0, 45, 'unknown');
  assert.equal(noop.changed, false);
  assert.throws(() => registerContextMenuItem({ id: 'empty-label', label: '' }));
  resetContextMenuItemsForTest();
  registerContextMenuItem({ id: 'b', label: 'B', command: 'easyModify', order: 10 });
  registerContextMenuItem({ id: 'a', label: 'A', command: 'easyModify', order: 10 });
  assert.deepEqual(listContextMenuItems().map(i => i.id), ['a', 'b']);
  resetContextMenuItemsForTest();
  const dirFirst = sortSidebarEntries([{ name: 'f', kind: 'file' }, { name: 'd', kind: 'directory' }], []);
  assert.deepEqual(dirFirst.map(e => e.name), ['d', 'f']);
});
