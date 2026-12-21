/* P1-G：快速修改、文字样式、右键菜单扩展入口。
   本文件保留原公开导出（含纯逻辑重导出），UI 接线委托 features/easy-modify-ui。 */
export { registerContextMenuItem, unregisterContextMenuItem, listContextMenuItems, getContextMenuItem, registerMenuPlugin, unregisterMenuPlugin, listMenuPlugins } from './menu-registry.js';
export { changeHeadingLevels, addFenceLanguage, replaceFenceLanguage, unwrapBlockMarkdown, headingPathAt, headingCount } from './easy-modify.js';
export { stylizeInlineMarkdown, textStyleLabel, TEXT_STYLE_OPS } from './text-stylize.js';
export {
  easyHeadingUp, easyHeadingDown, easyFillFenceLanguage, easyReplaceFenceLanguage, easyUnwrapBlock,
  easyCopyPath, openEasyModify, stylizeSelection, bootstrapP1G,
} from './features/easy-modify-ui.js';
