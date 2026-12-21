/* commands.js — 命令模块门面：保留既有导出集合与 bootstrap_commands()，实现拆分到 ./commands/*。 */
export * from './commands/find.js';
export * from './commands/image-codec.js';
export * from './commands/settings.js';
export * from './commands/outline.js';
export { headingPlainText } from './heading-text.js';
export { canonicalBlockRanges, visibleCanonicalBookmark, selectionViewportY, textareaCaretY } from './geometry.js';
export { openVersionHistory, closeVersionHistory, refreshVersionList, createSnapshotNow, previewVersion, restoreVersion, deleteVersionById, clearVersionHistory, bindVersionUi } from './commands/version-ui.js';
export { Cmds, cmd, hotLabel, CmdMap, unregisterCmd } from './commands/registry.js';
export { setTheme } from './commands/settings.js';
export * from './commands/search.js';
export * from './commands/menus.js';
export { setBlockType, WRAP_PAIRS, doWrap, wrapTextarea, wrapTextareaSel, setBlockTypeSource } from './commands/format.js';
export { insertNewBlock, insertCodeblock, insertMath, insertMermaid, insertMarkmap, insertWavedrom, insertChart, insertFunctionPlot, insertHr, insertToc, insertDate } from './commands/insert.js';
export { parseHot, matchHotkey, markUndoKeyHandled, globalKeydown, closeAllPopups } from './commands/keyboard.js';
export { toggleSidebar, restoreCanonicalMarkers, healMarkerNode, placeCanonicalMarkers, toggleSource, toggleFocus, toggleTypewriter, configuredPrint, toggleSpellcheck, syncModeButtons, setZoom, PAGE_WIDTHS, setPageWidth, toggleHeadingNumber, setHeadingStartLevel } from './commands/view.js';
export { fillAboutModal, toggleFullscreen, openAppWindow, showInstallGuide, installNativeApp, exportLocalBackup, importLocalBackup, bootstrap_commands } from './commands/app.js';