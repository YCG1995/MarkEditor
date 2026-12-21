/* P0 插件化第一批：阅读视图、右侧大纲、折叠、模板、斜杠命令与快速动作。
   本文件保留原公开导出与启动顺序，具体功能拆分在 features/* 模块中。 */
import { debounce, paperScroll } from './core.js';
import { Cmds, setCmdMap } from './commands/registry.js';
import { on } from './events.js';
import { formatCjkSpacing } from './cjk-format.js';
export { formatCjkSpacing } from './cjk-format.js';
import {
  formatDocument, applyViewPrefs, toggleReadOnly, toggleNoImage, toggleBlur, toggleRightOutline,
  setPageWidthPx, registerReadingViewBaseCommands, registerReadingViewToggleCommands,
  bindReadingViewEvents, syncImageAlt, syncViewButtons, syncWidthSlider,
} from './features/reading-view.js';
import {
  refreshRightOutline, ensureRightOutline, ensureCollapseControls, scheduleCollapseControls,
  toggleImageCollapse, toggleTableCollapse, collapseAllBlocks, registerOutlineCommands, bindOutlineEvents,
} from './features/outline.js';
import { renderTemplateList, openTemplateModal, applyTemplate, saveCurrentTemplate, registerTemplateCommands, initTemplates } from './features/templates.js';
import { applyHotkeyOverrides, setCommandHotkey, resetCommandHotkey, openHotkeyModal, registerHotkeyCommands, initHotkeys } from './features/hotkeys.js';
import { registerActionDockCommands, initActionDock } from './features/action-dock.js';

export {
  formatDocument, applyViewPrefs, toggleReadOnly, toggleNoImage, toggleBlur, toggleRightOutline, setPageWidthPx,
  refreshRightOutline, ensureCollapseControls, toggleImageCollapse, toggleTableCollapse, collapseAllBlocks,
  renderTemplateList, openTemplateModal, applyTemplate, saveCurrentTemplate,
  applyHotkeyOverrides, setCommandHotkey, resetCommandHotkey, openHotkeyModal,
};

export function bootstrapP0() {
  // 命令注册顺序必须与历史基线一致：mdPadding → templateNew/Save → 视图开关 → 折叠 → 快捷键 → actionDock。
  registerReadingViewBaseCommands();
  registerTemplateCommands();
  registerReadingViewToggleCommands();
  registerOutlineCommands();
  registerHotkeyCommands();
  registerActionDockCommands();
  applyHotkeyOverrides();
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));

  ensureRightOutline(() => toggleRightOutline(false));
  initTemplates();
  initActionDock();
  applyViewPrefs();
  bindReadingViewEvents();
  bindOutlineEvents();

  on('view:refresh', () => { scheduleCollapseControls(); syncImageAlt(); refreshRightOutline(); syncViewButtons(); syncWidthSlider(); });
  on('load:after-structure', () => { setTimeout(() => { applyViewPrefs(); scheduleCollapseControls(); refreshRightOutline(); syncWidthSlider(); }, 0); });
  document.addEventListener('me:doc-status', () => { applyViewPrefs(); scheduleCollapseControls(); refreshRightOutline(); syncWidthSlider(); });
  paperScroll.addEventListener('scroll', debounce(refreshRightOutline, 180));
  window.addEventListener('resize', debounce(() => { refreshRightOutline(); syncWidthSlider(); }, 160));
}
