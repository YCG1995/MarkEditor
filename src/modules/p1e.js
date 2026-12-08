/* P1-E：侧栏显示非 Markdown 资源 + 渲染态静态 Markdown 标记。 */
import { State, toast, saveSettings } from './core.js';
import { refreshFileTree } from './io.js';
import { cmd, buildMenus, parseHot } from './commands.js';
import { Cmds, setCmdMap } from './commands/registry.js';

function sidebarSettings() {
  if (!State.settings.sidebar) State.settings.sidebar = { allFiles: false };
  return State.settings.sidebar;
}

export function setSidebarAllFiles(on) {
  const value = !!on;
  sidebarSettings().allFiles = value;
  saveSettings();
  if (State.workspaceRoot) refreshFileTree();
  toast(value ? '文件树已显示所有文件' : '文件树仅显示 Markdown');
  return value;
}

export function toggleSidebarAllFiles() {
  return setSidebarAllFiles(!sidebarSettings().allFiles);
}

function applyStaticMarkers(on) {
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

export function bootstrapP1E() {
  applyStaticMarkers(!!(State.settings.markdown && State.settings.markdown.staticMarkers));
  const sidebar = cmd('sidebarAllFiles', '文件树：显示所有文件', '', toggleSidebarAllFiles);
  // 该动作已从视图菜单移除，也不再进入命令面板；保留导出函数供 API/高级调用。
  sidebar.palette = false;
  const markers = cmd('staticMarkers', '显示 Markdown 标记', '', toggleStaticMarkers);
  sidebar._hot = parseHot(sidebar.hot);
  markers._hot = parseHot(markers.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  buildMenus();
}
