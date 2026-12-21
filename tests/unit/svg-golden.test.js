import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { markmapHtml } from '../../src/modules/components/markmap.js';
import { wavedromHtml } from '../../src/modules/components/wavedrom.js';
import { chartHtml } from '../../src/modules/components/chart.js';
import { functionPlotHtml } from '../../src/modules/components/function-plot.js';
import { truncateText, textWidth, layoutLegend } from '../../src/modules/components/svg-utils.js';

const golden = JSON.parse(fs.readFileSync(new URL('../fixtures/svg-golden.json', import.meta.url), 'utf8'));

const cases = {
  markmap: {
    src: '# 根节点 & <测试>\n## Ａ全角 width test\n- 很长的中文节点用于验证截断行为\n- child `code` **bold**\n## Branch "B"',
    options: { theme: 'github-light' },
  },
  wavedrom: {
    src: JSON.stringify({
      head: { text: '总线 head Ａ' },
      signal: [
        { name: 'clk', wave: 'p...' },
        { name: 'data Ａlongname', wave: 'x==x', data: ['head', '很长的数据标签'] },
      ],
      foot: { text: '尾注 foot' },
    }),
    options: { theme: 'github-dark' },
  },
  chart: {
    src: JSON.stringify({
      type: 'bar',
      data: {
        labels: ['A', '很长的中文标签测试', 'Ｃ'],
        datasets: [
          { label: '系列一', data: [3, 6, 2] },
          { label: '系列二', data: [1, 4, 8], backgroundColor: '#1a7f37' },
        ],
      },
      options: { plugins: { title: { display: true, text: '测试图表 Ａ' } } },
    }),
    options: { theme: 'github-light' },
  },
  functionPlot: {
    src: JSON.stringify({
      title: '函数曲线 Ａ',
      xAxis: { domain: [-6, 6], label: 'x' },
      yAxis: { label: 'y' },
      data: [
        { fn: 'sin(x)', label: 'sin(x)', color: '#0969da' },
        { fn: 'x^2/8-2', label: 'x^2/8-2', color: '#cf222e' },
      ],
    }),
    options: { theme: 'github-dark' },
  },
};

test('SVG golden：markmap 输出逐字符不变', () => {
  assert.equal(markmapHtml(cases.markmap.src, cases.markmap.options), golden.markmap);
});

test('SVG golden：wavedrom 输出逐字符不变', () => {
  assert.equal(wavedromHtml(cases.wavedrom.src, cases.wavedrom.options), golden.wavedrom);
});

test('SVG golden：chart 输出逐字符不变', () => {
  assert.equal(chartHtml(cases.chart.src, cases.chart.options), golden.chart);
});

test('SVG golden：function_plot 输出逐字符不变', () => {
  assert.equal(functionPlotHtml(cases.functionPlot.src, cases.functionPlot.options), golden.functionPlot);
});

test('SVG golden：文字测量、截断与图例布局不变', () => {
  assert.deepEqual({
    ascii: textWidth('abcd'),
    cjk: textWidth('中文'),
    fullwidth: textWidth('ＡＢ'),
    truncateSvg: truncateText('这是一个很长的中文标题', 50),
    legend: layoutLegend([{ label: '这是一个非常非常长的图例名称', color: '#1' }], 80),
  }, golden.textMetrics);
});
