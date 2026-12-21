/* io.js — 文件 IO/导出门面：保留既有导出集合与自动保存/草稿/工作区/图片/版本/回收站子模块。 */
export * from './io/encoding.js';
export * from './io/autosave.js';
export * from './io/drafts.js';
export * from './io/workspace.js';
export { releaseImageUrls, resolveRelativeImages, resolveRelativeFile, relativePathParts, documentAssetRoot } from './io/images.js';
export { fileInput, switchSidebarPane, fileNew, loadWelcome, setWelcomeDoc, fileOpen, fileOpenFile } from './io/file-open.js';
export { resolveSaveHandle, fileSave } from './io/file-save.js';
export { imgInput, bootstrapFileInputs, pickImage } from './io/image-input.js';
export { embedImagesBase64, exportDocx, exportWord, exportHtml, dedupExportImages, restoreExportImages, buildEditableHtml, exportEditableHtml } from './io/file-export.js';

/* 兼容旧调用点：导出实现拆到子模块后，io.js 继续对外暴露原有符号。 */
export { download, cleanInlineHtml } from './export/shared.js';
export { CALLOUT_COLORS, WC, applyWordImageSize } from './export/shared.js';
export { buildExportBody, buildExportHtml, buildNoscriptFallback, exportDocCss, sanitizeExportHtml, SANITIZE_TAGS, SANITIZE_EVENTS } from './export/html.js';
export { buildWordHtml, wInline, wordParagraphHtml, emitWordBlock, buildWordBody, captureWordExportState, restoreWordExportState } from './export/word.js';
export { snapshotVersion, currentDocKey, currentDocName, forgetSnapshotClock } from './io/version-snapshots.js';
export { putVersion, getVersion, listVersions, latestVersion, clearVersions, pruneVersions, openVersionDb, resetVersionDb } from './version-history.js';

/* ============================================================
   文件 IO · 导出 · 自动保存
   ============================================================ */
/* 编码、换行、自动保存、草稿、工作区、图片、版本快照、回收站与文件打开/保存/导出均已拆分到 ./io/*。 */