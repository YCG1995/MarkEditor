import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, detectDelimiter, toMarkdownTable, csvToMarkdownTable } from '../../src/modules/csv.js';

test('CSV: 基础解析与 BOM', () => {
  const { rows } = parseCsv('\uFEFFa,b\r\n1,2');
  assert.deepEqual(rows, [['a', 'b'], ['1', '2']]);
});

test('CSV: 引号内的逗号', () => {
  const { rows } = parseCsv('name,note\n"张,三",ok');
  assert.deepEqual(rows, [['name', 'note'], ['张,三', 'ok']]);
});

test('CSV: 双引号转义', () => {
  const { rows } = parseCsv('a\n"他说""你好"""');
  assert.deepEqual(rows, [['a'], ['他说"你好"']]);
});

test('CSV: 字段内换行保留', () => {
  const { rows } = parseCsv('a,b\n"第一行\n第二行",c');
  assert.equal(rows[1][0], '第一行\n第二行');
});

test('CSV: 分号分隔自动识别', () => {
  const d = detectDelimiter('a;b;c\n1;2;3');
  assert.equal(d, ';');
  assert.deepEqual(parseCsv('a;b;c\n1;2;3').rows, [['a', 'b', 'c'], ['1', '2', '3']]);
});

test('CSV: Tab 分隔自动识别', () => {
  assert.equal(detectDelimiter('a\tb\n1\t2'), '\t');
  assert.deepEqual(parseCsv('a\tb\n1\t2').rows, [['a', 'b'], ['1', '2']]);
});

test('CSV: 末尾换行不产生空行', () => {
  assert.deepEqual(parseCsv('a,b\n1,2\n').rows, [['a', 'b'], ['1', '2']]);
});

test('CSV: 空输入', () => {
  assert.deepEqual(parseCsv('').rows, []);
});

test('Markdown 表格：表头与补齐列', () => {
  const { lines, cols, ragged } = csvToMarkdownTable('a,b\n1\n2,3,4');
  assert.equal(cols, 3);
  assert.equal(ragged, true);
  assert.deepEqual(lines, [
    '| a | b |  |',
    '| --- | --- | --- |',
    '| 1 |  |  |',
    '| 2 | 3 | 4 |',
  ]);
});

test('Markdown 表格：无表头模式', () => {
  const lines = toMarkdownTable([['1', '2']], { header: false });
  assert.deepEqual(lines, ['|  |  |', '| --- | --- |', '| 1 | 2 |']);
});

test('Markdown 表格：竖线与换行转义', () => {
  const lines = toMarkdownTable([['a|b', 'c'], ['x', 'y\nz']]);
  assert.equal(lines[0], '| a\\|b | c |');
  assert.equal(lines[2], '| x | y<br>z |');
});

test('CSV: 1000 行 × 20 列在 1s 内完成', () => {
  const rows = [];
  for (let i = 0; i < 1000; i++) rows.push(Array.from({ length: 20 }, (_, j) => `r${i}c${j}`));
  const text = rows.map(r => r.join(',')).join('\n');
  const t0 = performance.now();
  const { lines } = csvToMarkdownTable(text);
  const ms = performance.now() - t0;
  assert.equal(lines.length, 1001);
  assert.ok(ms < 1000, `took ${ms.toFixed(0)}ms`);
});


test('CSV: null 文本、空行裁剪与空表分支', () => {
  assert.deepEqual(parseCsv(null).rows, []);
  assert.deepEqual(parseCsv('\n').rows, []);
  assert.deepEqual(toMarkdownTable(null), []);
  assert.deepEqual(toMarkdownTable([]), []);
  const empty = csvToMarkdownTable('');
  assert.equal(empty.rows, 0);
  assert.equal(empty.cols, 0);
  assert.equal(toMarkdownTable([[null, undefined]]).length, 2);
});
