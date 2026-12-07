/* P1-G：快速修改、文字样式、右键菜单扩展入口。
   这一层负责把纯函数接到编辑器选区/命令系统上；
   纯结构变换放在 easy-modify.js，纯样式白名单放在 text-stylize.js。 */
import { $, editor, sourceArea, State, toast, markDirty } from './core.js';
import { cmd, buildMenus, parseHot } from './commands.js';
import { Cmds, setCmdMap } from './commands/registry.js';
import { activeBlock, getCaret, rerenderBlock, invalidateTextNodes, ensureColResizer, isTextBlock, scheduleMutate } from './caret.js';
import { activeCell } from './table-dom.js';
import { copyText } from './line-type.js';
import { nodeToMd, topBlocks, serialize } from './serialize.js';
import { commitHistory } from './history.js';
import { saveDraft } from './io/drafts.js';
import { loadMarkdown } from './parser.js';
import { changeHeadingLevels, addFenceLanguage, replaceFenceLanguage, unwrapBlockMarkdown, headingPathAt, headingCount } from './easy-modify.js';
import { stylizeInlineMarkdown, applyTextStyle, textStyleLabel, TEXT_STYLE_OPS } from './text-stylize.js';
import { registerContextMenuItem, unregisterContextMenuItem, listContextMenuItems, getContextMenuItem, registerMenuPlugin, unregisterMenuPlugin, listMenuPlugins } from './menu-registry.js';

export { registerContextMenuItem, unregisterContextMenuItem, listContextMenuItems, getContextMenuItem, registerMenuPlugin, unregisterMenuPlugin, listMenuPlugins } from './menu-registry.js';
export { changeHeadingLevels, addFenceLanguage, replaceFenceLanguage, unwrapBlockMarkdown, headingPathAt, headingCount } from './easy-modify.js';
export { stylizeInlineMarkdown, textStyleLabel, TEXT_STYLE_OPS } from './text-stylize.js';

let registered = false;
let easyModalBound = false;

function currentMarkdown() {
  return State.sourceMode ? sourceArea.value : serialize();
}

function commitMarkdown(next, label) {
  const before = currentMarkdown();
  if (!next || next === before) {
    toast('没有需要修改的内容');
    return false;
  }
  if (State.sourceMode) {
    const pos = sourceArea.selectionStart;
    sourceArea.value = next;
    const end = Math.min(next.length, pos);
    sourceArea.setSelectionRange(end, end);
  } else {
    loadMarkdown(next, true);
  }
  markDirty();
  saveDraft();
  commitHistory('struct');
  if (label) toast('已' + label);
  return true;
}

function selectionInEditor() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  return range;
}

function blockAtNode(node) {
  const el = node && node.nodeType === 3 ? node.parentElement : node;
  return el && el.closest ? el.closest('.md-block') : null;
}

function currentDocOffset() {
  if (State.sourceMode) return sourceArea.selectionStart;
  const block = activeBlock();
  if (!block) return 0;
  let offset = 0;
  const blocks = topBlocks();
  for (const b of blocks) {
    if (b === block) break;
    offset += nodeToMd(b).length + 2;
  }
  const caret = getCaret(block);
  return offset + (caret ? caret.s : 0);
}

export function easyHeadingUp() {
  const md = currentMarkdown();
  if (!headingCount(md)) { toast('当前文档没有标题'); return false; }
  return commitMarkdown(changeHeadingLevels(md, -1), '提升全部标题');
}

export function easyHeadingDown() {
  const md = currentMarkdown();
  if (!headingCount(md)) { toast('当前文档没有标题'); return false; }
  return commitMarkdown(changeHeadingLevels(md, 1), '降低全部标题');
}

export function easyFillFenceLanguage(language) {
  const target = String(language || '').trim();
  if (!target) { toast('请输入目标语言'); return false; }
  return commitMarkdown(addFenceLanguage(currentMarkdown(), target), '补全代码块语言');
}

export function easyReplaceFenceLanguage(source, target) {
  const from = String(source || '').trim();
  const to = String(target || '').trim();
  if (!to) { toast('请输入目标语言'); return false; }
  return commitMarkdown(replaceFenceLanguage(currentMarkdown(), from, to), '替换代码块语言');
}

export function easyUnwrapBlock() {
  const block = activeBlock();
  if (!block) { toast('请先把光标放到要解包的块'); return false; }
  const src = nodeToMd(block);
  const next = unwrapBlockMarkdown(src);
  if (next === src) { toast('当前块没有可解包的外层'); return false; }
  rerenderBlock(block, next, 0, next.length);
  markDirty();
  saveDraft();
  commitHistory('struct');
  toast('已解包当前块');
  return true;
}

export async function easyCopyPath() {
  const md = currentMarkdown();
  const path = headingPathAt(md, currentDocOffset(), State.filename || 'untitled.md');
  try { await copyText(path); toast('已复制：' + path); return path; }
  catch (e) { toast('复制失败：' + (e.message || e)); return false; }
}

export function openEasyModify() {
  ensureEasyModal();
  const mask = $('#easy-modify-modal');
  if (mask) mask.classList.add('show');
}

function ensureEasyModal() {
  if ($('#easy-modify-modal')) return;
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.id = 'easy-modify-modal';
  mask.innerHTML = '<div class="modal easy-modify-modal"><div class="modal-head">快速修改</div><div class="modal-body">' +
    '<div class="easy-section"><div class="easy-title">标题层级</div><div class="easy-row"><button class="btn" data-easy="heading-up">全部提升</button><button class="btn" data-easy="heading-down">全部降低</button><span class="easy-hint">H6 再降低会变成正文</span></div></div>' +
    '<div class="easy-section"><div class="easy-title">代码块语言</div><div class="easy-row"><input id="easy-fence-target" class="inp" value="javascript" placeholder="目标语言"><button class="btn" data-easy="fence-fill">补全空语言</button></div><div class="easy-row"><input id="easy-fence-source" class="inp" placeholder="原语言（可空）"><button class="btn" data-easy="fence-replace">替换语言</button></div></div>' +
    '<div class="easy-section"><div class="easy-title">当前块</div><div class="easy-row"><button class="btn" data-easy="unwrap">解包外层</button><button class="btn" data-easy="copy-path">复制标题路径</button></div></div>' +
    '</div><div class="modal-foot"><button class="btn" data-easy="close">关闭</button></div></div>';
  document.body.appendChild(mask);
  if (!easyModalBound) {
    easyModalBound = true;
    mask.addEventListener('click', async e => {
      if (e.target === mask || e.target.closest('[data-easy="close"]')) { mask.classList.remove('show'); return; }
      const action = e.target.closest('[data-easy]')?.dataset.easy;
      if (!action) return;
      if (action === 'heading-up') easyHeadingUp();
      else if (action === 'heading-down') easyHeadingDown();
      else if (action === 'fence-fill') easyFillFenceLanguage($('#easy-fence-target')?.value);
      else if (action === 'fence-replace') easyReplaceFenceLanguage($('#easy-fence-source')?.value, $('#easy-fence-target')?.value);
      else if (action === 'unwrap') easyUnwrapBlock();
      else if (action === 'copy-path') await easyCopyPath();
    });
  }
}

function styledSpanFor(node, root) {
  let el = node && node.nodeType === 3 ? node.parentElement : node;
  while (el && el !== root) {
    if (el.tagName === 'SPAN' && el.getAttribute('style')) {
      const cls = el.classList;
      if (!cls.contains('md-marker') && !cls.contains('md-hidden') && !cls.contains('md-img') && !cls.contains('math-inline') && !cls.contains('math-block-inline')) return el;
    }
    el = el.parentElement;
  }
  return null;
}
function unwrapElement(el) {
  const parent = el.parentNode;
  if (!parent) return null;
  const first = el.firstChild;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
  return first;
}
function stylizeDomRange(range, root, op, value) {
  const startSpan = styledSpanFor(range.startContainer, root);
  const endSpan = styledSpanFor(range.endContainer, root);
  const span = startSpan && startSpan === endSpan ? startSpan : null;
  if (span) {
    const next = applyTextStyle(span.getAttribute('style') || '', op, value);
    if (next) {
      span.setAttribute('style', next);
      range.selectNodeContents(span);
    } else {
      const first = unwrapElement(span);
      if (first && first.parentNode) {
        try { range.setStart(first, 0); range.setEndAfter(first.parentNode.lastChild || first); } catch (e) {}
      }
    }
    return true;
  }
  if (op === 'clear') {
    const spans = Array.from(root.querySelectorAll('span[style]')).filter(el => {
      try { return range.intersectsNode(el); } catch (e) { return false; }
    });
    if (!spans.length) return false;
    spans.forEach(unwrapElement);
    return true;
  }
  const style = applyTextStyle('', op, value);
  if (!style) return false;
  const el = document.createElement('span');
  el.setAttribute('style', style);
  try { range.surroundContents(el); }
  catch (e) {
    const frag = range.extractContents();
    el.appendChild(frag);
    range.insertNode(el);
  }
  range.selectNodeContents(el);
  return true;
}

/** 在编辑器选区/表格单元格/源码模式上应用文字样式。 */
export function stylizeSelection(op, value) {
  if (!TEXT_STYLE_OPS[op]) return false;
  const label = textStyleLabel(op);
  if (State.sourceMode) {
    const s = sourceArea.selectionStart, e = sourceArea.selectionEnd;
    if (s === e) { toast('请先选中文本'); return false; }
    const result = stylizeInlineMarkdown(sourceArea.value, s, e, op, value);
    if (!result.changed) { toast('选中文本没有可处理的样式'); return false; }
    sourceArea.value = result.text;
    sourceArea.setSelectionRange(result.start, result.end);
    markDirty(); saveDraft(); commitHistory('struct');
    toast('已' + label);
    return true;
  }
  const range = selectionInEditor();
  if (!range) { toast('请先选中文本'); return false; }
  const cell = activeCell();
  const inCell = !!(cell && cell.contains(range.startContainer) && cell.contains(range.endContainer));
  const sb = blockAtNode(range.startContainer);
  const eb = blockAtNode(range.endContainer);
  if (!inCell && (!sb || sb !== eb || !isTextBlock(sb))) { toast('请在同一个段落或单元格内选择文本'); return false; }
  const root = inCell ? cell : sb;
  const changed = stylizeDomRange(range, root, op, value);
  if (!changed) { toast('选中文本没有可处理的样式'); return false; }
  // DOM 结构变化后必须清掉 caret 的文本节点缓存，否则下一次 setCaret/选区
  // 会引用已脱离文档的旧 textNode，表现为光标突然回到块首。
  invalidateTextNodes(root);
  if (inCell) ensureColResizer(cell);
  scheduleMutate();
  markDirty(); saveDraft(); commitHistory('struct');
  toast('已' + label);
  return true;
}

function registerCommand(id, title, run, hot = '') {
  const item = cmd(id, title, hot, run);
  item._hot = parseHot(hot);
  return item;
}

function registerContextItems() {
  registerContextMenuItem({ id: 'easy-modify', label: '快速修改…', command: 'easyModify', contexts: ['editor'], order: 20, icon: '⚡' });
  registerContextMenuItem({ id: 'easy-copy-path', label: '复制标题路径', command: 'easyCopyPath', contexts: ['editor'], order: 21, icon: '🔗' });
  registerContextMenuItem({ id: 'easy-unwrap-block', label: '解包当前块', command: 'easyUnwrapBlock', contexts: ['editor'], order: 22, icon: '📦' });
  registerContextMenuItem({
    id: 'copy-relative-link',
    label: '复制相对链接',
    contexts: ['file', 'asset'],
    order: 20,
    icon: '🔗',
    run: async ({ entry, path, kind }) => {
      const link = kind === 'asset' ? '![' + entry.name + '](' + path + ')' : '[' + entry.name + '](' + path + ')';
      try { await copyText(link); toast('已复制相对链接'); }
      catch (e) { toast('复制失败：' + (e.message || e)); }
    },
  });
}

export function bootstrapP1G() {
  if (!registered) {
    registered = true;
    registerCommand('easyModify', '快速修改…', openEasyModify);
    registerCommand('easyHeadingUp', '快速修改：全部标题提升', easyHeadingUp);
    registerCommand('easyHeadingDown', '快速修改：全部标题降低', easyHeadingDown);
    registerCommand('easyUnwrapBlock', '快速修改：解包当前块', easyUnwrapBlock);
    registerCommand('easyCopyPath', '快速修改：复制标题路径', easyCopyPath);
    registerCommand('styleSuper', '文字样式：上标', () => stylizeSelection('superscript'));
    registerCommand('styleSub', '文字样式：下标', () => stylizeSelection('subscript'));
    registerCommand('styleFontUp', '文字样式：增大字号', () => stylizeSelection('font-up'));
    registerCommand('styleFontDown', '文字样式：减小字号', () => stylizeSelection('font-down'));
    registerCommand('styleSpacingUp', '文字样式：增大字距', () => stylizeSelection('spacing-up'));
    registerCommand('styleSpacingDown', '文字样式：减小字距', () => stylizeSelection('spacing-down'));
    registerCommand('styleClear', '文字样式：清除样式', () => stylizeSelection('clear'));
    registerContextItems();
  }
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  ensureEasyModal();
  buildMenus();
}
