/* P1-A 文本转换：把选区文本接到纯 text-transform 规则，只改可见文本。 */
import { $, State, editor, sourceArea, toast, markDirty } from '../core.js';
import { activeBlock, isTextBlock, getCaret, setCaret, rerenderBlock, cellRender, invalidateTextNodes, ensureColResizer, rerenderCode, scheduleMutate, offsetFromCaret } from '../caret.js';
import { activeCell } from '../table-dom.js';
import { nodeToMd } from '../serialize.js';
import { commitHistory } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { TEXT_TRANSFORMS } from '../text-transform.js';
import { getBlockAtNode as blockAtNode } from './markdown-gateway.js';
import { cmd } from '../commands/registry.js';

function selectedRange() {
  const sel = getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  return range;
}
function transformCellSelection(cell, fn) {
  const caret = getCaret(cell);
  if (!caret || caret.s === caret.e) return false;
  const src = nodeToMd(cell);
  const selected = src.slice(caret.s, caret.e);
  const out = fn(selected);
  if (out === selected) return false;
  const next = src.slice(0, caret.s) + out + src.slice(caret.e);
  cell.innerHTML = cellRender(next);
  invalidateTextNodes(cell);
  ensureColResizer(cell);
  setCaret(cell, caret.s, caret.s + out.length);
  scheduleMutate();
  return true;
}
function transformCodeSelection(block, fn) {
  const code = $('code', block);
  if (!code) return false;
  const caret = getCaret(code);
  if (!caret || caret.s === caret.e) return false;
  const src = code.textContent;
  const selected = src.slice(caret.s, caret.e);
  const out = fn(selected);
  if (out === selected) return false;
  rerenderCode(block, src.slice(0, caret.s) + out + src.slice(caret.e), caret.s + out.length);
  return true;
}
function transformBlockSelection(block, fn) {
  const caret = getCaret(block);
  if (!caret || caret.s === caret.e) return false;
  const src = nodeToMd(block);
  const selected = src.slice(caret.s, caret.e);
  const out = fn(selected);
  if (out === selected) return false;
  rerenderBlock(block, src.slice(0, caret.s) + out + src.slice(caret.e), caret.s, caret.s + out.length);
  return true;
}
function transformMultiSelection(range, fn) {
  const sb = blockAtNode(range.startContainer);
  const eb = blockAtNode(range.endContainer);
  if (!sb || !eb || sb === eb) return false;
  const blocks = [];
  let cur = sb;
  while (cur && cur !== eb) { blocks.push(cur); cur = cur.nextElementSibling; }
  blocks.push(eb);
  const startOffset = sb.contains(range.startContainer) ? offsetFromCaret(sb, range.startContainer, range.startOffset) : 0;
  const endOffset = eb.contains(range.endContainer) ? offsetFromCaret(eb, range.endContainer, range.endOffset) : nodeToMd(eb).length;
  let changed = false;
  blocks.forEach(b => {
    if (!isTextBlock(b)) return;
    const src = nodeToMd(b);
    let s = 0, e = src.length;
    if (b === sb) s = startOffset;
    if (b === eb) e = endOffset;
    if (e <= s) return;
    const selected = src.slice(s, e);
    const out = fn(selected);
    if (out === selected) return;
    rerenderBlock(b, src.slice(0, s) + out + src.slice(e), s, s + out.length);
    changed = true;
  });
  return changed;
}

export function transformTextSelection(mode) {
  const item = TEXT_TRANSFORMS[mode];
  if (!item) return false;
  const fn = item.run;
  if (State.sourceMode) {
    const start = sourceArea.selectionStart, end = sourceArea.selectionEnd;
    if (start === end) { toast('请先选中文本'); return false; }
    const selected = sourceArea.value.slice(start, end);
    const out = fn(selected);
    if (out === selected) { toast('选中文本没有需要转换的内容'); return false; }
    sourceArea.setRangeText(out, start, end, 'select');
    markDirty(); saveDraft(); commitHistory('struct');
    toast('已' + item.label);
    return true;
  }
  const range = selectedRange();
  if (!range) { toast('请先选中文本'); return false; }
  const cell = activeCell();
  let changed = false;
  if (cell && cell.contains(range.startContainer) && cell.contains(range.endContainer)) {
    changed = transformCellSelection(cell, fn);
  } else {
    const sb = blockAtNode(range.startContainer);
    const eb = blockAtNode(range.endContainer);
    if (sb && eb && sb === eb) {
      if (sb.dataset.type === 'codeblock') changed = transformCodeSelection(sb, fn);
      else if (isTextBlock(sb)) changed = transformBlockSelection(sb, fn);
    } else if (sb && eb) {
      changed = transformMultiSelection(range, fn);
    }
  }
  if (!changed) { toast('选中文本没有需要转换的内容'); return false; }
  markDirty(); saveDraft(); commitHistory('struct');
  toast('已' + item.label);
  return true;
}

export function registerTextTransformCommands() {
  cmd('textUpper', '文本转换：转为大写', 'Ctrl+Alt+U', () => transformTextSelection('upper'));
  cmd('textLower', '文本转换：转为小写', 'Ctrl+Alt+L', () => transformTextSelection('lower'));
  cmd('textTitle', '文本转换：单词首字母大写', '', () => transformTextSelection('title'));
  cmd('textFullWidth', '文本转换：转为全角', '', () => transformTextSelection('fullWidth'));
  cmd('textHalfWidth', '文本转换：转为半角', '', () => transformTextSelection('halfWidth'));
  cmd('textSortLines', '文本转换：按行排序', '', () => transformTextSelection('sortLines'));
  cmd('textUniqueLines', '文本转换：按行去重', '', () => transformTextSelection('uniqueLines'));
  cmd('textTrimEnds', '文本转换：去除行尾空格', '', () => transformTextSelection('trimLineEnds'));
}

export function bootstrapTextTransform() {
  registerTextTransformCommands();
}
