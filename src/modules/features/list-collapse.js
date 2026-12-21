/* P1-A 列表折叠：按缩进与文档键持久化折叠状态。 */
import { $, toast } from '../core.js';
import { editorHost } from '../core.js';
import { topBlocks } from '../serialize.js';
import { cmd } from '../commands/registry.js';
import { docKey, blockText, loadJson, saveJson } from './document-context.js';

const LIST_KEY = 'me-p1-collapsed-lists';

function listState() {
  const raw = loadJson(LIST_KEY, {});
  return raw && !Array.isArray(raw) ? raw : {};
}
function listKey(item) {
  return docKey() + '|' + (+item.dataset.indent || 0) + '|' + blockText(item).slice(0, 80);
}
export function listChildren(item, all, index) {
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

export function registerListCollapseCommands() {
  cmd('collapseAllLists', '折叠全部列表', '', () => collapseAllLists(true));
  cmd('expandAllLists', '展开全部列表', '', () => collapseAllLists(false));
}

export function bindListCollapseEvents() {
  editorHost.addEventListener('click', e => {
    const btn = e.target.closest('.list-fold');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    toggleListCollapse(btn.closest('.list-item'));
  }, true);
}

export function bootstrapListCollapse() {
  registerListCollapseCommands();
  ensureListCollapseControls();
  bindListCollapseEvents();
}
