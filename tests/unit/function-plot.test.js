import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileExpression, parseFunctionPlot, sampleFunctionPlot, functionPlotHtml, renderFunctionPlot,
} from '../../src/modules/components/function-plot.js';

const sample = () => JSON.stringify({
  title: '函数曲线',
  xAxis: { domain: [-6, 6], label: 'x' },
  yAxis: { label: 'y' },
  data: [
    { fn: 'sin(x)', label: 'sin(x)', color: '#0969da' },
    { fn: 'x^2/8-2', label: 'x^2/8-2', color: '#cf222e' },
  ],
});

test('function_plot：算术、幂、隐式乘法与函数调用', () => {
  assert.equal(compileExpression('1+2*3')(0), 7);
  assert.equal(compileExpression('2^3^2')(0), 512);
  assert.equal(compileExpression('-2^2')(0), -4);
  assert.equal(compileExpression('2x+1')(3), 7);
  assert.equal(compileExpression('(x+1)(x-1)')(3), 8);
  assert.equal(compileExpression('x(x+1)')(2), 6);
  assert.equal(compileExpression('2pi')(0), Math.PI * 2);
  assert.equal(compileExpression('sin(pi/2)')(0), 1);
  assert.equal(compileExpression('max(1, 2)')(0), 2);
  assert.equal(compileExpression('2**3')(0), 8);
});

test('function_plot：常量、嵌套函数与一元运算', () => {
  assert.equal(compileExpression('sqrt(9)+abs(-2)')(0), 5);
  assert.equal(compileExpression('log(e)')(0), 1);
  assert.equal(compileExpression('log10(100)')(0), 2);
  assert.equal(compileExpression('atan2(1,1)')(0), Math.PI / 4);
  assert.equal(compileExpression('sign(-3)')(0), -1);
  assert.equal(compileExpression('+x')(2), 2);
  assert.equal(compileExpression('1/0')(0), Infinity);
});

test('function_plot：表达式错误给出中文位置与原因', () => {
  assert.throws(() => compileExpression(''), /表达式为空/);
  assert.throws(() => compileExpression('x +'), /表达式不完整/);
  assert.throws(() => compileExpression('foo(x)'), /未知标识符/);
  assert.throws(() => compileExpression('sin'), /需要括号参数/);
  assert.throws(() => compileExpression('sin(x'), /缺少右括号/);
  assert.throws(() => compileExpression('sin(1,2)'), /需要 1 个参数/);
  assert.throws(() => compileExpression('max(1)'), /需要 2 个参数/);
  assert.throws(() => compileExpression('x @ 1'), /无法识别/);
  assert.throws(() => compileExpression('x)'), /多余的符号/);
});

test('function_plot：解析对象配置、根 fn 简写与默认值', () => {
  const model = parseFunctionPlot(sample());
  assert.equal(model.functions.length, 2);
  assert.equal(model.functions[0].label, 'sin(x)');
  assert.deepEqual(model.xDomain, [-6, 6]);
  assert.equal(model.yDomain, null);
  assert.equal(model.samples, 400);
  assert.equal(model.title, '函数曲线');
  assert.equal(model.xLabel, 'x');
  assert.equal(model.yLabel, 'y');
  assert.equal(model.grid, true);
  assert.equal(model.width, 640);

  const simple = parseFunctionPlot(JSON.stringify({ fn: 'x' }));
  assert.equal(simple.functions.length, 1);
  assert.equal(simple.functions[0].label, 'x');
});

test('function_plot：解析字符串函数、自定义颜色与关闭网格', () => {
  const model = parseFunctionPlot(JSON.stringify({
    data: ['x', { fn: 'sin(x)', label: '正弦', color: 'red' }, { fn: 'x', color: 'url(evil)' }],
    grid: false,
    samples: 80,
    width: 500,
    height: 300,
    title: { text: '对象标题' },
  }));
  assert.equal(model.functions[0].label, 'x');
  assert.equal(model.functions[1].label, '正弦');
  assert.equal(model.functions[1].color, 'red');
  assert.equal(model.functions[2].color, '');
  assert.equal(model.grid, false);
  assert.equal(model.samples, 80);
  assert.equal(model.width, 500);
  assert.equal(model.height, 300);
  assert.equal(model.title, '对象标题');
});

test('function_plot：采样与自动 y 范围', () => {
  const model = parseFunctionPlot(JSON.stringify({
    data: [{ fn: 'sin(x)' }],
    xAxis: { domain: [-Math.PI, Math.PI] },
    samples: 100,
  }));
  const sampled = sampleFunctionPlot(model);
  assert.equal(sampled.series.length, 1);
  assert.equal(sampled.series[0].length, 100);
  assert.ok(sampled.scale.min <= -1);
  assert.ok(sampled.scale.max >= 1);

  const parabola = sampleFunctionPlot(parseFunctionPlot(JSON.stringify({
    data: [{ fn: 'x^2' }], xAxis: { domain: [-3, 3] },
  })));
  assert.equal(parabola.scale.min, 0);
});

test('function_plot：显式 y 轴范围与常量 0', () => {
  const fixed = sampleFunctionPlot(parseFunctionPlot(JSON.stringify({
    data: [{ fn: 'x' }],
    yAxis: { domain: [-2, 2] },
  })));
  assert.ok(fixed.scale.min <= -2 && fixed.scale.max >= 2);
  const zero = sampleFunctionPlot(parseFunctionPlot(JSON.stringify({ data: [{ fn: '0' }] })));
  assert.ok(zero.scale.min < 0 && zero.scale.max > 0);
});

test('function_plot：全部无定义时抛错', () => {
  assert.throws(() => sampleFunctionPlot(parseFunctionPlot(JSON.stringify({
    data: [{ fn: 'sqrt(-1)' }],
  }))), /没有可绘制的数值/);
});

test('function_plot：配置非法时抛错', () => {
  assert.throws(() => parseFunctionPlot('{'), /JSON 解析失败/);
  assert.throws(() => parseFunctionPlot('[]'), /配置必须是对象/);
  assert.throws(() => parseFunctionPlot('{}'), /data 必须是数组/);
  assert.throws(() => parseFunctionPlot('{"data":[]}'), /非空数组/);
  assert.throws(() => parseFunctionPlot('{"data":[{}]}'), /fn 必须是非空字符串/);
  assert.throws(() => parseFunctionPlot('{"data":[1]}'), /fn 必须是非空字符串/);
  assert.throws(() => parseFunctionPlot('{"data":["x"],"xAxis":{"domain":[1]}}'), /必须是 \[min,max\]/);
  assert.throws(() => parseFunctionPlot('{"data":["x"],"xAxis":{"domain":[2,1]}}'), /min < max/);
  assert.throws(() => parseFunctionPlot('{"data":["x"],"xAxis":{"domain":["a",1]}}'), /有限数字/);
  assert.throws(() => parseFunctionPlot('{"data":["x"],"yAxis":{"domain":[0,0]}}'), /min < max/);
});

test('function_plot：HTML 包含标题、图例、曲线、网格与坐标轴', () => {
  const html = functionPlotHtml(sample(), { theme: 'github-light' });
  assert.match(html, /class="me-function-plot"/);
  assert.match(html, /data-function-count="2"/);
  assert.match(html, /data-function-points="400"/);
  assert.match(html, /函数曲线/);
  assert.match(html, /sin\(x\)/);
  assert.match(html, /x\^2\/8-2/);
  assert.equal((html.match(/class="me-function-series"/g) || []).length, 2);
  assert.match(html, /class="me-function-path"/);
  assert.match(html, /class="me-function-grid"/);
  assert.match(html, /clipPath/);
  assert.match(html, />x</);
  assert.match(html, />y</);
});

test('function_plot：暗色主题、低采样点显示圆点与转义', () => {
  const html = functionPlotHtml(JSON.stringify({
    title: '<曲线>',
    data: [{ fn: 'sin(x)', label: '<正弦>', color: '#58a6ff' }],
    samples: 20,
  }), { theme: 'github-dark' });
  assert.match(html, /#0d1117/);
  assert.match(html, /&lt;曲线&gt;/);
  assert.match(html, /&lt;正弦&gt;/);
  assert.match(html, /<circle/);
  assert.match(html, /#58a6ff/);
  assert.doesNotMatch(html, /<script>/);
});

test('function_plot：高采样点不画圆点、关闭网格', () => {
  const html = functionPlotHtml(JSON.stringify({
    data: [{ fn: 'x' }],
    samples: 200,
    grid: false,
  }));
  assert.doesNotMatch(html, /<circle/);
  assert.doesNotMatch(html, /class="me-function-grid"><path/);
});

test('function_plot：空输入、坏数字与意外符号', () => {
  assert.throws(() => compileExpression(null), /表达式为空/);
  assert.throws(() => compileExpression('.'), /数字格式错误/);
  assert.throws(() => compileExpression('x + )'), /意外的符号/);
  assert.throws(() => parseFunctionPlot(null), /JSON 解析失败/);
});

test('function_plot：无定义点断线、陡跳与正值域不画零线', () => {
  const sqrtLine = functionPlotHtml(JSON.stringify({
    data: [{ fn: 'sqrt(x)' }],
    xAxis: { domain: [-2, 2] },
    samples: 60,
  }));
  assert.match(sqrtLine, /class="me-function-path"/);
  const tangent = functionPlotHtml(JSON.stringify({
    data: [{ fn: 'tan(x)' }],
    xAxis: { domain: [-2, 2] },
    samples: 60,
  }));
  assert.match(tangent, /class="me-function-path"/);
  const positive = functionPlotHtml(JSON.stringify({
    data: [{ fn: 'x' }],
    yAxis: { domain: [1, 2] },
  }));
  assert.doesNotMatch(positive, /opacity=".85"/);
});

test('function_plot：采样时编译函数异常被跳过', () => {
  const model = parseFunctionPlot(JSON.stringify({ data: [{ fn: 'x' }] }));
  model.functions[0].compiled = () => { throw new Error('boom'); };
  assert.throws(() => sampleFunctionPlot(model), /没有可绘制的数值/);
});

test('function_plot：无上下文 render 返回 HTML', () => {
  const html = renderFunctionPlot(sample());
  assert.match(html, /me-function-plot/);
});

test('function_plot：renderFunctionPlot 返回 HTML 并清理提示', () => {
  let message = '渲染中';
  const html = renderFunctionPlot(sample(), null, { theme: 'github-light', message: text => { message = text; } });
  assert.match(html, /me-function-plot/);
  assert.equal(message, '');
});
