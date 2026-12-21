/* P1-B 插件化第二批 B 组：表格增强（过滤/排序/分页）与图片 Alt+滚轮缩放。
   本文件保留原公开导出与命令注册顺序，功能实现在 features/* 中。 */
import { Cmds, setCmdMap } from './commands/registry.js';
import { parseHot } from './commands/keyboard.js';
import { openTableEnhance, closeTableEnhance, tableEnhance, bindTableContextMenu, registerTableEnhanceCommands } from './features/table-enhance.js';
import { bindImageResize } from './features/image-resize.js';

export * from './table-data.js';
export { openTableEnhance, closeTableEnhance, tableEnhance };

export function bootstrapP1B() {
  registerTableEnhanceCommands();
  for (const c of Cmds) if (c._hot == null) c._hot = parseHot(c.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  bindTableContextMenu();
  bindImageResize();
}
