/* P1-E：侧栏显示非 Markdown 资源 + 渲染态静态 Markdown 标记。
   本文件保留原公开导出与命令注册顺序，实现拆分为 static-markers / sidebar-files。 */
import { Cmds, setCmdMap } from './commands/registry.js';
import { parseHot } from './commands/keyboard.js';
import { buildMenus } from './commands/menus.js';
import { setStaticMarkers, toggleStaticMarkers, initStaticMarkers, registerStaticMarkerCommands } from './features/static-markers.js';
import { setSidebarAllFiles, toggleSidebarAllFiles, registerSidebarFilesCommand } from './features/sidebar-files.js';

export { setSidebarAllFiles, setStaticMarkers, toggleSidebarAllFiles, toggleStaticMarkers };

export function bootstrapP1E() {
  initStaticMarkers();
  const sidebar = registerSidebarFilesCommand();
  const markers = registerStaticMarkerCommands();
  sidebar._hot = parseHot(sidebar.hot);
  markers._hot = parseHot(markers.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  buildMenus();
}
