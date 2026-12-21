/* Markdown 变更网关：统一当前文档读取、源码/渲染双模式写回与提交收尾。
   - 默认当前文本：源码模式取 sourceArea.value，渲染模式取 serialize()（p1g / lint 语义）。
   - canonical 选项：走 history.currentMd()，解码图片占位符并还原文档换行符（p1h 语义）。 */
import { State, sourceArea, toast, markDirty } from '../core.js';
import { serialize } from '../serialize.js';
import { commitHistory, currentMd } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { loadMarkdown } from '../parser.js';
import { blockAtNode } from '../ui/dom.js';

export function currentMarkdown(options = {}) {
  if (options && options.canonical) return currentMd();
  return State.sourceMode ? sourceArea.value : serialize();
}

export function getBlockAtNode(node) {
  return blockAtNode(node);
}

/** 只负责把新文本写入当前编辑模式，不触发脏标记/草稿/历史等副作用。 */
export function commitSourceOrRender(next, options = {}) {
  if (State.sourceMode) {
    const pos = sourceArea.selectionStart;
    sourceArea.value = next;
    const end = Math.min(next.length, pos);
    sourceArea.setSelectionRange(end, end);
    return;
  }
  loadMarkdown(next, true);
  if (options && options.markSerializedDirty) State._serDirty = true;
}

export function commitMarkdown(next, label, options = {}) {
  const before = currentMarkdown(options);
  if (!next || next === before) {
    toast('没有需要修改的内容');
    return false;
  }
  commitSourceOrRender(next, options);
  markDirty();
  saveDraft();
  commitHistory('struct');
  if (label) toast('已' + label);
  return true;
}