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
  syncCodeTools(block);
}

function applyCodePrefs(block) {
  const code = codeOf(block);
  if (!code) return;
  if (block.dataset.p1cLn === '1') code.classList.add('show-ln');
  else if (block.dataset.p1cLn === '0') code.classList.remove('show-ln');
  if (block.dataset.p1cWrap === 'nowrap') code.classList.add('code-nowrap');
  else if (block.dataset.p1cWrap === 'wrap') code.classList.remove('code-nowrap');
  syncCodeTools(block);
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
    syncCodeTools(block);
  } else if (action === 'wrap') {
    const nowrap = !code.classList.contains('code-nowrap');
    code.classList.toggle('code-nowrap', nowrap);
    block.dataset.p1cWrap = nowrap ? 'nowrap' : 'wrap';
    syncCodeTools(block);
  } else if (action === 'fold') {
    const folded = block.classList.toggle('p1c-code-folded');
    block.dataset.p1cFold = folded ? '1' : '0';
    syncCodeTools(block);
  } else if (action === 'format') {
    formatCodeBlock(block);
  }
}

/* ---------- Mermaid 图表增强 ---------- */
function diagramZoom(block) {
  return clampDiagramZoom(block.dataset.p1cZoom || 1);
}

function applyDiagramZoom(block) {
  const svg = diagramOf(block);
  const zoom = diagramZoom(block);
  if (svg) {
    if (zoom === 1) {
      svg.style.removeProperty('width');
      svg.style.removeProperty('max-width');
    } else {
      svg.style.width = Math.round(zoom * 100) + '%';
      svg.style.maxWidth = 'none';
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
  $$('.mermaid-block.p1c-diagram-full').forEach((block) => {
    block.classList.remove('p1c-diagram-full');
    syncDiagramTools(block);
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
  syncDiagramTools(block);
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
      addDiagramTools(block);
      applyDiagramZoom(block);
    }
  });
  editorHost.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('.mermaid-block.p1c-diagram-full')) {
      e.preventDefault();
      closeDiagramFullscreen();
    }
  }, true);
  let pan = null;
  editorHost.addEventListener('pointerdown', (e) => {
    const view = e.target.closest && e.target.closest('.mermaid-view');
    if (!view || e.button !== 0) return;
    const block = view.closest('.mermaid-block');
    if (!block || diagramZoom(block) <= 1 || block.classList.contains('p1c-diagram-full')) return;
    pan = { view, x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop, id: e.pointerId };
    try { view.setPointerCapture(e.pointerId); } catch (err) {}
    view.classList.add('p1c-diagram-panning');
    e.preventDefault();
  });
  editorHost.addEventListener('pointermove', (e) => {
    if (!pan || e.pointerId !== pan.id) return;
    pan.view.scrollLeft = pan.left - (e.clientX - pan.x);
    pan.view.scrollTop = pan.top - (e.clientY - pan.y);
  });
  const endPan = () => {
    if (!pan) return;
    pan.view.classList.remove('p1c-diagram-panning');
    pan = null;
  };
  editorHost.addEventListener('pointerup', endPan);
  editorHost.addEventListener('pointercancel', endPan);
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
