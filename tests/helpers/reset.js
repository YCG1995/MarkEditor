/* tests/helpers/reset.js — 原子用例前清理 State、localStorage、IndexedDB、弹窗、焦点与选区。 */
(function (global) {
  'use strict';
  const NS = global.METest = global.Metest || {};

  const POPUP_SELECTORS = [
    '.modal-mask.show', '.menu-root.open', '#findbar.show', '#sel-toolbar.show',
    '#ctx-menu.show', '#tab-ctx-menu.show', '#file-ctx-menu.show', '#find-replace-bar.show',
  ];
  const KNOWN_DBS = ['markeditor-history', 'markeditor-trash', 'markeditor-versions'];

  function deleteDb(win, name) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      try {
        const req = win.indexedDB.deleteDatabase(name);
        req.onsuccess = done;
        req.onerror = done;
        req.onblocked = done;
      } catch (e) { done(); }
      setTimeout(done, 800);
    });
  }
  async function clearIndexedDb(win) {
    if (!win.indexedDB) return;
    let names = KNOWN_DBS.slice();
    try {
      if (typeof win.indexedDB.databases === 'function') {
        const list = await win.indexedDB.databases();
        for (const item of list || []) if (item && item.name) names.push(item.name);
      }
    } catch (e) {}
    names = Array.from(new Set(names));
    await Promise.all(names.map((n) => deleteDb(win, n)));
  }

  function closePopups(win, doc) {
    try { if (win.ME && typeof win.ME.closeAllPopups === 'function') win.ME.closeAllPopups(); } catch (e) {}
    for (const sel of POPUP_SELECTORS) {
      try { doc.querySelectorAll(sel).forEach((el) => el.classList.remove('show')); } catch (e) {}
    }
    try { doc.querySelectorAll('.menu-root.open,.mi-sub.open').forEach((el) => el.classList.remove('open')); } catch (e) {}
    try {
      const toast = doc.querySelector('#toast-wrap');
      if (toast) toast.innerHTML = '';
    } catch (e) {}
  }

  function resetState(win) {
    const S = win.ME && win.ME.State;
    if (!S) return;
    S.composing = false;
    S.pending = null;
    S.activeBlock = null;
    S.lastCaret = null;
    S.editingMath = null;
    S.editingImg = null;
    S.sourceMode = false;
    S.focusMode = false;
    S.typewriter = false;
    S.dirty = false;
    S.filename = 'untitled.md';
    S.currentPath = '';
    S.fileHandle = null;
    S.dirHandle = null;
    S.workspaceRoot = null;
    S.workspaceWritable = false;
    S.autoSaveTimer = null;
    S.autosavePaused = false;
    S.cellClipboard = null;
    S.imageClipboard = '';
    if (S.view) {
      S.view.readOnly = false;
      S.view.noImage = false;
      S.view.blur = false;
      S.view.rightOutline = false;
    }
    if (S.expandedDirs && S.expandedDirs.clear) S.expandedDirs.clear();
    if (S.outlineCollapsed && S.outlineCollapsed.clear) S.outlineCollapsed.clear();
  }

  async function resetApp(win, doc, options) {
    options = options || {};
    const dom = NS.dom || {};
    closePopups(win, doc);
    try { dom.blurActive && dom.blurActive(doc); } catch (e) {}
    try { dom.clearSelection && dom.clearSelection(win); } catch (e) {}
    if (options.plugins) {
      try { if (win.ME_TEST && win.ME_TEST.resetPluginsForTest) win.ME_TEST.resetPluginsForTest(); } catch (e) {}
    }
    if (options.localStorage !== false) {
      try { win.localStorage.clear(); } catch (e) {}
      try { win.sessionStorage.clear(); } catch (e) {}
    }
    if (options.indexedDb !== false) {
      try { if (win.ME_TEST && win.ME_TEST.resetVersionDb) win.ME_TEST.resetVersionDb(); } catch (e) {}
      try {
        const recent = win.ME_DEBUG && win.ME_DEBUG.RecentStore;
        if (recent && recent.db && recent.db.close) recent.db.close();
      } catch (e) {}
      await clearIndexedDb(win);
    }
    resetState(win);
    if (options.loadMarkdown !== false && win.ME && typeof win.ME.loadMarkdown === 'function') {
      try {
        win.ME.loadMarkdown(options.markdown || '');
        if (typeof win.ME.markSaved === 'function') win.ME.markSaved(options.markdown || '');
        if (typeof win.ME.updateStatus === 'function') win.ME.updateStatus();
      } catch (e) {}
    }
    try { dom.clearSelection && dom.clearSelection(win); } catch (e) {}
    if (options.settle !== false) await (dom.sleep ? dom.sleep(40) : new Promise((r) => setTimeout(r, 40)));
    closePopups(win, doc);
  }

  NS.resetState = resetState;
  NS.resetApp = resetApp;
  NS.clearIndexedDb = clearIndexedDb;
})(typeof window !== 'undefined' ? window : globalThis);