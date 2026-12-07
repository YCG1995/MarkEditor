/* 内置组件安装：把 markmap / wavedrom 注册进通用围栏渲染器。
   这些是编辑器自带的轻量实现，不依赖第三方运行时；第三方插件仍可通过
   ME.registerFenceRenderer 注册自己的语言。 */
import { registerFenceRenderer, hasFenceRenderer } from '../plugins/fence-registry.js';
import { renderMarkmap } from './markmap.js';
import { renderWavedrom } from './wavedrom.js';

let installed = false;

export function installBuiltinComponents() {
  if (installed && hasFenceRenderer('markmap') && hasFenceRenderer('wavedrom')) return false;
  if (!hasFenceRenderer('markmap')) {
    registerFenceRenderer('markmap', renderMarkmap, { title: 'Markmap 思维导图', source: 'builtin' });
  }
  if (!hasFenceRenderer('wavedrom')) {
    registerFenceRenderer('wavedrom', renderWavedrom, { title: 'Wavedrom 数字时序图', source: 'builtin' });
  }
  installed = true;
  return true;
}

export function resetBuiltinComponentsForTest() {
  installed = false;
}

export { renderMarkmap, markmapHtml, parseMarkmap, layoutMarkmap } from './markmap.js';
export { renderWavedrom, wavedromHtml, parseWavedrom } from './wavedrom.js';
