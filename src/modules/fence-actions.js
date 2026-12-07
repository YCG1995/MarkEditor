/* 内置围栏组件操作：全屏查看与独立 SVG 导出。
   只处理已渲染的 .fence-block，第三方插件围栏只要输出 SVG 也能复用。 */
import { $, $$, toast } from './core.js';
import { download } from './export/shared.js';

export function fenceExportName(lang, date = new Date()) {
  const safe = String(lang || 'diagram')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'diagram';
  const pad = value => String(value).padStart(2, '0');
  const stamp = date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) +
    '-' + pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds());
  return safe + '-' + stamp + '.svg';
}

export function fenceSvgMarkup(block) {
  const svg = block && block.querySelector ? block.querySelector('.fence-output svg') : null;
  if (!svg) return '';
  const clone = svg.cloneNode(true);
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!Array.from(clone.children || []).some(child => String(child.tagName || '').toLowerCase() === 'title')) {
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = 'MarkEditor ' + String(block.dataset.lang || 'diagram') + ' 导出';
    clone.insertBefore(title, clone.firstChild);
  }
  const viewBox = String(clone.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (viewBox.length === 4 && viewBox.every(Number.isFinite)) {
    if (!clone.getAttribute('width') || /%$/.test(clone.getAttribute('width'))) clone.setAttribute('width', String(viewBox[2]));
    if (!clone.getAttribute('height') || /%$/.test(clone.getAttribute('height'))) clone.setAttribute('height', String(viewBox[3]));
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

export function exportFenceSvg(block) {
  const markup = fenceSvgMarkup(block);
  if (!markup) {
    toast('当前组件没有可导出的 SVG');
    return false;
  }
  download(fenceExportName(block.dataset.lang), 'image/svg+xml;charset=utf-8', markup);
  toast('已导出 SVG');
  return true;
}

function syncFenceFullButton(block, open) {
  const button = $('.fence-full', block);
  if (!button) return;
  button.textContent = open ? '退出' : '全屏';
  button.setAttribute('aria-pressed', open ? 'true' : 'false');
  button.title = open ? '退出全屏' : '全屏查看';
}

export function closeFenceFullscreen() {
  let closed = false;
  $$('.fence-block.fence-full').forEach(block => {
    block.classList.remove('fence-full');
    syncFenceFullButton(block, false);
    closed = true;
  });
  document.body.classList.remove('fence-full-lock');
  return closed;
}

export function toggleFenceFullscreen(block) {
  if (!block || !block.classList) return false;
  const open = !block.classList.contains('fence-full');
  closeFenceFullscreen();
  if (open) {
    block.classList.add('fence-full');
    document.body.classList.add('fence-full-lock');
  }
  syncFenceFullButton(block, open);
  return open;
}
