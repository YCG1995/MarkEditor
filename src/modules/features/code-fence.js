/* P1-C 代码围栏增强：行号/gutter、换行、折叠与整理代码，只改视图类与文档内容。 */
import { $, $$, State, editorHost, toast } from '../core.js';
import { rerenderCode } from '../caret.js';
import { commitHistory } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { formatCode } from '../p1c-utils.js';

function codeOf(block) { return $('code', block); }
function setPressed(button, on) {
  if (!button) return;
  button.classList.toggle('on', on);
  button.setAttribute('aria-pressed', String(on));
}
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

export function decorateCodeFences(root = editorHost) {
  if (!root || !root.querySelectorAll) return;
  $$('.codeblock', root).forEach(addCodeTools);
}

export function bindCodeEvents() {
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

export function bootstrapCodeFence() {
  bindCodeEvents();
  decorateCodeFences();
}
