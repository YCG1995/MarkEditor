/* P1-A 书签：按块文本与索引解析书签，重渲染后仍可定位。 */
import { $, $$, editor, toast, escapeHtml } from '../core.js';
import { topBlocks } from '../serialize.js';
import { focusBlock } from '../caret.js';
import { flash } from '../ui/flash.js';
import { cmd } from '../commands/registry.js';
import { ensureModal, openModal, closeModal } from '../ui/modal.js';
import { docKey, activeTopBlock, blockText, blockLabel, loadJson, saveJson } from './document-context.js';

const BOOKMARK_KEY = 'me-p1-bookmarks';
const MAX_BOOKMARK_DOCS = 60;
const MAX_BOOKMARKS = 100;
const BOOKMARK_MODAL_ID = 'p1-bookmark-modal';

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
export function sameBookmark(a, b) {
  return a === b || (!!a && !!b && a.ts === b.ts && a.index === b.index && a.text === b.text);
}
function removeBookmark(list, target) {
  const at = list.findIndex(bm => sameBookmark(bm, target));
  if (at >= 0) list.splice(at, 1);
  return at >= 0;
}
export function resolveBookmark(bookmark, blocks) {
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
  return ensureModal({
    id: BOOKMARK_MODAL_ID,
    html: '<div class="modal p1-bookmark-modal"><div class="modal-head">书签</div><div class="modal-body"><div id="p1-bookmark-list" class="p1-bookmark-list"></div></div><div class="modal-foot"><button class="btn" data-p1-bm-add>添加当前块</button><button class="btn" data-p1-bm-close>关闭</button></div></div>',
    onMount(mask) {
      mask.addEventListener('click', e => {
        if (e.target === mask || e.target.closest('[data-p1-bm-close]')) { closeModal(mask); return; }
        if (e.target.closest('[data-p1-bm-add]')) { toggleBookmark(); renderBookmarkList(); }
      });
    }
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
      closeModal(BOOKMARK_MODAL_ID);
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
  openModal(BOOKMARK_MODAL_ID);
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

export function registerBookmarkCommands() {
  cmd('bookmarkToggle', '添加/移除书签', 'Ctrl+Alt+B', toggleBookmark);
  cmd('bookmarkList', '书签列表…', '', openBookmarkList);
  cmd('bookmarkNext', '下一个书签', '', () => nextBookmark(1));
  cmd('bookmarkPrev', '上一个书签', '', () => nextBookmark(-1));
  cmd('clearBookmarks', '清空当前文档书签', '', clearBookmarks);
}

export function initBookmarkModal() {
  ensureBookmarkModal();
}

export function initBookmarks() {
  ensureBookmarkModal();
  applyBookmarkMarks();
}

export function bootstrapBookmarks() {
  registerBookmarkCommands();
  initBookmarks();
}
