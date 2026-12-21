/* P0/P1 功能模块共享的文档上下文工具：视图默认值、当前文档键、块文本/标签以本地 JSON 存储。
   只依赖底层 core/serialize，不反向依赖任何 feature，避免拆分后的循环依赖。 */
import { $, State, editor, lsGet, lsSet } from '../core.js';
import { activeBlock } from '../caret.js';
import { nodeToMd } from '../serialize.js';

export function view() {
  if (!State.view || typeof State.view !== 'object') State.view = { readOnly: false, noImage: false, blur: false, rightOutline: false, rightTab: 'headings' };
  const v = State.view;
  if (typeof v.readOnly !== 'boolean') v.readOnly = false;
  if (typeof v.noImage !== 'boolean') v.noImage = false;
  if (typeof v.blur !== 'boolean') v.blur = false;
  if (typeof v.rightOutline !== 'boolean') v.rightOutline = false;
  if (!v.rightTab) v.rightTab = 'headings';
  return v;
}

export function docKey() {
  return State.currentPath || State.filename || 'untitled';
}

export function activeTopBlock() {
  let b = activeBlock();
  if (!b) return null;
  while (b && b.parentElement !== editor) b = b.parentElement;
  return b && b.parentElement === editor ? b : null;
}

export function blockText(b) {
  try { return nodeToMd(b).replace(/\n+/g, ' ').trim(); } catch (e) { return ''; }
}

export function blockLabel(b) {
  if (!b) return '块';
  if (b.dataset.type === 'heading') {
    const c = $('.block-content', b);
    return (c ? c.textContent : blockText(b)).replace(/^#+\s*/, '').trim() || '未命名标题';
  }
  const text = blockText(b).replace(/^[#>\-*+\d.)\s\[\]xX]+/, '').trim();
  return text.slice(0, 42) || (b.dataset.type || '块');
}

export function loadJson(key, fallback) {
  try {
    const value = JSON.parse(lsGet(key) || 'null');
    return value && typeof value === 'object' ? value : fallback;
  } catch (e) { return fallback; }
}

export function saveJson(key, value) {
  try { lsSet(key, JSON.stringify(value)); } catch (e) {}
}
