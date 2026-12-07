import test from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import { fenceExportName, clampFenceScale, fenceZoomLabel, FENCE_ZOOM_MIN, FENCE_ZOOM_MAX } from '../../src/modules/fence-actions.js';

test('fence 导出：文件名包含语言与本地时间戳', () => {
  assert.equal(fenceExportName('chart', new Date(2026, 11, 8, 9, 5, 3)), 'chart-20261208-090503.svg');
  assert.equal(fenceExportName('function_plot', new Date(2026, 0, 2, 0, 0, 0)), 'function_plot-20260102-000000.svg');
});

test('fence 导出：语言名清洗与空值兜底', () => {
  assert.equal(fenceExportName('../../x y', new Date(2026, 11, 8, 9, 5, 3)), 'x-y-20261208-090503.svg');
  assert.equal(fenceExportName('', new Date(2026, 11, 8, 9, 5, 3)), 'diagram-20261208-090503.svg');
  assert.equal(fenceExportName(null, new Date(2026, 11, 8, 9, 5, 3)), 'diagram-20261208-090503.svg');
});

test('fence 缩放：比例限制在 50% 到 400%', () => {
  assert.equal(clampFenceScale(0.1), FENCE_ZOOM_MIN);
  assert.equal(clampFenceScale(9), FENCE_ZOOM_MAX);
  assert.equal(clampFenceScale('1.25'), 1.25);
  assert.equal(clampFenceScale('x'), 1);
  assert.equal(clampFenceScale(NaN), 1);
});

test('fence 缩放：百分比标签四舍五入', () => {
  assert.equal(fenceZoomLabel(1), '100%');
  assert.equal(fenceZoomLabel(1.256), '126%');
  assert.equal(fenceZoomLabel(0.1), '50%');
  assert.equal(fenceZoomLabel(9), '400%');
});
