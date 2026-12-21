/* P1 插件化第二批 A 组：列表折叠、书签、光标历史、文本转换与 Markdown 检查。
   本文件保留原公开导出与启动/事件顺序，具体实现拆分在 features/* 模块中。 */
import { Cmds, setCmdMap } from './commands/registry.js';
import { parseHot } from './commands/keyboard.js';
import { on } from './events.js';
import { collapseAllLists, ensureListCollapseControls, toggleListCollapse, registerListCollapseCommands, bindListCollapseEvents } from './features/list-collapse.js';
import { applyBookmarkMarks, clearBookmarks, nextBookmark, openBookmarkList, renderBookmarkList, toggleBookmark, registerBookmarkCommands, initBookmarkModal } from './features/bookmarks.js';
import { navBack, navForward, resetCursorHistory, noteCursor, registerNavigationCommands, bindNavigationEvents } from './features/navigation.js';
import { transformTextSelection, registerTextTransformCommands } from './features/text-transform.js';
import { fixLintAll, fixLintIssue, openMarkdownLint, refreshMarkdownLint, registerLintCommands, initLint } from './features/lint.js';

export * from './text-transform.js';
export { lintMarkdown, lintSummary, fixMarkdown, isLintFixable } from './markdown-lint.js';
export {
  collapseAllLists, ensureListCollapseControls, toggleListCollapse,
  applyBookmarkMarks, clearBookmarks, nextBookmark, openBookmarkList, renderBookmarkList, toggleBookmark,
  navBack, navForward, resetCursorHistory,
  transformTextSelection,
  fixLintAll, fixLintIssue, openMarkdownLint, refreshMarkdownLint,
};

export function bootstrapP1() {
  // 命令顺序与历史基线一致：列表折叠 → 书签 → 光标历史 → 文本转换 → Markdown 检查。
  registerListCollapseCommands();
  registerBookmarkCommands();
  registerNavigationCommands();
  registerTextTransformCommands();
  registerLintCommands();
  for (const c of Cmds) if (c._hot == null) c._hot = parseHot(c.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));

  initBookmarkModal();
  initLint();
  ensureListCollapseControls();
  applyBookmarkMarks();
  bindListCollapseEvents();
  bindNavigationEvents();

  on('view:refresh', () => { ensureListCollapseControls(); applyBookmarkMarks(); });
  on('load:after-structure', () => setTimeout(() => { ensureListCollapseControls(); applyBookmarkMarks(); }, 0));
  on('load:after', d => {
    if (d && d.silent) return;
    resetCursorHistory();
    setTimeout(() => {
      ensureListCollapseControls();
      applyBookmarkMarks();
      noteCursor(true);
    }, 40);
  });
  document.addEventListener('me:doc-status', () => { ensureListCollapseControls(); applyBookmarkMarks(); });
}
