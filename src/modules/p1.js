/* P1 插件化第二批 A 组：列表折叠、书签、光标历史、文本转换与 Markdown 检查。
   视图与导航功能只操作 DOM 视图层；文本转换只改可见文本，不改变 Markdown 结构。 */
import { $, $$, State, editor, editorHost, sourceArea, toast, markDirty, lsGet, lsSet, escapeHtml } from './core.js';
import { Cmds, CmdMap, setCmdMap } from './commands/registry.js';
import { cmd, parseHot } from './commands.js';
import { activeBlock, isTextBlock, getCaret, setCaret, rerenderBlock, focusBlock, editableRoot, cellRender, invalidateTextNodes, ensureColResizer, rerenderCode, scheduleMutate, offsetFromCaret } from './caret.js';
import { activeCell } from './table-dom.js';
import { nodeToMd, topBlocks, serialize } from './serialize.js';
import { commitHistory } from './history.js';
import { saveDraft } from './io/drafts.js';
import { on } from './events.js';
import { copyText } from './line-type.js';
import { TEXT_TRANSFORMS, transformText } from './text-transform.js';
import { lintMarkdown, lintSummary, fixMarkdown, isLintFixable } from './markdown-lint.js';
import { loadMarkdown } from './parser.js';

export * from './text-transform.js';
export { lintMarkdown, lintSummary, fixMarkdown, isLintFixable } from './markdown-lint.js';

const LIST_KEY = 'me-p1-collapsed-lists';
const BOOKMARK_KEY = 'me-p1-bookmarks';
const MAX_BOOKMARK_DOCS = 60;
const MAX_BOOKMARKS = 100;
const MAX_CURSOR_STEPS = 80;

function docKey() {
  return State.currentPath || State.filename || 'untitled';
}

function activeTopBlock() {
  let b = activeBlock();
  if (!b) return null;
  while (b && b.parentElement !== editor) b = b.parentElement;
  return b && b.parentElement === editor ? b : null;
}

function blockText(b) {
  try { return nodeToMd(b).replace(/\n+/g, ' ').trim(); } catch (e) { return ''; }
}

function blockLabel(b) {
  if (!b) return '块';
  if (b.dataset.type === 'heading') {
    const c = $('.block-content', b);
    return (c ? c.textContent : blockText(b)).replace(/^#+\s*/, '').trim() || '未命名标题';
  }
  const text = blockText(b).replace(/^[#>\-*+\d.)\s\[\]xX]+/, '').trim();
  return text.slice(0, 42) || (b.dataset.type || '块');
}

function flash(el) {
  if (!el) return;
  el.classList.remove('p0-flash');
  void el.offsetWidth;
  el.classList.add('p0-flash');
  setTimeout(() => el.classList.remove('p0-flash'), 1200);
}

function loadJson(key, fallback) {
  try {
    const value = JSON.parse(lsGet(key) || 'null');
    return value && typeof value === 'object' ? value : fallback;
  } catch (e) { return fallback; }
}

function saveJson(key, value) {
  try { lsSet(key, JSON.stringify(value)); } catch (e) {}
}

/* ---------- 列表折叠 ---------- */
function listState() {
  const raw = loadJson(LIST_KEY, {});
  return raw && !Array.isArray(raw) ? raw : {};
}
function listKey(item) {
  return docKey() + '|' + (+item.dataset.indent || 0) + '|' + blockText(item).slice(0, 80);
}
function listChildren(item, all, index) {
  const base = +item.dataset.indent || 0;
  const out = [];
  for (let i = index + 1; i < all.length; i++) {
    const b = all[i];
    if (b.dataset.type !== 'list') break;
    if ((+b.dataset.indent || 0) <= base) break;
    out.push(b);
  }
  return out;
}
function recomputeListVisibility() {
  const all = topBlocks();
  const stack = [];
  all.forEach(b => {
    if (b.dataset.type !== 'list') { stack.length = 0; b.classList.remove('p1-list-hidden'); return; }
    const indent = +b.dataset.indent || 0;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const hidden = stack.some(x => x.collapsed);
    b.classList.toggle('p1-list-hidden', hidden);
    if (b.dataset.p1ListCollapsed === '1') stack.push({ indent, collapsed: true });
  });
}
function listButtons() {
  const all = topBlocks();
  const indexOf = new Map(all.map((b, i) => [b, i]));
  const saved = listState()[docKey()] || {};
  all.forEach(b => {
    if (b.dataset.type !== 'list') return;
    const children = listChildren(b, all, indexOf.get(b));
    const old = $('.list-fold', b);
    if (!children.length) { if (old) old.remove(); b.dataset.p1HasChildren = '0'; return; }
    b.dataset.p1HasChildren = '1';
    let btn = old;
    if (!btn) {
      btn = document.createElement('span');
      btn.className = 'list-fold p1-ui';
      btn.contentEditable = 'false';
      btn.setAttribute('role', 'button');
      btn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); toggleListCollapse(b); });
      b.insertBefore(btn, b.firstChild);
    }
    const key = listKey(b);
    if (saved[key] === true) b.dataset.p1ListCollapsed = '1';
    else if (saved[key] === false) delete b.dataset.p1ListCollapsed;
    const collapsed = b.dataset.p1ListCollapsed === '1';
    btn.textContent = collapsed ? '▸' : '▾';
    btn.title = collapsed ? '展开子列表' : '折叠子列表';
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });
  recomputeListVisibility();
}
export function ensureListCollapseControls() {
  listButtons();
}
function persistListState(item, collapsed) {
  const all = listState();
  const key = listKey(item);
  const doc = all[docKey()] || (all[docKey()] = {});
  if (collapsed) doc[key] = true; else doc[key] = false;
  // 限制单文档状态量，避免超长列表把 localStorage 撑爆。
  const keys = Object.keys(doc);
  if (keys.length > 500) keys.slice(0, keys.length - 500).forEach(k => delete doc[k]);
  saveJson(LIST_KEY, all);
}
export function toggleListCollapse(item) {
  if (!item) return false;
  const collapsed = item.dataset.p1ListCollapsed !== '1';
  if (collapsed) item.dataset.p1ListCollapsed = '1'; else delete item.dataset.p1ListCollapsed;
  const btn = $('.list-fold', item);
  if (btn) {
    btn.textContent = collapsed ? '▸' : '▾';
    btn.title = collapsed ? '展开子列表' : '折叠子列表';
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }
  persistListState(item, collapsed);
  recomputeListVisibility();
  return true;
}
export function collapseAllLists(collapsed) {
  const all = topBlocks();
  const indexOf = new Map(all.map((b, i) => [b, i]));
  let changed = 0;
  all.forEach(b => {
    if (b.dataset.type !== 'list') return;
    if (!listChildren(b, all, indexOf.get(b)).length) return;
    const on = b.dataset.p1ListCollapsed === '1';
    if (on === !!collapsed) return;
    if (collapsed) b.dataset.p1ListCollapsed = '1'; else delete b.dataset.p1ListCollapsed;
    persistListState(b, !!collapsed);
    const btn = $('.list-fold', b);
    if (btn) { btn.textContent = collapsed ? '▸' : '▾'; btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true'); }
    changed++;
  });
  recomputeListVisibility();
  toast((collapsed ? '已折叠 ' : '已展开 ') + changed + ' 个列表');
  return changed;
}

/* ---------- 书签 ---------- */
function bookmarkData() {
  const raw = loadJson(BOOKMARK_KEY, {});
  return raw && !Array.isArray(raw) ? raw : {};
}
function bookmarksForDoc() {
  const data = bookmarkData();
  const list = data[docKey()];
  return Array.isArray(list) ? list : [];
}
function savedBookmarks(list) {
  const data = bookmarkData();
  data[docKey()] = (list || []).slice(0, MAX_BOOKMARKS);
  const keys = Object.keys(data);
  if (keys.length > MAX_BOOKMARK_DOCS) keys.slice(0, keys.length - MAX_BOOKMARK_DOCS).forEach(k => delete data[k]);
  saveJson(BOOKMARK_KEY, data);
}
function sameBookmark(a, b) {
  return a === b || (!!a && !!b && a.ts === b.ts && a.index === b.index && a.text === b.text);
}
function removeBookmark(list, target) {
  const at = list.findIndex(bm => sameBookmark(bm, target));
  if (at >= 0) list.splice(at, 1);
  return at >= 0;
}
function resolveBookmark(bookmark, blocks) {
  const all = blocks || topBlocks();
  if (!all.length) return -1;
  const text = String(bookmark.text || '').slice(0, 120);
  const type = bookmark.type || '';
  const index = Number(bookmark.index);
  if (Number.isInteger(index) && all[index] && (!type || all[index].dataset.type === type)) {
    const now = blockText(all[index]).slice(0, 120);
    if (!text || now === text) return index;
  }
  const exact = all.findIndex(b => (!type || b.dataset.type === type) && text && blockText(b).slice(0, 120) === text);
  if (exact >= 0) return exact;
  if (!text) return -1;
  return all.findIndex(b => (!type || b.dataset.type === type) && blockText(b).startsWith(text.slice(0, 32)));
}
function resolvedBookmarks() {
  const blocks = topBlocks();
  return bookmarksForDoc()
    .map(bm => ({ bookmark: bm, index: resolveBookmark(bm, blocks), block: null }))
    .filter(item => item.index >= 0)
    .map(item => ({ ...item, block: blocks[item.index] }))
    .sort((a, b) => a.index - b.index);
}
export function applyBookmarkMarks() {
  if (!editor) return;
  $$('.p1-bookmark-mark', editor).forEach(el => el.remove());
  $$('.p1-bookmarked', editor).forEach(el => el.classList.remove('p1-bookmarked'));
  resolvedBookmarks().forEach(({ block, bookmark }) => {
    block.classList.add('p1-bookmarked');
    const mark = document.createElement('span');
    mark.className = 'p1-bookmark-mark p1-ui';
    mark.contentEditable = 'false';
    mark.textContent = '🔖';
    mark.title = '书签：' + (bookmark.label || '未命名');
    mark.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); openBookmarkList(); });
    block.appendChild(mark);
  });
}
export function toggleBookmark() {
  const block = activeTopBlock();
  if (!block) { toast('请先把光标放到一个正文块中'); return false; }
  const list = bookmarksForDoc();
  const resolved = resolvedBookmarks();
  const existing = resolved.find(item => item.block === block);
  if (existing) {
    removeBookmark(list, existing.bookmark);
    savedBookmarks(list);
    applyBookmarkMarks();
    toast('已移除书签');
    return true;
  }
  const blocks = topBlocks();
  list.push({ index: blocks.indexOf(block), text: blockText(block).slice(0, 120), type: block.dataset.type || '', label: blockLabel(block), ts: Date.now() });
  list.sort((a, b) => a.index - b.index);
  savedBookmarks(list);
  applyBookmarkMarks();
  toast('已添加书签：' + blockLabel(block));
  return true;
}
function ensureBookmarkModal() {
  if ($('#p1-bookmark-modal')) return;
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.id = 'p1-bookmark-modal';
  mask.innerHTML = '<div class="modal p1-bookmark-modal"><div class="modal-head">书签</div><div class="modal-body"><div id="p1-bookmark-list" class="p1-bookmark-list"></div></div><div class="modal-foot"><button class="btn" data-p1-bm-add>添加当前块</button><button class="btn" data-p1-bm-close>关闭</button></div></div>';
  document.body.appendChild(mask);
  mask.addEventListener('click', e => {
    if (e.target === mask || e.target.closest('[data-p1-bm-close]')) { mask.classList.remove('show'); return; }
    if (e.target.closest('[data-p1-bm-add]')) { toggleBookmark(); renderBookmarkList(); }
  });
}
export function renderBookmarkList() {
  const list = $('#p1-bookmark-list');
  if (!list) return;
  const items = resolvedBookmarks();
  if (!items.length) {
    list.innerHTML = '<div class="p1-empty">当前文档还没有书签。把光标放到标题或段落中，点击“添加当前块”。</div>';
    return;
  }
  list.innerHTML = '';
  items.forEach(({ bookmark, index, block }) => {
    const row = document.createElement('div');
    row.className = 'p1-bookmark-row';
    row.innerHTML = '<button type="button" class="p1-bookmark-jump"><span class="p1-bookmark-idx">' + (index + 1) + '</span><span class="p1-bookmark-name">' + escapeHtml(bookmark.label || '未命名') + '</span><span class="p1-bookmark-type">' + escapeHtml(bookmark.type || '块') + '</span></button><button type="button" class="p1-bookmark-del" title="删除书签">×</button>';
    row.querySelector('.p1-bookmark-jump').addEventListener('click', () => {
      $('#p1-bookmark-modal')?.classList.remove('show');
      block.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flash(block);
      focusBlock(block, 0);
    });
    row.querySelector('.p1-bookmark-del').addEventListener('click', () => {
      const data = bookmarksForDoc();
      removeBookmark(data, bookmark);
      savedBookmarks(data);
      applyBookmarkMarks();
      renderBookmarkList();
    });
    list.appendChild(row);
  });
}
export function openBookmarkList() {
  ensureBookmarkModal();
  renderBookmarkList();
  $('#p1-bookmark-modal').classList.add('show');
}
export function nextBookmark(dir) {
  const items = resolvedBookmarks();
  if (!items.length) { toast('当前文档没有书签'); return false; }
  const current = activeTopBlock();
  const blocks = topBlocks();
  const currentIndex = current ? blocks.indexOf(current) : -1;
  const ordered = items.map(item => item.index);
  let target;
  if (dir < 0) {
    for (let i = ordered.length - 1; i >= 0; i--) if (ordered[i] < currentIndex) { target = items[i]; break; }
    if (!target) target = items[items.length - 1];
  } else {
    target = items.find(item => item.index > currentIndex) || items[0];
  }
  target.block.scrollIntoView({ behavior: 'smooth', block: 'center' });
  flash(target.block);
  focusBlock(target.block, 0);
  toast('书签：' + (target.bookmark.label || '未命名'));
  return true;
}
export function clearBookmarks() {
  if (!bookmarksForDoc().length) { toast('当前文档没有书签'); return false; }
  if (!window.confirm('清空当前文档的全部书签？')) return false;
  savedBookmarks([]);
  applyBookmarkMarks();
  if ($('#p1-bookmark-modal')?.classList.contains('show')) renderBookmarkList();
  toast('已清空当前文档书签');
  return true;
}

/* ---------- 光标历史 ---------- */
const cursorHistories = new Map();
let cursorRecordTimer = 0;
let lastCursorRecordAt = 0;
let suppressCursorRecordUntil = 0;
function cursorHistory() {
  const key = docKey();
  let h = cursorHistories.get(key);
  if (!h) { h = { stack: [], idx: -1 }; cursorHistories.set(key, h); }
  return h;
}
function currentCursorPos() {
  const block = activeTopBlock();
  if (!block) return null;
  const blocks = topBlocks();
  const index = blocks.indexOf(block);
  if (index < 0) return null;
  const root = editableRoot(block);
  const caret = getCaret(root);
  if (!caret) return null;
  return { index, offset: caret.s, ts: Date.now() };
}
function noteCursor(force) {
  if (State.sourceMode) return;
  const now = Date.now();
  if (now < suppressCursorRecordUntil) return;
  const pos = currentCursorPos();
  if (!pos) return;
  const h = cursorHistory();
  const last = h.stack[h.idx];
  if (!force && last && last.index === pos.index && Math.abs(last.offset - pos.offset) < 8 && now - lastCursorRecordAt < 1500) return;
  if (last && last.index === pos.index && last.offset === pos.offset) return;
  if (h.idx < h.stack.length - 1) h.stack = h.stack.slice(0, h.idx + 1);
  h.stack.push(pos);
  if (h.stack.length > MAX_CURSOR_STEPS) h.stack.shift();
  h.idx = h.stack.length - 1;
  lastCursorRecordAt = now;
}
function scheduleNoteCursor() {
  clearTimeout(cursorRecordTimer);
  cursorRecordTimer = setTimeout(() => noteCursor(false), 260);
}
function jumpCursor(pos) {
  if (!pos) return false;
  const blocks = topBlocks();
  const block = blocks[pos.index];
  if (!block) return false;
  suppressCursorRecordUntil = Date.now() + 700;
  block.scrollIntoView({ behavior: 'smooth', block: 'center' });
  focusBlock(block, pos.offset);
  flash(block);
  return true;
}
export function navBack() {
  const h = cursorHistory();
  noteCursor(true);
  if (h.idx <= 0) { toast('已经回到最早的光标位置'); return false; }
  h.idx--;
  const ok = jumpCursor(h.stack[h.idx]);
  if (ok) toast('光标后退');
  return ok;
}
export function navForward() {
  const h = cursorHistory();
  if (h.idx < 0 || h.idx >= h.stack.length - 1) { toast('已经到最新的光标位置'); return false; }
  h.idx++;
  const ok = jumpCursor(h.stack[h.idx]);
  if (ok) toast('光标前进');
  return ok;
}
export function resetCursorHistory() {
  cursorHistories.delete(docKey());
  lastCursorRecordAt = 0;
}

/* ---------- 文本转换 ---------- */
function selectedRange() {
  const sel = getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  return range;
}
function blockAtNode(node) {
  const el = node && node.nodeType === 3 ? node.parentElement : node;
  return el && el.closest ? el.closest('.md-block') : null;
}
function transformCellSelection(cell, fn) {
  const caret = getCaret(cell);
  if (!caret || caret.s === caret.e) return false;
  const src = nodeToMd(cell);
  const selected = src.slice(caret.s, caret.e);
  const out = fn(selected);
  if (out === selected) return false;
  const next = src.slice(0, caret.s) + out + src.slice(caret.e);
  cell.innerHTML = cellRender(next);
  invalidateTextNodes(cell);
  ensureColResizer(cell);
  setCaret(cell, caret.s, caret.s + out.length);
  scheduleMutate();
  return true;
}
function transformCodeSelection(block, fn) {
  const code = $('code', block);
  if (!code) return false;
  const caret = getCaret(code);
  if (!caret || caret.s === caret.e) return false;
  const src = code.textContent;
  const selected = src.slice(caret.s, caret.e);
  const out = fn(selected);
  if (out === selected) return false;
  rerenderCode(block, src.slice(0, caret.s) + out + src.slice(caret.e), caret.s + out.length);
  return true;
}
function transformBlockSelection(block, fn) {
  const caret = getCaret(block);
  if (!caret || caret.s === caret.e) return false;
  const src = nodeToMd(block);
  const selected = src.slice(caret.s, caret.e);
  const out = fn(selected);
  if (out === selected) return false;
  rerenderBlock(block, src.slice(0, caret.s) + out + src.slice(caret.e), caret.s, caret.s + out.length);
  return true;
}
function transformMultiSelection(range, fn) {
  const sb = blockAtNode(range.startContainer);
  const eb = blockAtNode(range.endContainer);
  if (!sb || !eb || sb === eb) return false;
  const blocks = [];
  let cur = sb;
  while (cur && cur !== eb) { blocks.push(cur); cur = cur.nextElementSibling; }
  blocks.push(eb);
  const startOffset = sb.contains(range.startContainer) ? offsetFromCaret(sb, range.startContainer, range.startOffset) : 0;
  const endOffset = eb.contains(range.endContainer) ? offsetFromCaret(eb, range.endContainer, range.endOffset) : nodeToMd(eb).length;
  let changed = false;
  blocks.forEach(b => {
    if (!isTextBlock(b)) return;
    const src = nodeToMd(b);
    let s = 0, e = src.length;
    if (b === sb) s = startOffset;
    if (b === eb) e = endOffset;
    if (e <= s) return;
    const selected = src.slice(s, e);
    const out = fn(selected);
    if (out === selected) return;
    rerenderBlock(b, src.slice(0, s) + out + src.slice(e), s, s + out.length);
    changed = true;
  });
  return changed;
}
export function transformTextSelection(mode) {
  const item = TEXT_TRANSFORMS[mode];
  if (!item) return false;
  const fn = item.run;
  if (State.sourceMode) {
    const start = sourceArea.selectionStart, end = sourceArea.selectionEnd;
    if (start === end) { toast('请先选中文本'); return false; }
    const selected = sourceArea.value.slice(start, end);
    const out = fn(selected);
    if (out === selected) { toast('选中文本没有需要转换的内容'); return false; }
    sourceArea.setRangeText(out, start, end, 'select');
    markDirty(); saveDraft(); commitHistory('struct');
    toast('已' + item.label);
    return true;
  }
  const range = selectedRange();
  if (!range) { toast('请先选中文本'); return false; }
  const cell = activeCell();
  let changed = false;
  if (cell && cell.contains(range.startContainer) && cell.contains(range.endContainer)) {
    changed = transformCellSelection(cell, fn);
  } else {
    const sb = blockAtNode(range.startContainer);
    const eb = blockAtNode(range.endContainer);
    if (sb && eb && sb === eb) {
      if (sb.dataset.type === 'codeblock') changed = transformCodeSelection(sb, fn);
      else if (isTextBlock(sb)) changed = transformBlockSelection(sb, fn);
    } else if (sb && eb) {
      changed = transformMultiSelection(range, fn);
    }
  }
  if (!changed) { toast('选中文本没有需要转换的内容'); return false; }
  markDirty(); saveDraft(); commitHistory('struct');
  toast('已' + item.label);
  return true;
}

/* ---------- Markdown 检查 ---------- */
function ensureLintModal() {
  if ($('#p1-lint-modal')) return;
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.id = 'p1-lint-modal';
  mask.innerHTML = '<div class="modal p1-lint-modal"><div class="modal-head">Markdown 检查</div><div class="modal-body"><div id="p1-lint-summary" class="p1-lint-summary"></div><div id="p1-lint-list" class="p1-lint-list"></div></div><div class="modal-foot"><button class="btn" data-p1-lint-fixall>全部修复</button><button class="btn" data-p1-lint-refresh>重新检查</button><button class="btn" data-p1-lint-copy>复制报告</button><button class="btn" data-p1-lint-close>关闭</button></div></div>';
  document.body.appendChild(mask);
  mask.addEventListener('click', e => {
    if (e.target === mask || e.target.closest('[data-p1-lint-close]')) { mask.classList.remove('show'); return; }
    if (e.target.closest('[data-p1-lint-fixall]')) { fixLintAll(); return; }
    if (e.target.closest('[data-p1-lint-refresh]')) { renderLint(); return; }
    if (e.target.closest('[data-p1-lint-copy]')) { copyLintReport(); return; }
    const fix = e.target.closest('[data-p1-lint-fix]');
    if (fix) { fixLintIssue(+fix.dataset.p1LintFix); return; }
    const row = e.target.closest('.p1-lint-row');
    if (row) jumpToLintLine(+row.dataset.line);
  });
}
let lastLintIssues = [];
function renderLint() {
  ensureLintModal();
  const issues = lintMarkdown(State.sourceMode ? sourceArea.value : serialize());
  lastLintIssues = issues;
  const sum = lintSummary(issues);
  const summary = $('#p1-lint-summary');
  const fixableCount = issues.filter(isLintFixable).length;
  if (summary) {
    summary.innerHTML = issues.length
      ? '<span class="p1-lint-badge error">错误 ' + sum.error + '</span><span class="p1-lint-badge warning">警告 ' + sum.warning + '</span><span class="p1-lint-badge info">提示 ' + sum.info + '</span>' + (fixableCount ? '<span class="p1-lint-fixable">可自动修复 ' + fixableCount + ' 项</span>' : '') + '<span class="p1-lint-total">共 ' + sum.total + ' 项</span>'
      : '<span class="p1-lint-clean">✓ 没有发现问题</span>';
  }
  const fixAll = $('[data-p1-lint-fixall]', $('#p1-lint-modal'));
  if (fixAll) { fixAll.disabled = !fixableCount; fixAll.title = fixableCount ? '修复当前可安全处理的问题' : '没有可自动修复的问题'; }
  const list = $('#p1-lint-list');
  if (!list) return;
  if (!issues.length) { list.innerHTML = '<div class="p1-empty">可以放心导出或发布。</div>'; return; }
  list.innerHTML = '';
  const icon = { error: '⛔', warning: '⚠️', info: 'ℹ️' };
  issues.forEach((issue, i) => {
    const row = document.createElement('div');
    row.className = 'p1-lint-row sev-' + issue.severity;
    row.dataset.line = String(issue.line);
    row.dataset.issueIndex = String(i);
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.innerHTML = '<span class="p1-lint-ico">' + icon[issue.severity] + '</span><span class="p1-lint-main"><span class="p1-lint-msg">' + escapeHtml(issue.message) + '</span><span class="p1-lint-hint">' + escapeHtml(issue.hint || '') + '</span></span><span class="p1-lint-line">第 ' + issue.line + ' 行</span>' + (isLintFixable(issue) ? '<button type="button" class="p1-lint-fix" data-p1-lint-fix="' + i + '">修复</button>' : '');
    row.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); row.click(); } });
    list.appendChild(row);
  });
}
function currentLintSource() {
  return State.sourceMode ? sourceArea.value : serialize();
}

function applyLintResult(result, label) {
  if (!result.changed) {
    toast(label === '全部' ? '没有可自动修复的问题' : '这个问题需要手动处理');
    return false;
  }
  if (State.sourceMode) {
    const pos = sourceArea.selectionStart;
    sourceArea.value = result.text;
    sourceArea.setSelectionRange(Math.min(pos, result.text.length), Math.min(pos, result.text.length));
  } else {
    loadMarkdown(result.text, true);
    State._serDirty = true;
  }
  markDirty();
  saveDraft();
  commitHistory('struct');
  renderLint();
  const remaining = result.remaining.filter(isLintFixable).length;
  toast('已修复 ' + result.fixed.length + ' 项' + (remaining ? '，仍有 ' + remaining + ' 项可修复' : ''));
  return true;
}

export function fixLintIssue(index) {
  const issue = lastLintIssues[Number(index)];
  if (!issue || !isLintFixable(issue)) return false;
  const source = currentLintSource();
  return applyLintResult(fixMarkdown(source, [issue]), '单条');
}

export function fixLintAll() {
  const source = currentLintSource();
  const fixable = lastLintIssues.filter(isLintFixable);
  if (!fixable.length) { toast('没有可自动修复的问题'); return false; }
  return applyLintResult(fixMarkdown(source, fixable), '全部');
}

export function openMarkdownLint() {
  ensureLintModal();
  renderLint();
  $('#p1-lint-modal').classList.add('show');
}
export function refreshMarkdownLint() { renderLint(); }
function copyLintReport() {
  const lines = ['Markdown 检查报告', '文件：' + (State.filename || 'untitled'), '问题：' + lastLintIssues.length];
  lastLintIssues.forEach((issue, i) => lines.push((i + 1) + '. 第 ' + issue.line + ' 行 [' + issue.severity + '] ' + issue.message + (issue.hint ? ' —— ' + issue.hint : '')));
  copyText(lines.join('\n')).then(() => toast('检查报告已复制')).catch(() => toast('复制检查报告失败', 3000));
}
function jumpToLintLine(line) {
  $('#p1-lint-modal')?.classList.remove('show');
  const go = () => {
    const lines = sourceArea.value.split('\n');
    const target = Math.max(1, Math.min(line, lines.length));
    let pos = 0;
    for (let i = 0; i < target - 1; i++) pos += lines[i].length + 1;
    sourceArea.focus();
    sourceArea.setSelectionRange(pos, pos + (lines[target - 1] || '').length);
    const lh = parseFloat(getComputedStyle(sourceArea).lineHeight) || 22;
    sourceArea.scrollTop = Math.max(0, (target - 4) * lh);
  };
  if (!State.sourceMode && CmdMap.source) {
    CmdMap.source.run();
    setTimeout(go, 80);
  } else setTimeout(go, 0);
}

/* ---------- 命令注册与启动 ---------- */
function registerCommands() {
  cmd('collapseAllLists', '折叠全部列表', '', () => collapseAllLists(true));
  cmd('expandAllLists', '展开全部列表', '', () => collapseAllLists(false));
  cmd('bookmarkToggle', '添加/移除书签', 'Ctrl+Alt+B', toggleBookmark);
  cmd('bookmarkList', '书签列表…', '', openBookmarkList);
  cmd('bookmarkNext', '下一个书签', '', () => nextBookmark(1));
  cmd('bookmarkPrev', '上一个书签', '', () => nextBookmark(-1));
  cmd('clearBookmarks', '清空当前文档书签', '', clearBookmarks);
  cmd('navBack', '光标后退', 'Alt+Left', navBack);
  cmd('navForward', '光标前进', 'Alt+Right', navForward);
  cmd('textUpper', '文本转换：转为大写', 'Ctrl+Alt+U', () => transformTextSelection('upper'));
  cmd('textLower', '文本转换：转为小写', 'Ctrl+Alt+L', () => transformTextSelection('lower'));
  cmd('textTitle', '文本转换：单词首字母大写', '', () => transformTextSelection('title'));
  cmd('textFullWidth', '文本转换：转为全角', '', () => transformTextSelection('fullWidth'));
  cmd('textHalfWidth', '文本转换：转为半角', '', () => transformTextSelection('halfWidth'));
  cmd('textSortLines', '文本转换：按行排序', '', () => transformTextSelection('sortLines'));
  cmd('textUniqueLines', '文本转换：按行去重', '', () => transformTextSelection('uniqueLines'));
  cmd('textTrimEnds', '文本转换：去除行尾空格', '', () => transformTextSelection('trimLineEnds'));
  cmd('markdownLint', 'Markdown 检查…', 'Ctrl+Alt+M', openMarkdownLint);
  // P1 命令在 P0 之后注册：补热键解析并重建命令映射，菜单/命令面板/动作按钮才能查到。
  for (const c of Cmds) if (c._hot == null) c._hot = parseHot(c.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
}

export function bootstrapP1() {
  registerCommands();
  ensureBookmarkModal();
  ensureLintModal();
  ensureListCollapseControls();
  applyBookmarkMarks();

  editorHost.addEventListener('click', e => {
    const btn = e.target.closest('.list-fold');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    toggleListCollapse(btn.closest('.list-item'));
  }, true);

  document.addEventListener('selectionchange', scheduleNoteCursor);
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
