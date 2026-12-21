import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import { splitTableRow, buildTable } from '../../src/modules/block-build.js';
import { lintMarkdown } from '../../src/modules/markdown-lint.js';
import { tableToMd, escapeCellSource, cellText } from '../../src/modules/serialize.js';
import { normalizeTable, filterRows } from '../../src/modules/table-data.js';

test('characterization block-build.splitTableRow：基础、转义与首尾管道', () => {
  assert.deepEqual(splitTableRow('| a | b |'), ['a', 'b']);
  assert.deepEqual(splitTableRow('a | b'), ['a', 'b']);
  assert.deepEqual(splitTableRow('| a | b'), ['a', 'b']);
  assert.deepEqual(splitTableRow('a | b |'), ['a', 'b']);
  assert.deepEqual(splitTableRow('|  | b |'), ['', 'b']);
  assert.deepEqual(splitTableRow('| a | b \\| c |'), ['a', 'b | c']);
  assert.deepEqual(splitTableRow('| a\\| | b |'), ['a|', 'b']);
  assert.deepEqual(splitTableRow('| a | b |  '), ['a', 'b']);
});

test('characterization block-build.splitTableRow：光标标记、反引号与孤立反引号', () => {
  assert.deepEqual(splitTableRow('\uE000| a | b |\uE001'), ['\uE000 a', 'b \uE001']);
  assert.deepEqual(splitTableRow('| a | `x|y` | z |'), ['a', '`x|y`', 'z']);
  assert.deepEqual(splitTableRow('| a | `x\\`y` | z |'), ['a', '`x\\`y`', 'z']);
  // 单个未配对反引号不启用屏蔽，避免吞掉真正的列分隔符
  assert.deepEqual(splitTableRow('| a | Ctrl+Shift+` | z |'), ['a', 'Ctrl+Shift+`', 'z']);
  assert.deepEqual(splitTableRow('| a | ``x|y`` | z |'), ['a', '``x|y``', 'z']);
  assert.deepEqual(splitTableRow('| `a | b |'), ['`a', 'b']);
});

test('characterization block-build.buildTable：对齐解析、HTML 与原始分隔行', () => {
  const table = buildTable([
    '| H1 | H2 | H3 |',
    '| :-- | :-: | --: |\uE000',
    '| A | B | C |',
  ]);
  assert.equal(table.className, 'md-block table-block');
  assert.equal(table.dataset.type, 'table');
  assert.equal(table.dataset.sep, '| :-- | :-: | --: |');
  assert.ok(table.innerHTML.includes('<th contenteditable="true" data-align="left">H1</th>'));
  assert.ok(table.innerHTML.includes('<th contenteditable="true" data-align="center">H2</th>'));
  assert.ok(table.innerHTML.includes('<th contenteditable="true" data-align="right">H3</th>'));
  assert.ok(table.innerHTML.includes('<td contenteditable="true" data-align="left">A</td>'));
  assert.ok(table.innerHTML.includes('<td contenteditable="true" data-align="center">B</td>'));
  assert.ok(table.innerHTML.includes('<td contenteditable="true" data-align="right">C</td>'));
  const noSep = buildTable(['| A | B |']);
  assert.equal(noSep.dataset.sep, '');
  assert.ok(noSep.innerHTML.includes('<th contenteditable="true" data-align="">A</th>'));
  const shortRow = buildTable(['| A | B |', '| --- | --- |', '| only |']);
  assert.ok(shortRow.innerHTML.includes('<td contenteditable="true" data-align="">only</td>'));
  assert.ok(shortRow.innerHTML.includes('<td contenteditable="true" data-align=""></td>'));
});

test('characterization markdown-lint：简化分列不屏蔽反引号且保留转义管道', () => {
  const codes = (md) => lintMarkdown(md).map(i => `${i.code}:${i.line}:${i.message}`);
  assert.deepEqual(codes('| a | b |\n| --- | --- |\n| 1 | 2 |'), []);
  const short = codes('| a | b |\n| --- | --- |\n| 1 |');
  assert.equal(short.length, 1);
  assert.ok(short[0].startsWith('table-row:3:'));
  assert.ok(short[0].includes('有 1 列'));
  const escaped = codes('| a | b |\n| --- | --- |\n| x\\|y | 2 |');
  assert.deepEqual(escaped, []);
  // 反引号内的 | 在 lint 的简化分列里仍算分隔符，因此会报告 3 列
  const backtick = codes('| a | b |\n| --- | --- |\n| `x|y` | 2 |');
  assert.equal(backtick.length, 1);
  assert.ok(backtick[0].startsWith('table-row:3:'));
  assert.ok(backtick[0].includes('有 3 列'));
  const divider = codes('| a | b |\n| --- |');
  assert.equal(divider.length, 1);
  assert.ok(divider[0].startsWith('table-divider:2:'));
});

function cell(text, align = '') {
  return {
    nodeType: 1,
    tagName: 'TD',
    dataset: { align },
    classList: { contains: () => false },
    childNodes: [{ nodeType: 3, nodeValue: text }],
  };
}

function row(cells) {
  return { querySelectorAll: (s) => s === 'td' ? cells : [] };
}

function tableBlock(sep, headers, bodyRows) {
  return {
    dataset: { sep },
    querySelectorAll: (s) => s === 'th' ? headers : (s === 'tbody tr' ? bodyRows : []),
  };
}

test('characterization serialize.escapeCellSource 与 cellText（DOM 语义）', () => {
  assert.equal(escapeCellSource('a|b\nc'), 'a\\|b<br>c');
  assert.equal(escapeCellSource(''), '');
  assert.equal(escapeCellSource(null), 'null');
  const c = cell(' \uE000 a|b\nc \uE001 ');
  assert.equal(cellText(c), 'a\\|b<br>c');
});

test('characterization serialize.tableToMd：原始分隔行、空单元格与列对齐', () => {
  const block = tableBlock(
    '| :-- | :-: | --: |',
    [cell('H1', 'left'), cell('H2', 'center'), cell('H3', 'right')],
    [row([cell('A', 'left'), cell('B', 'center'), cell('C', 'right')])],
  );
  assert.equal(tableToMd(block), '| H1 | H2 | H3 |\n| :-- | :-: | --: |\n| A | B | C |');
  const empty = tableBlock(
    '| --- | --- |',
    [cell('H1'), cell('H2')],
    [row([cell(''), cell('x|y')]), row([cell(' '), cell('z')])],
  );
  assert.equal(tableToMd(empty), '| H1 | H2 |\n| --- | --- |\n| | x\\|y |\n| | z |');
});

test('characterization serialize.tableToMd：分隔行失配时重建且表体多列不丢数据', () => {
  const mismatch = tableBlock(
    '| :-- | --: |',
    [cell('H1', 'right'), cell('H2', 'left')],
    [row([cell('A'), cell('B')])],
  );
  assert.equal(tableToMd(mismatch), '| H1 | H2 |\n|---:|:---|\n| A | B |');
  const wide = tableBlock(
    '| --- |',
    [cell('H1')],
    [row([cell('A'), cell('B'), cell('C')])],
  );
  assert.equal(tableToMd(wide), '| H1 | | |\n|---|---|---|\n| A | B | C |');
  const blank = tableBlock('', [], []);
  assert.equal(tableToMd(blank), '| |\n|---|');
});

test('characterization table-data：null/数字值转文本与匹配', () => {
  const data = normalizeTable([null, 2], [[undefined, 'x'], [0, false]]);
  assert.deepEqual(data.headers, ['列 1', '2']);
  assert.deepEqual(data.rows, [['', 'x'], ['0', 'false']]);
  assert.deepEqual(filterRows(data.rows, '0'), [['0', 'false']]);
  assert.deepEqual(filterRows(data.rows, '2'), []);
});