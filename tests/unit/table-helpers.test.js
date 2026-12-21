import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitTableRow, parseTableAlign, formatTableRow } from '../../src/modules/table/table-row.js';
import { escapeCellSource, cellTextValue } from '../../src/modules/table/table-text.js';

test('table/table-row：splitTableRow 解析转义、反引号与光标标记', () => {
  assert.deepEqual(splitTableRow('| a | b |'), ['a', 'b']);
  assert.deepEqual(splitTableRow('a | b \\| c'), ['a', 'b | c']);
  assert.deepEqual(splitTableRow('| a | `x|y` |'), ['a', '`x|y`']);
  assert.deepEqual(splitTableRow('| a | Ctrl+Shift+` | z |'), ['a', 'Ctrl+Shift+`', 'z']);
  assert.deepEqual(splitTableRow(''), ['']);
});

test('table/table-row：parseTableAlign 解析四种对齐', () => {
  assert.equal(parseTableAlign(':--'), 'left');
  assert.equal(parseTableAlign(':-:'), 'center');
  assert.equal(parseTableAlign('--:'), 'right');
  assert.equal(parseTableAlign('---'), '');
  assert.equal(parseTableAlign(' :--: '), 'center');
  assert.equal(parseTableAlign(null), '');
});

test('table/table-row：formatTableRow 拼接并保留空单元格紧凑形式', () => {
  assert.equal(formatTableRow(['A', 'B']), '| A | B |');
  assert.equal(formatTableRow(['', 'B']), '| | B |');
  assert.equal(formatTableRow([]), '||');
});

test('table/table-text：escapeCellSource 与 cellTextValue', () => {
  assert.equal(escapeCellSource('a|b\nc'), 'a\\|b<br>c');
  assert.equal(escapeCellSource('plain'), 'plain');
  assert.equal(cellTextValue(null), '');
  assert.equal(cellTextValue(undefined), '');
  assert.equal(cellTextValue(0), '0');
  assert.equal(cellTextValue(false), 'false');
  assert.equal(cellTextValue('x'), 'x');
});