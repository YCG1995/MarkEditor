/* P1-C：围栏增强、Mermaid 图表增强与多关键词搜索入口。
   围栏与图表都只改视图类/内联样式，不把工具条写进 Markdown。 */
import { $, $$, editorHost, toast, State } from './core.js';
import { rerenderCode } from './caret.js';
import { commitHistory } from './history.js';
import { saveDraft } from './io/drafts.js';
import { renderMermaidBlock } from './block-build.js';
import { on } from './events.js';
import { bindFileSearchMulti } from './commands/search.js';
import { formatCode, clampDiagramZoom } from './p1c-utils.js';
import { exportFenceSvg } from './fence-actions.js';

export { formatCode, clampDiagramZoom };

function codeOf(block) { return $('code', block); }
function diagramOf(block) { return $('.mermaid-svg svg', block); }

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

function setPressed(button, on) {
  if (!button) return;
  button.classList.toggle('on', on);
  button.setAttribute('aria-pressed', String(on));
}

/* ---------- 围栏增强 ---------- */
function syncCodeTools(block) {
  const code = codeOf(block);
  if (!code) return;
  const tools = $('.p1c-code-tools', block);
  if (!tools) return;
  setPressed($('[data-p1c-code="ln"]', tools), code.classList.contains('show-ln'));
  setPressed($('[data-p1c-code="wrap"]', tools), !code.classList.contains('code-nowrap'));
  const fold = $('[data-p1c-code="fold"]', tools);
  if (fold) {
    fold.textContent = block.classList.contains('p1c-code-folded') ? '展开' : '折叠';
    fold.classList.toggle('on', block.classList.contains('p1c-code-folded'));
  }
}

function addCodeTools(block) {
  if (!block || block.dataset.type !== 'codeblock') return;
  const actions = $('.code-actions', block);
  if (!actions) return;
  let tools = $('.p1c-code-tools', actions);
  if (!tools) {
    tools = document.createElement('span');
    tools.className = 'p1c-code-tools';
    tools.innerHTML =
      '<button type="button" class="code-tool" data-p1c-code="ln" title="显示/隐藏行号" aria-label="显示或隐藏行号">行号</button>' +
      '<button type="button" class="code-tool" data-p1c-code="wrap" title="自动换行/横向滚动" aria-label="切换自动换行">换行</button>' +
      '<button type="button" class="code-tool" data-p1c-code="fold" title="折叠/展开长代码" aria-label="折叠或展开代码">折叠</button>' +
      '<button type="button" class="code-tool" data-p1c-code="format" title="格式化 JSON / 去除行尾空格" aria-label="整理代码">整理</button>';
    actions.appendChild(tools);
  }
  applyCodePrefs(block);
}

function applyCodePrefs(block) {
  const code = codeOf(block);
  if (!code) return;
  if (block.dataset.p1cLn === '1') code.classList.add('show-ln');
  else if (block.dataset.p1cLn === '0') code.classList.remove('show-ln');
  // 与 Typora 一致：代码块默认横向滚动、不自动换行；显式选择“换行”的块才折行。
  if (block.dataset.p1cWrap === 'wrap') code.classList.remove('code-nowrap');
  else code.classList.add('code-nowrap');
  syncCodeTools(block);
  syncLineGutter(block);
}

/* 默认不换行时，行号放进独立 gutter：pre 横向滚动，gutter 不随代码滚动，
   避免长命令行滚到右侧后行号一起消失。换行模式仍使用行内伪元素行号。 */
function syncLineGutter(block) {
  const code = codeOf(block);
  if (!code) return;
  const useGutter = code.classList.contains('show-ln') && code.classList.contains('code-nowrap');
  let gutter = $('.ln-gutter', block);
  if (!useGutter) {
    if (gutter) gutter.remove();
    block.classList.remove('has-ln-gutter');
    return;
  }
  if (!gutter) {
    gutter = document.createElement('div');
    gutter.className = 'ln-gutter';
    gutter.setAttribute('aria-hidden', 'true');
    block.insertBefore(gutter, block.firstChild);
  }
  // 移动端工具条在文档流里会撑高代码块，gutter 不能固定写 top:16，要贴住 pre 的实际顶部。
  const pre = $('pre', block);
  if (pre) {
    const top = Math.max(0, pre.getBoundingClientRect().top - block.getBoundingClientRect().top) + 16;
    gutter.style.top = top + 'px';
  }
  const lines = Array.from(code.children).filter((el) => el.classList && el.classList.contains('ln'));
  if (gutter.dataset.count !== String(lines.length)) {
    const frag = document.createDocumentFragment();
    for (let i = 1; i <= lines.length; i++) {
      const num = document.createElement('span');
      num.textContent = String(i);
      frag.appendChild(num);
    }
    gutter.replaceChildren(frag);
    gutter.dataset.count = String(lines.length);
  }
  block.classList.add('has-ln-gutter');
}

let gutterFrame = 0;
const gutterPending = new Set();
function scheduleLineGutter(block) {
  if (!block) return;
  gutterPending.add(block);
  if (gutterFrame) return;
  gutterFrame = requestAnimationFrame(() => {
    gutterFrame = 0;
    const blocks = Array.from(gutterPending);
    gutterPending.clear();
    blocks.forEach(syncLineGutter);
  });
}

export function formatCodeBlock(block) {
  const code = codeOf(block);
  if (!code) return false;
  if (State.view && State.view.readOnly) { toast('只读模式下不能整理代码'); return false; }
  const before = code.textContent;
  const result = formatCode(before, block.dataset.lang || '');
  if (result.text === before) {
    toast(result.kind === 'json' ? 'JSON 已是格式化状态' : '代码无需整理');
    return false;
  }
  rerenderCode(block, result.text);
  applyCodePrefs(block);
  commitHistory('struct');
  saveDraft();
  if (result.kind === 'json') toast('已格式化 JSON');
  else if (!result.ok) toast('JSON 解析失败，已去除行尾空格');
  else toast('已整理：去除行尾空格与首尾空行');
  return true;
}

function handleCodeAction(block, action) {
  const code = codeOf(block);
  if (!code) return;
  if (action === 'ln') {
    const on = !code.classList.contains('show-ln');
    code.classList.toggle('show-ln', on);
    block.dataset.p1cLn = on ? '1' : '0';
    applyCodePrefs(block);
  } else if (action === 'wrap') {
    const nowrap = !code.classList.contains('code-nowrap');
    code.classList.toggle('code-nowrap', nowrap);
    block.dataset.p1cWrap = nowrap ? 'nowrap' : 'wrap';
    applyCodePrefs(block);
  } else if (action === 'fold') {
    const folded = block.classList.toggle('p1c-code-folded');
    block.dataset.p1cFold = folded ? '1' : '0';
    applyCodePrefs(block);
  } else if (action === 'format') {
    formatCodeBlock(block);
  }
}

/* ---------- Mermaid 图表增强 ---------- */
function diagramZoom(block) {
  return clampDiagramZoom(block.dataset.p1cZoom || 1);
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

function setDiagramZoom(block, value) {
  block.dataset.p1cZoom = String(clampDiagramZoom(value));
  applyDiagramZoom(block);
}

function closeDiagramFullscreen() {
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
  if (action === 'in') setDiagramZoom(block, zoom + 0.25);
  else if (action === 'out') setDiagramZoom(block, zoom - 0.25);
  else if (action === 'reset') setDiagramZoom(block, 1);
  else if (action === 'fit') toggleDiagramFullscreen(block);
  else if (action === 'export') exportFenceSvg(block);
  else if (action === 'retry') retryDiagram(block);
}

/* ---------- 事件与引导 ---------- */
export function decorateP1C(root = editorHost) {
  if (!root || !root.querySelectorAll) return;
  $$('.codeblock', root).forEach(addCodeTools);
  $$('.mermaid-block', root).forEach(addDiagramTools);
}

let decorateFrame = 0;
function scheduleDecorate() {
  if (decorateFrame) return;
  decorateFrame = requestAnimationFrame(() => {
    decorateFrame = 0;
    decorateP1C();
  });
}

function bindCodeEvents() {
  editorHost.addEventListener('input', (e) => {
    const block = e.target && e.target.closest && e.target.closest('.codeblock');
    if (block) scheduleLineGutter(block);
  });
  editorHost.addEventListener('click', (e) => {
    const button = e.target.closest && e.target.closest('[data-p1c-code]');
    if (!button) return;
    const block = button.closest('.codeblock');
    if (!block) return;
    e.preventDefault();
    handleCodeAction(block, button.dataset.p1cCode);
  });
  editorHost.addEventListener('me:code-rerendered', (e) => {
    const block = e.target.closest && e.target.closest('.codeblock');
    if (block) applyCodePrefs(block);
  });
}

function bindDiagramEvents() {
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
      setDiagramZoom(block, diagramZoom(block) + 0.25);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setDiagramZoom(block, diagramZoom(block) - 0.25);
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
    setDiagramZoom(block, diagramZoom(block) + (e.deltaY < 0 ? 0.25 : -0.25));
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

export function bootstrapP1C() {
  bindCodeEvents();
  bindDiagramEvents();
  bindFileSearchMulti();
  // 标签切换会换入新的 #editor；全屏块可能已脱离文档，必须解除 body 滚动锁。
  on('load:after-structure', () => {
    closeDiagramFullscreen();
    decorateP1C();
  });
  decorateP1C();
  const observer = new MutationObserver((records) => {
    let relevant = false;
    for (const record of records) {
      for (const node of record.addedNodes || []) {
        if (node.nodeType !== 1) continue;
        if (node.matches && (node.matches('.codeblock,.mermaid-block') || node.querySelector('.codeblock,.mermaid-block'))) {
          relevant = true;
          break;
        }
      }
      if (relevant) break;
    }
    if (relevant) scheduleDecorate();
  });
  observer.observe(editorHost, { childList: true, subtree: true });
}
