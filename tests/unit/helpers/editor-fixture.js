/* tests/unit/helpers/editor-fixture.js — 通过工厂函数创建/重建编辑器 State 夹具。 */
export function createState(overrides = {}) {
  const base = {
    composing: false, pending: null, activeBlock: null, lastCaret: null,
    handledEnterInBeforeInput: false, editingMath: null, editingImg: null,
    theme: 'github-light', zoom: 1, filename: 'untitled.md',
    tabSize: 4, lineNumbers: true,
    sourceMode: false, focusMode: false, typewriter: false,
    view: { readOnly: false, noImage: false, blur: false, rightOutline: false, rightTab: 'headings' },
    pageWidthPx: null, savedTimer: null, pageWidth: 'standard',
    hn: { enabled: false, startLevel: 1 },
    dirty: false, rev: 0, lastSavedMd: null, draftErrorShown: false,
    imageUrls: new Set(), imageUrlCache: new Map(),
    saveSeq: 0, saveCompletedSeq: 0, referenceDefinitions: [],
    workspaceRoot: null, dirHandle: null, fileHandle: null, currentPath: '',
    expandedDirs: new Set(), workspaceWritable: false, workspaceFiles: [],
    workspaceIndexTruncated: false, imageClipboard: '', cellClipboard: null,
    spellcheck: false, outlineMaxLevel: 6, outlineCollapsed: new Set(),
    outlineDefaultCollapsed: null, _serCache: null, _serDirty: true,
    _astSource: null, _astExport: false, _astEngine: false,
    autoSaveTimer: null, autosavePaused: false, lastSavedMtime: 0, lastAutoSaveAt: 0,
    eol: 'lf', encoding: 'utf-8',
    settings: {
      image: { mode: 'copy', directory: 'assets', path: 'relative' },
      markdown: { emoji: true, autoDraft: true, autoSave: true, staticMarkers: false, eol: 'lf' },
      sidebar: { allFiles: false, order: {} },
      appearance: { fontSize: 16, lineHeight: 1.7, fontFamily: '', pageWidth: null },
      export: { paper: 'A4', orientation: 'portrait', fontSize: 10.5, imageWidth: 100, margin: 64, frontMatter: false, header: '', footer: '' },
      plugins: {},
    },
  };
  const out = Object.assign(base, overrides);
  if (overrides.view) out.view = Object.assign({ readOnly: false, noImage: false, blur: false, rightOutline: false, rightTab: 'headings' }, overrides.view);
  if (overrides.settings) {
    out.settings = Object.assign({}, base.settings);
    for (const [k, v] of Object.entries(overrides.settings)) {
      out.settings[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? Object.assign({}, base.settings[k], v) : v;
    }
  }
  return out;
}

/* 对已导入模块的全局 State 对象做工厂式重建，避免重引用 ES module 缓存。 */
export function resetStateObject(State, overrides = {}) {
  const fresh = createState(overrides);
  for (const key of Object.keys(State)) {
    if (!(key in fresh)) delete State[key];
  }
  Object.assign(State, fresh);
  return State;
}