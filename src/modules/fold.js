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
  const text = ($('.block-content', h) ? $('.block-content', h).textContent : '').trim();
  return filePrefix() + (h.dataset.level || '1') + ':' + text;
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
    }
    h.classList.toggle('is-collapsed', !!(hasBody && anyHidden));
  }
}

export function bootstrap_fold(){
  editorHost.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.heading-fold');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const h = btn.closest('.md-block[data-type="heading"]');
    toggleFold(h);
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
