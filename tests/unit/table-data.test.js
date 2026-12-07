import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTable, filterRows, compareCells, sortRows, paginateRows, rowsToCsv, moveIndex } from '../../src/modules/table-data.js';

test('normalizeTable 补齐列、生成默认表头', () => {
  const data = normalizeTable([], [[1, 2], [3]]);
  assert.deepEqual(data.headers, ['列 1', '列 2']);
  assert.deepEqual(data.rows, [['1', '2'], ['3', '']]);
  assert.deepEqual(normalizeTable(['A'], []).rows, []);
});

test('filterRows 忽略大小写并匹配任意列', () => {
  const rows = [['Apple', 'red'], ['banana', 'yellow']];
  assert.deepEqual(filterRows(rows, 'APP'), [['Apple', 'red']]);
  assert.deepEqual(filterRows(rows, 'low'), [['banana', 'yellow']]);
  assert.equal(filterRows(rows, '   ').length, 2);
  assert.equal(filterRows(rows, 'none').length, 0);
  const copy = filterRows(rows, null);
  assert.deepEqual(copy, rows);
  assert.notEqual(copy, rows);
});

test('compareCells 数字优先、支持千分位和百分比', () => {
  assert.ok(compareCells('2', '10') < 0);
  assert.ok(compareCells('1,200', '999') > 0);
  assert.ok(compareCells('50%', '100%') < 0);
  assert.ok(compareCells('A2', 'A10') < 0);
  assert.equal(compareCells(null, ''), 0);
  assert.ok(compareCells('9'.repeat(400), '1') > 0);
});

test('sortRows 升序/降序且不修改原数组', () => {
  const rows = [['b', 2], ['a', 10], ['c', 1]];
  assert.deepEqual(sortRows(rows, 1), [['c', 1], ['b', 2], ['a', 10]]);
  assert.deepEqual(sortRows(rows, 1, 'desc'), [['a', 10], ['b', 2], ['c', 1]]);
  assert.deepEqual(sortRows(rows, 0), [['a', 10], ['b', 2], ['c', 1]]);
  assert.equal(rows[0][0], 'b');
});

test('paginateRows 处理边界页和空数据', () => {
  const rows = Array.from({ length: 12 }, (_, i) => [i]);
  const p = paginateRows(rows, 2, 5);
  assert.equal(p.page, 2);
  assert.equal(p.totalPages, 3);
  assert.equal(p.rows.length, 5);
  assert.deepEqual(p.rows[0], [5]);
  assert.equal(paginateRows(rows, 99, 5).page, 3);
  assert.equal(paginateRows(rows, -1, 5).page, 1);
  const empty = paginateRows([], 1, 10);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.rows.length, 0);
  assert.equal(paginateRows(rows, 'x', 5).page, 1);
  assert.equal(paginateRows(rows, 0, 0).pageSize, 1);
});

test('rowsToCsv 引号、逗号和换行转义', () => {
  const csv = rowsToCsv(['A', 'B'], [['x,y', 'a"b'], ['line\nbreak', '']]);
  assert.equal(csv, 'A,B\r\n"x,y","a""b"\r\n"line\nbreak",');
});

test('normalizeTable 处理数组不足与超长行', () => {
  const data = normalizeTable(['H1', 'H2'], [['a'], ['b', 'c', 'd']]);
  assert.deepEqual(data.headers, ['H1', 'H2', '列 3']);
  assert.deepEqual(data.rows, [['a', '', ''], ['b', 'c', 'd']]);
});


test('table-data：行/列索引移动边界', () => {
  assert.equal(moveIndex(1, 3, -1), 0);
  assert.equal(moveIndex(1, 3, 1), 2);
  assert.equal(moveIndex(0, 3, -1), -1);
  assert.equal(moveIndex(2, 3, 1), -1);
  assert.equal(moveIndex(-1, 3, 1), -1);
  assert.equal(moveIndex(3, 3, -1), -1);
  assert.equal(moveIndex(0, 0, 1), -1);
  assert.equal(moveIndex('1', '3', 1), 2);
});
