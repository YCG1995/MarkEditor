import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeXml, textWidth, truncateText, niceScale, formatNumber, seriesColor, withAlpha, layoutLegend,
} from '../../src/modules/components/svg-utils.js';

test('svg-utils：XML 转义覆盖五种字符与空值', () => {
  assert.equal(escapeXml('&<>"\''), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(escapeXml(null), '');
  assert.equal(escapeXml(undefined), '');
});

test('svg-utils：文本宽度与按像素截断', () => {
  assert.equal(textWidth('abcd'), 28.8);
  assert.equal(textWidth('中文'), 26);
  assert.equal(textWidth('', 12), 0);
  assert.equal(truncateText('短文本', 100), '短文本');
  const cut = truncateText('这是一个很长的中文标题', 50);
  assert.ok(cut.endsWith('…'));
  assert.ok(textWidth(cut) <= 50);
  assert.equal(truncateText('', 10), '');
});

test('svg-utils：niceScale 正常范围、负数与包含零', () => {
  const scale = niceScale(0, 100);
  assert.equal(scale.min, 0);
  assert.equal(scale.max, 100);
  assert.deepEqual(scale.ticks, [0, 20, 40, 60, 80, 100]);
  const negative = niceScale(-3, 7);
  assert.ok(negative.min <= -3 && negative.max >= 7);
  const zero = niceScale(5, 15, 5, true);
  assert.equal(zero.min, 0);
  assert.ok(zero.max >= 15);
});

test('svg-utils：niceScale 处理相等、反向与非法范围', () => {
  const equal = niceScale(5, 5);
  assert.ok(equal.min < 5 && equal.max > 5);
  const reverse = niceScale(10, 0);
  assert.equal(reverse.min, 0);
  assert.equal(reverse.max, 10);
  const zero = niceScale(0, 0);
  assert.deepEqual([zero.min, zero.max], [-1, 1]);
  assert.throws(() => niceScale(NaN, 1), /有限数字/);
});

test('svg-utils：数字紧凑格式', () => {
  assert.equal(formatNumber(1.2e9), '1.2B');
  assert.equal(formatNumber(2.5e6), '2.5M');
  assert.equal(formatNumber(12500), '12.5k');
  assert.equal(formatNumber(123.4), '123');
  assert.equal(formatNumber(12), '12');
  assert.equal(formatNumber(1.25), '1.25');
  assert.equal(formatNumber(NaN), '');
});

test('svg-utils：系列颜色与透明度', () => {
  assert.equal(seriesColor(0), '#0969da');
  assert.equal(seriesColor(1), '#1a7f37');
  assert.equal(seriesColor(-1), '#1a7f37');
  assert.equal(seriesColor(0, 'github-dark'), '#58a6ff');
  assert.equal(withAlpha('#0969da', 0.2), 'rgba(9,105,218,0.2)');
  assert.equal(withAlpha('#fff', 0.5), 'rgba(255,255,255,0.5)');
  assert.equal(withAlpha('red', 0.5), 'red');
});

test('svg-utils：图例布局换行与截断', () => {
  assert.deepEqual(layoutLegend([], 100), { rows: [], height: 0 });
  const legend = layoutLegend([
    { label: 'A', color: '#1' },
    { label: 'B', color: '#2' },
    { label: 'C', color: '#3' },
    { label: 'D', color: '#4' },
    { label: 'E', color: '#5' },
  ], 60);
  assert.equal(legend.rows.length, 2);
  assert.equal(legend.rows[0].items.length, 3);
  assert.equal(legend.height, 36);
  const long = layoutLegend([{ label: '这是一个非常非常长的图例名称', color: '#1' }], 80);
  assert.ok(long.rows[0].items[0].label.endsWith('…'));
});
