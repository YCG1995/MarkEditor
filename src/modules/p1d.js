/* P1-D 资源管理器：扫描当前文档的图片引用与 assets 目录，列出未引用/缺失资源。
   本文件保留原公开导出与初始化顺序，扫描与弹窗拆分为 features/resource-*。 */
import { Cmds, setCmdMap } from './commands/registry.js';
import { buildMenus } from './commands/menus.js';
import { assetParts, extractImageRefs, scanResources } from './features/resource-scan.js';
import { openResourceManager, renderResourceManager, registerResourceManagerCommands } from './features/resource-manager.js';

export { extractImageRefs, assetParts, scanResources, openResourceManager, renderResourceManager };

export function bootstrapP1D() {
  registerResourceManagerCommands();
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  buildMenus();
}
