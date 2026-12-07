import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChart, chartHtml, renderChart } from '../../src/modules/components/chart.js';

const bar = () => JSON.stringify({
  type: 'bar',
  data: {
    labels: ['A', 'B', 'C'],
    datasets: [
      { label: '系列一', data: [3, 6, 2] },
      { label: '系列二', data: [1, 4, 8], backgroundColor: '#1a7f37' },
    ],
  },
  options: { plugins: { title: { display: true, text: '测试图表' } } },
});

test('chart：解析 bar 配置、标题与默认图例', () => {
  const model = parseChart(bar());
  assert.equal(model.type, 'bar');
  assert.deepEqual(model.labels, ['A', 'B', 'C']);
  assert.equal(model.datasets.length, 2);
  assert.deepEqual(model.datasets[0].values, [3, 6, 2]);
  assert.equal(model.title, '测试图表');
  assert.equal(model.showLegend, true);
  assert.ok(model.width >= 520);
  assert.equal(model.height, 360);
});

test('chart：默认类型、标签兜底、字符串标题与图例关闭', () => {
  const model = parseChart(JSON.stringify({
    data: { labels: ['', null], datasets: [{ data: [1, 2] }] },
    options: { title: '字符串标题', legend: { display: false } },
  }));
  assert.equal(model.type, 'bar');
  assert.deepEqual(model.labels, ['标签 1', '标签 2']);
  assert.equal(model.datasets[0].label, '系列 1');
  assert.equal(model.title, '字符串标题');
  assert.equal(model.showLegend, false);
});

test('chart：支持 Chart.js 的 plugins.title/legend 与 beginAtZero', () => {
  const model = parseChart(JSON.stringify({
    type: 'line',
    data: { labels: ['A'], datasets: [{ data: [5] }] },
    options: { plugins: { title: { text: '插件标题' }, legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  }));
  assert.equal(model.title, '插件标题');
  assert.equal(model.showLegend, false);
  assert.equal(model.beginAtZero, true);
});

test('chart：宽度高度可配置并做边界收敛', () => {
  assert.equal(parseChart(JSON.stringify({ data: { labels: ['A'], datasets: [{ data: [1] }] }, options: { width: 100, height: 9999 } })).width, 420);
  assert.equal(parseChart(JSON.stringify({ data: { labels: ['A'], datasets: [{ data: [1] }] }, options: { width: 2000, height: 100 } })).width, 1200);
  assert.equal(parseChart(JSON.stringify({ data: { labels: ['A'], datasets: [{ data: [1] }] }, options: { width: 700, height: 500 } })).height, 500);
});

test('chart：非法配置全部给出中文错误', () => {
  assert.throws(() => parseChart('{'), /JSON 解析失败/);
  assert.throws(() => parseChart('[]'), /配置必须是对象/);
  assert.throws(() => parseChart('{"type":"radar","data":{}}'), /不支持的图表类型/);
  assert.throws(() => parseChart('{"type":"bar"}'), /缺少 data 对象/);
  assert.throws(() => parseChart('{"data":{"labels":[],"datasets":[]}}'), /labels 必须是非空数组/);
  assert.throws(() => parseChart('{"data":{"labels":["A"]}}'), /datasets 必须是非空数组/);
  assert.throws(() => parseChart('{"data":{"labels":["A"],"datasets":[1]}}'), /datasets\[0\] 必须是对象/);
  assert.throws(() => parseChart('{"data":{"labels":["A"],"datasets":[{"data":"x"}]}}'), /data 必须是数组/);
  assert.throws(() => parseChart('{"data":{"labels":["A"],"datasets":[{"data":["x"]}]}}'), /不是有效数字/);
  assert.throws(() => parseChart('{"data":{"labels":["A"],"datasets":[{"data":[null]}]}}'), /没有有效数据/);
});

test('chart：bar SVG 包含柱、双系列、标题、图例与刻度', () => {
  const html = chartHtml(bar());
  assert.match(html, /class="me-chart"/);
  assert.match(html, /data-chart-type="bar"/);
  assert.match(html, /data-chart-series="2"/);
  assert.match(html, /测试图表/);
  assert.match(html, /系列一/);
  assert.match(html, /系列二/);
  assert.equal((html.match(/class="me-chart-bar"/g) || []).length, 6);
  assert.match(html, /class="me-chart-y-tick"/);
  assert.match(html, /class="me-chart-x-label"/);
  assert.match(html, /class="me-chart-value"/);
  assert.match(html, /<title>.*3.*<\/title>/);
});

test('chart：bar 支持负值、空值与自定义数组颜色', () => {
  const html = chartHtml(JSON.stringify({
    type: 'bar',
    data: {
      labels: ['A', 'B', 'C'],
      datasets: [{ label: '正负', data: [-2, null, 4], backgroundColor: ['#cf222e', '#0969da', '#8250df'] }],
    },
  }), { theme: 'github-dark' });
  assert.equal((html.match(/class="me-chart-bar"/g) || []).length, 2);
  assert.match(html, /#cf222e/);
  assert.match(html, /#8250df/);
  assert.match(html, /#30363d/); // 暗色主题网格
});

test('chart：line 支持折线、面积、断点与单点', () => {
  const html = chartHtml(JSON.stringify({
    type: 'line',
    data: {
      labels: ['A', 'B', 'C', 'D'],
      datasets: [
        { label: '折线', data: [1, 2, 3, 4], fill: true },
        { label: '单点', data: [2, null, null, null] },
      ],
    },
  }), { theme: 'github-light' });
  assert.equal((html.match(/class="me-chart-line"/g) || []).length, 1);
  assert.equal((html.match(/class="me-chart-area"/g) || []).length, 1);
  assert.match(html, /class="me-chart-dot"/);
  assert.match(html, /clipPath/);
});

test('chart：pie 生成扇区、标签图例与百分比提示', () => {
  const html = chartHtml(JSON.stringify({
    type: 'pie',
    data: {
      labels: ['甲', '乙', '丙'],
      datasets: [{ data: [1, 2, 3], backgroundColor: ['#cf222e', '#1a7f37', '#0969da'] }],
    },
  }));
  assert.equal((html.match(/class="me-chart-slice"/g) || []).length, 3);
  assert.match(html, /甲/);
  assert.match(html, /50%/);
  assert.match(html, /#cf222e/);
});

test('chart：doughnut 单扇区使用圆环路径并显示总计', () => {
  const html = chartHtml(JSON.stringify({
    type: 'doughnut',
    data: { labels: ['全部'], datasets: [{ data: [7] }] },
  }));
  assert.equal((html.match(/class="me-chart-slice"/g) || []).length, 1);
  assert.match(html, / A/);
  assert.match(html, />7</);
});

test('chart：pie 负值与零总和给出错误', () => {
  assert.throws(() => chartHtml(JSON.stringify({
    type: 'pie', data: { labels: ['A'], datasets: [{ data: [-1] }] },
  })), /不能为负数/);
  assert.throws(() => chartHtml(JSON.stringify({
    type: 'pie', data: { labels: ['A'], datasets: [{ data: [0] }] },
  })), /之和必须大于 0/);
});

test('chart：HTML 转义、图例关闭与宽度配置', () => {
  const html = chartHtml(JSON.stringify({
    type: 'bar',
    data: { labels: ['<A>'], datasets: [{ label: '<系列>', data: [1] }] },
    options: { width: 700, legend: { display: false } },
  }));
  assert.match(html, /&lt;A&gt;/);
  assert.match(html, /&lt;系列&gt;/);
  assert.doesNotMatch(html, /me-chart-legend-item/);
  assert.match(html, /width="700"/);
});

test('chart：pie 单扇区、空值、字符串颜色与大扇区', () => {
  const single = chartHtml(JSON.stringify({
    type: 'pie', data: { labels: ['全部'], datasets: [{ data: [5], backgroundColor: '#0969da' }] },
  }));
  assert.match(single, /<circle class="me-chart-slice"/);
  const mixed = chartHtml(JSON.stringify({
    type: 'pie', data: { labels: ['空', '有'], datasets: [{ data: [null, 2], backgroundColor: '#0969da' }] },
  }));
  assert.equal((mixed.match(/class="me-chart-slice"/g) || []).length, 1);
  assert.match(mixed, /#0969da/);
  const large = chartHtml(JSON.stringify({
    type: 'pie', data: { labels: ['小', '中', '大'], datasets: [{ data: [1, 1, 3] }] },
  }));
  assert.match(large, / 1 1 /);
});

test('chart：doughnut 暗色总计与单标签折线', () => {
  const doughnut = chartHtml(JSON.stringify({
    type: 'doughnut', data: { labels: ['全部'], datasets: [{ data: [5] }] },
  }), { theme: 'github-dark' });
  assert.match(doughnut, />5</);
  assert.match(doughnut, /#c9d1d9/);
  const line = chartHtml(JSON.stringify({
    type: 'line', data: { labels: ['唯一'], datasets: [{ data: [3], borderColor: '#cf222e' }] },
  }));
  assert.match(line, /#cf222e/);
  assert.match(line, /class="me-chart-dot"/);
});

test('chart：无上下文 render 与 null 输入覆盖边界分支', () => {
  assert.throws(() => parseChart(null), /JSON 解析失败/);
  const html = renderChart(bar());
  assert.match(html, /me-chart/);
});

test('chart：renderChart 返回 HTML 并清理提示', () => {
  let message = '渲染中';
  const html = renderChart(bar(), null, { theme: 'github-light', message: text => { message = text; } });
  assert.match(html, /me-chart/);
  assert.equal(message, '');
});
