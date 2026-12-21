/* P1-C Mermaid 图表增强：工具条缩放/全屏/导出 SVG/重试与手势操作。 */
import { $, $$, editorHost } from '../core.js';
import { renderMermaidBlock } from '../block-build.js';
import { clampDiagramZoom } from '../p1c-utils.js';
import { exportFenceSvg } from '../fence-actions.js';

function diagramOf(block) { return $('.mermaid-svg svg', block); }
function setPressed(button, on) {
  if (!button) return;
  button.classList.toggle('on', on);
  button.setAttribute('aria-pressed', String(on));
}

let diagramPan = null;
let diagramPinch = null;
const diagramPointers = new Map();

function resetDiagramGestures() {
  if (diagramPan && diagramPan.view) diagramPan.view.classList.remove('p1c-diagram-panning');
  $$('.mermaid-view.p1c-diagram-panning').forEach((view) => view.classList.remove('p1c-diagram-panning'));
  diagramPan = null;
  diagramPinch = null;
  diagramPointers.clear();
}

export function diagramZoom(block) {
  return clampDiagramZoom(block.dataset.p1cZoom || 1);
}
export function nextDiagramZoom(current, delta) {
  return clampDiagramZoom(current + delta);
}

function diagramBaseWidth(block, svg) {
  if (!block._p1cBaseWidth) {
    const rect = svg.getBoundingClientRect();
    const viewBox = svg.viewBox && svg.viewBox.baseVal;
    block._p1cBaseWidth = Math.round(rect.width) || Math.round((viewBox && viewBox.width) || 0);
  }
  return block._p1cBaseWidth;
}
function applyDiagramZoom(block) {
  const svg = diagramOf(block);
  const zoom = diagramZoom(block);
  if (svg) {
    if (zoom === 1) {
      svg.style.removeProperty('width');
      svg.style.removeProperty('max-width');
      svg.style.removeProperty('max-height');
      block._p1cBaseWidth = 0;
    } else {
      const base = diagramBaseWidth(block, svg);
      svg.style.width = base ? Math.round(base * zoom) + 'px' : Math.round(zoom * 100) + '%';
      svg.style.maxWidth = 'none';
      svg.style.maxHeight = 'none';
    }
  }
  block.classList.toggle('p1c-diagram-zoomed', zoom !== 1);
  syncDiagramTools(block);
}
function syncDiagramTools(block) {
  const tools = $('.p1c-diagram-tools', block);
  if (!tools) return;
  const label = $('[data-p1c-diagram="reset"]', tools);
  if (label) label.textContent = Math.round(diagramZoom(block) * 100) + '%';
  setPressed($('[data-p1c-diagram="fit"]', tools), block.classList.contains('p1c-diagram-full'));
  const fit = $('[data-p1c-diagram="fit"]', tools);
  if (fit) {
    const full = block.classList.contains('p1c-diagram-full');
    fit.textContent = full ? '退出' : '全屏';
    fit.title = full ? '退出全屏' : '全屏查看';
  }
  const retry = $('[data-p1c-diagram="retry"]', tools);
  if (retry) {
    retry.hidden = !block.classList.contains('fallback');
    retry.classList.toggle('on', block.classList.contains('fallback'));
  }
}
function addDiagramTools(block) {
  if (!block || block.dataset.type !== 'mermaid') return;
  const actions = $('.code-actions', block);
  if (!actions) return;
  let tools = $('.p1c-diagram-tools', actions);
  if (!tools) {
    tools = document.createElement('span');
    tools.className = 'p1c-diagram-tools';
    tools.innerHTML =
      '<button type="button" class="code-tool" data-p1c-diagram="out" title="缩小图表" aria-label="缩小图表">−</button>' +
      '<button type="button" class="code-tool" data-p1c-diagram="reset" title="恢复 100%" aria-label="恢复图表原始大小">100%</button>' +
      '<button type="button" class="code-tool" data-p1c-diagram="in" title="放大图表" aria-label="放大图表">＋</button>' +
      '<button type="button" class="code-tool" data-p1c-diagram="fit" title="全屏查看" aria-label="全屏查看图表">全屏</button>' +
      '<button type="button" class="code-tool" data-p1c-diagram="export" title="导出 SVG" aria-label="导出图表 SVG">导出 SVG</button>' +
      '<button type="button" class="code-tool" data-p1c-diagram="retry" title="重新渲染图表" aria-label="重新渲染图表">重试</button>';
    actions.appendChild(tools);
  }
  applyDiagramZoom(block);
}
export function setDiagramZoom(block, value) {
  block.dataset.p1cZoom = String(clampDiagramZoom(value));
  applyDiagramZoom(block);
}
export function closeDiagramFullscreen() {
  resetDiagramGestures();
  $$('.mermaid-block.p1c-diagram-full').forEach((block) => {
    block.classList.remove('p1c-diagram-full');
    block._p1cBaseWidth = 0;
    applyDiagramZoom(block);
  });
  document.body.classList.remove('p1c-diagram-lock');
}
function toggleDiagramFullscreen(block) {
  const opening = !block.classList.contains('p1c-diagram-full');
  closeDiagramFullscreen();
  if (opening) {
    block.classList.add('p1c-diagram-full');
    document.body.classList.add('p1c-diagram-lock');
  }
  block._p1cBaseWidth = 0;
  applyDiagramZoom(block);
}
function retryDiagram(block) {
  block.classList.remove('rendered', 'fallback');
  block._mmdToken = (block._mmdToken || 0) + 1;
  renderMermaidBlock(block);
}
function handleDiagramAction(block, action) {
  const zoom = diagramZoom(block);
  if (action === 'in') setDiagramZoom(block, nextDiagramZoom(zoom, 0.25));
  else if (action === 'out') setDiagramZoom(block, nextDiagramZoom(zoom, -0.25));
  else if (action === 'reset') setDiagramZoom(block, 1);
  else if (action === 'fit') toggleDiagramFullscreen(block);
  else if (action === 'export') exportFenceSvg(block);
  else if (action === 'retry') retryDiagram(block);
}

export function decorateDiagrams(root = editorHost) {
  if (!root || !root.querySelectorAll) return;
  $$('.mermaid-block', root).forEach(addDiagramTools);
}

export function bindDiagramEvents() {
  editorHost.addEventListener('click', (e) => {
    const button = e.target.closest && e.target.closest('[data-p1c-diagram]');
    if (!button) return;
    const block = button.closest('.mermaid-block');
    if (!block) return;
    e.preventDefault();
    handleDiagramAction(block, button.dataset.p1cDiagram);
  });
  editorHost.addEventListener('me:mermaid-rendered', (e) => {
    const block = e.target.closest && e.target.closest('.mermaid-block');
    if (block) {
      block._p1cBaseWidth = 0;
      addDiagramTools(block);
      applyDiagramZoom(block);
    }
  });
  editorHost.addEventListener('keydown', (e) => {
    const block = $('.mermaid-block.p1c-diagram-full');
    if (!block) return;
    const target = e.target;
    if (target && (target.matches && target.matches('input,textarea,select') || target.isContentEditable)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDiagramFullscreen();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setDiagramZoom(block, nextDiagramZoom(diagramZoom(block), 0.25));
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setDiagramZoom(block, nextDiagramZoom(diagramZoom(block), -0.25));
    } else if (e.key === '0') {
      e.preventDefault();
      setDiagramZoom(block, 1);
    }
  }, true);

  editorHost.addEventListener('pointerdown', (e) => {
    const view = e.target.closest && e.target.closest('.mermaid-view');
    if (!view || (e.button && e.button !== 0)) return;
    const block = view.closest('.mermaid-block');
    if (!block) return;
    const full = block.classList.contains('p1c-diagram-full');
    if (!full && diagramZoom(block) <= 1) return;
    diagramPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { view.setPointerCapture(e.pointerId); } catch (err) {}
    view.classList.add('p1c-diagram-panning');
    if (diagramPointers.size >= 2) {
      const points = Array.from(diagramPointers.values()).slice(0, 2);
      diagramPinch = {
        block,
        view,
        distance: Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)),
        zoom: diagramZoom(block),
      };
      diagramPan = null;
    } else {
      diagramPan = {
        view,
        x: e.clientX,
        y: e.clientY,
        left: view.scrollLeft,
        top: view.scrollTop,
        id: e.pointerId,
      };
    }
    e.preventDefault();
  });

  editorHost.addEventListener('pointermove', (e) => {
    if (!diagramPointers.has(e.pointerId)) return;
    diagramPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (diagramPinch && diagramPointers.size >= 2) {
      const points = Array.from(diagramPointers.values()).slice(0, 2);
      const distance = Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
      setDiagramZoom(diagramPinch.block, diagramPinch.zoom * distance / diagramPinch.distance);
      e.preventDefault();
      return;
    }
    if (!diagramPan || e.pointerId !== diagramPan.id) return;
    diagramPan.view.scrollLeft = diagramPan.left - (e.clientX - diagramPan.x);
    diagramPan.view.scrollTop = diagramPan.top - (e.clientY - diagramPan.y);
    e.preventDefault();
  });

  const endDiagramPointer = (e) => {
    if (!diagramPointers.has(e.pointerId)) return;
    diagramPointers.delete(e.pointerId);
    if (diagramPointers.size < 2) diagramPinch = null;
    if (diagramPan && diagramPan.id === e.pointerId) {
      diagramPan.view.classList.remove('p1c-diagram-panning');
      diagramPan = null;
    }
    if (diagramPointers.size === 1) {
      const [id, point] = Array.from(diagramPointers.entries())[0];
      const view = (diagramPinch && diagramPinch.view) || (diagramPan && diagramPan.view) ||
        $$('.mermaid-block.p1c-diagram-full .mermaid-view')[0];
      if (view) {
        diagramPan = { view, x: point.x, y: point.y, left: view.scrollLeft, top: view.scrollTop, id };
      }
    }
    if (!diagramPointers.size) resetDiagramGestures();
  };
  editorHost.addEventListener('pointerup', endDiagramPointer);
  editorHost.addEventListener('pointercancel', endDiagramPointer);

  editorHost.addEventListener('wheel', (e) => {
    const view = e.target.closest && e.target.closest('.mermaid-view');
    if (!view) return;
    const block = view.closest('.mermaid-block');
    if (!block || !block.classList.contains('p1c-diagram-full') || !e.deltaY) return;
    e.preventDefault();
    setDiagramZoom(block, nextDiagramZoom(diagramZoom(block), e.deltaY < 0 ? 0.25 : -0.25));
  }, { passive: false });

  editorHost.addEventListener('dblclick', (e) => {
    const view = e.target.closest && e.target.closest('.mermaid-view');
    if (!view) return;
    const block = view.closest('.mermaid-block');
    if (!block || !block.classList.contains('p1c-diagram-full')) return;
    e.preventDefault();
    setDiagramZoom(block, 1);
  });
}

export function bootstrapDiagram() {
  bindDiagramEvents();
  decorateDiagrams();
}
