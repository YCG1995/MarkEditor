/* P1-E 渲染态静态 Markdown 标记显示：同步视图状态、设置与 body 类。 */
import { State, toast, saveSettings } from '../core.js';
import { cmd } from '../commands/registry.js';

export function applyStaticMarkers(on) {
  State.view.staticMarkers = !!on;
  if (State.settings.markdown) State.settings.markdown.staticMarkers = !!on;
  document.body.classList.toggle('me-show-markers', !!on);
}

export function setStaticMarkers(on) {
  const value = !!on;
  applyStaticMarkers(value);
  saveSettings();
  toast(value ? '已显示 Markdown 标记' : '已隐藏 Markdown 标记');
  return value;
}

export function toggleStaticMarkers() {
  return setStaticMarkers(!State.view.staticMarkers);
}

export function registerStaticMarkerCommands() {
  return cmd('staticMarkers', '显示 Markdown 标记', '', toggleStaticMarkers);
}

export function initStaticMarkers() {
  applyStaticMarkers(!!(State.settings.markdown && State.settings.markdown.staticMarkers));
}

export function bootstrapStaticMarkers() {
  initStaticMarkers();
  return registerStaticMarkerCommands();
}
