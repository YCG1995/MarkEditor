import test from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import { fenceExportName } from '../../src/modules/fence-actions.js';

test('fence 导出：文件名包含语言与本地时间戳', () => {
  assert.equal(fenceExportName('chart', new Date(2026, 11, 8, 9, 5, 3)), 'chart-20261208-090503.svg');
  assert.equal(fenceExportName('function_plot', new Date(2026, 0, 2, 0, 0, 0)), 'function_plot-20260102-000000.svg');
});

test('fence 导出：语言名清洗与空值兜底', () => {
  assert.equal(fenceExportName('../../x y', new Date(2026, 11, 8, 9, 5, 3)), 'x-y-20261208-090503.svg');
  assert.equal(fenceExportName('', new Date(2026, 11, 8, 9, 5, 3)), 'diagram-20261208-090503.svg');
  assert.equal(fenceExportName(null, new Date(2026, 11, 8, 9, 5, 3)), 'diagram-20261208-090503.svg');
});
