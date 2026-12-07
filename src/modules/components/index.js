/* 内置组件安装：把 markmap / wavedrom / chart / function_plot 注册进通用围栏渲染器。
   这些是编辑器自带的轻量实现，不依赖第三方运行时；第三方插件仍可通过
   ME.registerFenceRenderer 注册自己的语言。 */
import { registerFenceRenderer, hasFenceRenderer } from '../plugins/fence-registry.js';
import { renderMarkmap } from './markmap.js';
import { renderWavedrom } from './wavedrom.js';
import { renderChart } from './chart.js';
import { renderFunctionPlot } from './function-plot.js';

const BUILTINS = [
  ['markmap', renderMarkmap, 'Markmap 思维导图'],
  ['wavedrom', renderWavedrom, 'Wavedrom 数字时序图'],
  ['chart', renderChart, 'Chart 图表'],
  ['function_plot', renderFunctionPlot, '函数图'],
];
let installed = false;

export function installBuiltinComponents() {
  if (installed && BUILTINS.every(([lang]) => hasFenceRenderer(lang))) return false;
  for (const [lang, render, title] of BUILTINS) {
    if (!hasFenceRenderer(lang)) {
      registerFenceRenderer(lang, render, { title, source: 'builtin' });
    }
  }
  installed = true;
  return true;
}

export function resetBuiltinComponentsForTest() {
  installed = false;
}

export { renderMarkmap, markmapHtml, parseMarkmap, layoutMarkmap } from './markmap.js';
export { renderWavedrom, wavedromHtml, parseWavedrom } from './wavedrom.js';
export { renderChart, chartHtml, parseChart } from './chart.js';
export { renderFunctionPlot, functionPlotHtml, parseFunctionPlot, sampleFunctionPlot, compileExpression } from './function-plot.js';
