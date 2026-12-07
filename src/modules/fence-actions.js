/* 内置围栏组件操作：全屏查看与独立 SVG 导出。
   只处理已渲染的 .fence-block，第三方插件围栏只要输出 SVG 也能复用。 */
import { $, $$, toast } from './core.js';
import { download } from './export/shared.js';

export const FENCE_ZOOM_MIN = 0.5;
export const FENCE_ZOOM_MAX = 4;
export const FENCE_ZOOM_STEP = 0.25;

const fenceViews = new WeakMap();
let fenceViewportBound = false;

export function clampFenceScale(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(FENCE_ZOOM_MAX, Math.max(FENCE_ZOOM_MIN, number));
}

export function fenceZoomLabel(scale) {
  return Math.round(clampFenceScale(scale) * 100) + '%';
}

function ensureFenceView(block) {
  let view = fenceViews.get(block);
  if (!view) {
    view = { scale: 1, x: 0, y: 0, drag: null, pinch: null, pointers: new Map() };
    fenceViews.set(block, view);
  }
  return view;
}

function fenceViewTarget(block) {
  if (!block || !block.querySelector) return null;
  return block.querySelector('.me-markmap,.me-wavedrom,.me-chart,.me-function-plot') ||
    block.querySelector('.fence-output');
}

function syncFenceZoomControls(block, view) {
  const label = $('.fence-zoom-label', block);
  if (label) label.textContent = fenceZoomLabel(view.scale);
  const out = $('.fence-zoom-out', block);
  const plus = $('.fence-zoom-in', block);
  if (out) out.disabled = view.scale <= FENCE_ZOOM_MIN + 1e-6;
  if (plus) plus.disabled = view.scale >= FENCE_ZOOM_MAX - 1e-6;
}

export function applyFenceView(block) {
  const view = ensureFenceView(block);
  const target = fenceViewTarget(block);
  if (target) {
    const win = block.ownerDocument && block.ownerDocument.defaultView;
    const mobile = !!(win && win.matchMedia && win.matchMedia('(max-width:620px)').matches);
    target.style.transformOrigin = mobile ? '0% 0%' : '50% 50%';
    target.style.willChange = 'transform';
    target.style.transform = 'translate(' + view.x.toFixed(1) + 'px,' + view.y.toFixed(1) + 'px) scale(' + view.scale + ')';
  }
  syncFenceZoomControls(block, view);
}

export function resetFenceView(block) {
  const view = ensureFenceView(block);
  view.scale = 1;
  view.x = 0;
  view.y = 0;
  view.drag = null;
  view.pinch = null;
  view.pointers.clear();
  const target = fenceViewTarget(block);
  if (target) {
    target.style.transform = '';
    target.style.transformOrigin = '';
    target.style.willChange = '';
  }
  syncFenceZoomControls(block, view);
}

export function setFenceZoom(block, value) {
  if (!block) return 1;
  const view = ensureFenceView(block);
  const next = clampFenceScale(value);
  if (next === view.scale) return next;
  view.scale = next;
  if (next <= 1) {
    view.x = 0;
    view.y = 0;
  }
  applyFenceView(block);
  return next;
}

export function adjustFenceZoom(block, delta) {
  return setFenceZoom(block, ensureFenceView(block).scale + Number(delta || 0));
}

export function wheelFenceZoom(block, deltaY) {
  const view = ensureFenceView(block);
  const factor = Math.exp(-Number(deltaY || 0) * 0.0015);
  return setFenceZoom(block, view.scale * factor);
}

export function beginFencePointer(block, pointerId, x, y) {
  const view = ensureFenceView(block);
  view.pointers.set(pointerId, { x, y });
  if (view.pointers.size >= 2) {
    const points = Array.from(view.pointers.values()).slice(0, 2);
    view.pinch = {
      distance: Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)),
      scale: view.scale,
    };
    view.drag = null;
  } else {
    view.drag = { id: pointerId, x, y, startX: view.x, startY: view.y };
  }
}

export function moveFencePointer(block, pointerId, x, y) {
  const view = ensureFenceView(block);
  if (!view.pointers.has(pointerId)) return false;
  view.pointers.set(pointerId, { x, y });
  if (view.pointers.size >= 2 && view.pinch) {
    const points = Array.from(view.pointers.values()).slice(0, 2);
    const distance = Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
    view.scale = clampFenceScale(view.pinch.scale * distance / view.pinch.distance);
    applyFenceView(block);
    return true;
  }
  if (view.drag && view.drag.id === pointerId && view.scale > 1) {
    view.x = view.drag.startX + x - view.drag.x;
    view.y = view.drag.startY + y - view.drag.y;
    applyFenceView(block);
    return true;
  }
  return false;
}

export function endFencePointer(block, pointerId) {
  const view = ensureFenceView(block);
  view.pointers.delete(pointerId);
  if (view.pointers.size < 2) view.pinch = null;
  if (view.drag && view.drag.id === pointerId) view.drag = null;
  if (view.pointers.size === 1) {
    const entry = Array.from(view.pointers.entries())[0];
    view.drag = { id: entry[0], x: entry[1].x, y: entry[1].y, startX: view.x, startY: view.y };
  }
}

export function initFenceViewport() {
  if (fenceViewportBound) return;
  fenceViewportBound = true;
  document.addEventListener('pointerdown', event => {
    const block = event.target.closest && event.target.closest('.fence-block.fence-full');
    if (!block || !event.target.closest('.fence-output') || (event.button && event.button !== 0)) return;
    event.preventDefault();
    block.classList.add('fence-dragging');
    beginFencePointer(block, event.pointerId, event.clientX, event.clientY);
  }, { passive: false });
  document.addEventListener('pointermove', event => {
    const block = $('.fence-block.fence-full');
    if (!block) return;
    if (moveFencePointer(block, event.pointerId, event.clientX, event.clientY)) event.preventDefault();
  }, { passive: false });
  const end = event => {
    const block = $('.fence-block.fence-full');
    if (!block) return;
    endFencePointer(block, event.pointerId);
    const view = ensureFenceView(block);
    if (!view.pointers.size) block.classList.remove('fence-dragging');
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('wheel', event => {
    const block = event.target.closest && event.target.closest('.fence-block.fence-full');
    if (!block || !event.target.closest('.fence-output')) return;
    event.preventDefault();
    wheelFenceZoom(block, event.deltaY);
  }, { passive: false });
  document.addEventListener('dblclick', event => {
    const block = event.target.closest && event.target.closest('.fence-block.fence-full');
    if (!block || !event.target.closest('.fence-output')) return;
    event.preventDefault();
    resetFenceView(block);
  });
}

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
  const svg = block && block.querySelector ? block.querySelector('.fence-output svg,.mermaid-svg svg') : null;
  if (!svg) return '';
  const clone = svg.cloneNode(true);
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  // 导出原始图形，不把当前缩放/容器限制写进文件。
  ['width', 'height', 'max-width', 'max-height'].forEach((property) => clone.style.removeProperty(property));
  if (!clone.getAttribute('style')) clone.removeAttribute('style');
  if (!Array.from(clone.children || []).some(child => String(child.tagName || '').toLowerCase() === 'title')) {
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = 'MarkEditor ' + String(block.dataset.lang || (block.dataset.type === 'mermaid' ? 'mermaid' : 'diagram')) + ' 导出';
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
  const lang = block.dataset.lang || (block.dataset.type === 'mermaid' ? 'mermaid' : 'diagram');
  download(fenceExportName(lang), 'image/svg+xml;charset=utf-8', markup);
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
    resetFenceView(block);
    block.classList.remove('fence-full', 'fence-dragging');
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
    resetFenceView(block);
    block.classList.add('fence-full');
    document.body.classList.add('fence-full-lock');
  }
  syncFenceFullButton(block, open);
  return open;
}
