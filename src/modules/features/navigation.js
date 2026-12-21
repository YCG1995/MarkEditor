/* P1-A 光标历史：记录块内光标位置，支持后退/前进与按文档重置。 */
import { State, toast } from '../core.js';
import { topBlocks } from '../serialize.js';
import { editableRoot, getCaret, focusBlock } from '../caret.js';
import { flash } from '../ui/flash.js';
import { cmd } from '../commands/registry.js';
import { docKey, activeTopBlock } from './document-context.js';

const MAX_CURSOR_STEPS = 80;
const cursorHistories = new Map();
let cursorRecordTimer = 0;
let lastCursorRecordAt = 0;
let suppressCursorRecordUntil = 0;

function cursorHistory() {
  const key = docKey();
  let h = cursorHistories.get(key);
  if (!h) { h = { stack: [], idx: -1 }; cursorHistories.set(key, h); }
  return h;
}
function currentCursorPos() {
  const block = activeTopBlock();
  if (!block) return null;
  const blocks = topBlocks();
  const index = blocks.indexOf(block);
  if (index < 0) return null;
  const root = editableRoot(block);
  const caret = getCaret(root);
  if (!caret) return null;
  return { index, offset: caret.s, ts: Date.now() };
}
export function noteCursor(force) {
  if (State.sourceMode) return;
  const now = Date.now();
  if (now < suppressCursorRecordUntil) return;
  const pos = currentCursorPos();
  if (!pos) return;
  const h = cursorHistory();
  const last = h.stack[h.idx];
  if (!force && last && last.index === pos.index && Math.abs(last.offset - pos.offset) < 8 && now - lastCursorRecordAt < 1500) return;
  if (last && last.index === pos.index && last.offset === pos.offset) return;
  if (h.idx < h.stack.length - 1) h.stack = h.stack.slice(0, h.idx + 1);
  h.stack.push(pos);
  if (h.stack.length > MAX_CURSOR_STEPS) h.stack.shift();
  h.idx = h.stack.length - 1;
  lastCursorRecordAt = now;
}
export function scheduleNoteCursor() {
  clearTimeout(cursorRecordTimer);
  cursorRecordTimer = setTimeout(() => noteCursor(false), 260);
}
function jumpCursor(pos) {
  if (!pos) return false;
  const blocks = topBlocks();
  const block = blocks[pos.index];
  if (!block) return false;
  suppressCursorRecordUntil = Date.now() + 700;
  block.scrollIntoView({ behavior: 'smooth', block: 'center' });
  focusBlock(block, pos.offset);
  flash(block);
  return true;
}

export function navBack() {
  const h = cursorHistory();
  noteCursor(true);
  if (h.idx <= 0) { toast('已经回到最早的光标位置'); return false; }
  h.idx--;
  const ok = jumpCursor(h.stack[h.idx]);
  if (ok) toast('光标后退');
  return ok;
}

export function navForward() {
  const h = cursorHistory();
  if (h.idx < 0 || h.idx >= h.stack.length - 1) { toast('已经到最新的光标位置'); return false; }
  h.idx++;
  const ok = jumpCursor(h.stack[h.idx]);
  if (ok) toast('光标前进');
  return ok;
}

export function resetCursorHistory() {
  cursorHistories.delete(docKey());
  lastCursorRecordAt = 0;
}

export function registerNavigationCommands() {
  cmd('navBack', '光标后退', 'Alt+Left', navBack);
  cmd('navForward', '光标前进', 'Alt+Right', navForward);
}

export function bindNavigationEvents() {
  document.addEventListener('selectionchange', scheduleNoteCursor);
}

export function bootstrapNavigation() {
  registerNavigationCommands();
  bindNavigationEvents();
}
