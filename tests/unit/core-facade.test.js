// core 门面契约：保留全部既有导出名，且实时绑定经由 core/index.js 的 re-export 链保持生效。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const core = await import('../../src/modules/core.js');

const EXPECTED_EXPORTS = [
  '$', '$$', 'APP_RELEASE', 'APP_REPO', 'APP_SITE', 'APP_VERSION', 'DEBUG', 'DEFAULT_SETTINGS', 'EMPTY_IMAGE_SRC',
  'RecentStore', 'State', 'applyAppearance', 'bindPersistedMd', 'bootstrap_core', 'commitSaveSeq', 'confirmDiscard',
  'countWords', 'debounce', 'editor', 'editorHost', 'ensureHandlePermission', 'escapeAttr', 'escapeHtml',
  'findRecentHandle', 'getRecent', 'hasUnresolvedImages', 'idbDraftClear', 'idbDraftGet', 'idbDraftPut',
  'imagePreviewSrc', 'isMac', 'isUnresolvedImageWrap', 'loadSettings', 'log', 'lsGet', 'lsRemove', 'lsSet',
  'markDirty', 'markSaved', 'markSavedContent', 'nextSaveSeq', 'openRecentDb', 'paper', 'paperScroll', 'persistedMd',
  'recentAll', 'recentDelete', 'recentPut', 'recordRecent', 'safeHref', 'saveSeqStillCurrent', 'saveSettings',
  'setEditorRoot', 'sourceArea', 'toast', 'uid', 'unescapeHtml', 'updateFileStatus', 'warnLog', 'withSaveLock',
].sort();

test('core.js 门面导出名集合与重构前一致', () => {
  assert.deepEqual(Object.keys(core).sort(), EXPECTED_EXPORTS);
});

test('core.js 门面的 editor 实时绑定对下游消费者可见', async () => {
  const coreUrl = new URL('../../src/modules/core.js', import.meta.url).href;
  const consumerUrl = `data:text/javascript,${encodeURIComponent(
    `import { editor } from ${JSON.stringify(coreUrl)}; export const readEditor = () => editor;`,
  )}`;
  const consumer = await import(consumerUrl);
  const original = core.editor;
  const next = { id: 'editor-next' };
  try {
    assert.equal(consumer.readEditor(), original);
    core.setEditorRoot(next);
    assert.equal(core.editor, next);
    assert.equal(consumer.readEditor(), next);
  } finally {
    core.setEditorRoot(original);
  }
});