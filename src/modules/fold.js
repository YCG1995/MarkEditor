// 正文标题折叠：点击标题左侧的箭头，隐藏该节正文（直到下一个同级/更高级标题）。
// 纯视图层：隐藏块仍在 DOM 中，序列化/自动保存/docx 导出不受影响。
import { editor, editorHost, $, $$, lsGet, lsSet, toast, State } from './core.js';
import { topBlocks } from './serialize.js';

const KEY = 'me-folded';
let folded = null;
let syncTimer = 0;

function loadFolded(){
  if (folded) return folded;
  try { folded = new Set(JSON.parse(lsGet(KEY) || '[]')); }
  catch (e) { folded = new Set(); }
  return folded;
}
function persist(){
  try { lsSet(KEY, JSON.stringify(Array.from(folded || []))); } catch (e) {}
}
function filePrefix(){
  return (State.filename || 'untitled') + '|';
}
function headingKey(h){
  const content = $('.block-content', h);
  let text = '';
  if (content) text = content.textContent;
  else {
    // 大文档紧凑投影去掉了 .block-content 包装；排除前缀与折叠按钮后再取标题文本。
    const clone = h.cloneNode(true);
    clone.querySelectorAll('.block-prefix,.heading-fold,.md-marker').forEach(n => n.remove());
    text = clone.textContent;
  }
  return filePrefix() + (h.dataset.level || '1') + ':' + text.trim();
}
function bodyBlocks(h, all, index){
  all = all || topBlocks();
  const i = index == null ? all.indexOf(h) : index;
  if (i < 0) return [];
  const lvl = +h.dataset.level || 1;
  const out = [];
  for (let j = i + 1; j < all.length; j++) {
    const b = all[j];
    if (b.dataset.type === 'heading' && (+b.dataset.level || 1) <= lvl) break;
    out.push(b);
  }
  return out;
}

function setCollapsed(h, collapsed, save = true, all, index){
  bodyBlocks(h, all, index).forEach(b => b.classList.toggle('fold-hidden', collapsed));
  h.classList.toggle('is-collapsed', collapsed);
  const btn = $('.heading-fold', h);
  if (btn) btn.textContent = collapsed ? '▸' : '▾';
  else if (h.dataset.fold === '1') h.dataset.foldState = collapsed ? '1' : '0';
  const set = loadFolded();
  if (collapsed) set.add(headingKey(h));
  else set.delete(headingKey(h));
  if (save) persist();
}

export function toggleFold(h){
  if (!h) return;
  const willCollapse = !h.classList.contains('is-collapsed');
  setCollapsed(h, willCollapse);
  if (willCollapse) {
    const body = bodyBlocks(h);
    if (body.length) toast('已折叠 ' + body.length + ' 个块（再次点击标题箭头展开）', 1800);
  }
}

export function expandAllFolds(){
  const all=topBlocks(),idx=new Map(all.map((b,i)=>[b,i]));
  $$('#editor .md-block[data-type="heading"]').forEach(h => setCollapsed(h, false, false, all, idx.get(h)));
  const p = filePrefix();
  if (folded) Array.from(folded).forEach(k => { if (k.startsWith(p)) folded.delete(k); });
  persist();
}

export function applyFoldState(){
  const set = loadFolded();
  const all=topBlocks(),idx=new Map(all.map((b,i)=>[b,i]));
  $$('#editor .md-block[data-type="heading"]').forEach(h => {
    // 已被祖先折叠隐藏的标题，不要再“展开”它自己的正文，否则会撕开父级折叠。
    if (h.classList.contains('fold-hidden')) return;
    setCollapsed(h, set.has(headingKey(h)), false, all, idx.get(h));
  });
}

// 重渲染后恢复按钮状态：标题块被重建时按钮会回到 ▾，但正文仍隐藏。
export function syncFoldButtons(){
  const all = topBlocks();
  for (let i = 0; i < all.length; i++) {
    const h = all[i];
    if (h.dataset.type !== 'heading') continue;
    const lvl = +h.dataset.level || 1;
    let hasBody = false, anyHidden = false;
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      if (b.dataset.type === 'heading' && (+b.dataset.level || 1) <= lvl) break;
      hasBody = true;
      if (b.classList.contains('fold-hidden')) anyHidden = true;
    }
    const btn = $('.heading-fold', h);
    if (btn) {
      btn.style.display = hasBody ? '' : 'none';
      btn.textContent = anyHidden ? '▸' : '▾';
    } else if (h.dataset.fold === '1') {
      h.dataset.foldBody = hasBody ? '1' : '0';
      h.dataset.foldState = anyHidden ? '1' : '0';
    }
    h.classList.toggle('is-collapsed', !!(hasBody && anyHidden));
  }
}

export function bootstrap_fold(){
  editorHost.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.heading-fold');
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      const h = btn.closest('.md-block[data-type="heading"]');
      toggleFold(h);
      return;
    }
    const h = e.target.closest && e.target.closest('.md-block[data-type="heading"][data-fold="1"]');
    if (h) {
      const r = h.getBoundingClientRect();
      if (e.clientX <= r.left + 4) { e.preventDefault(); e.stopPropagation(); toggleFold(h); }
    }
  });
  // 编辑标题/增删块后，按钮可见性与折叠状态跟着变
  editorHost.addEventListener('input', () => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncFoldButtons, 80);
  }, true);
  editorHost.addEventListener('me:content-loaded', () => {
    folded = null;
    applyFoldState();
    syncFoldButtons();
  });
  applyFoldState();
  syncFoldButtons();
}
