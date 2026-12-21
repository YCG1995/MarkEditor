/* P1-E 文件树显示所有文件（含非 Markdown 资源）。 */
import { State, toast, saveSettings } from '../core.js';
import { refreshFileTree } from '../io.js';
import { cmd } from '../commands/registry.js';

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

export function registerSidebarFilesCommand() {
  const sidebar = cmd('sidebarAllFiles', '文件树：显示所有文件', '', toggleSidebarAllFiles);
  // 该动作已从视图菜单移除，也不再进入命令面板；保留导出函数供 API/高级调用。
  sidebar.palette = false;
  return sidebar;
}

export function bootstrapSidebarFiles() {
  return registerSidebarFilesCommand();
}
