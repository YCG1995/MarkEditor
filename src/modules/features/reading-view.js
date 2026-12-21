/* P0 阅读视图：只读/隐藏图片/非当前块模糊/右侧大纲开关、页面宽度与中文排版。 */
import { $, $$, State, editor, editorHost, sourceArea, toast, markDirty } from '../core.js';
import { cmd } from '../commands/registry.js';
import { refreshMenuChecks } from '../commands/menus.js';
import { activeBlock, isTextBlock, getCaret } from '../caret.js';
import { nodeToMd, serialize } from '../serialize.js';
import { loadMarkdown } from '../parser.js';
import { commitHistory } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { openPalette } from '../commands/search.js';
import { formatCjkSpacing } from '../cjk-format.js';
import { view } from './document-context.js';
import { refreshRightOutline } from './outline.js';

/* ---------- 中文排版 ---------- */
export function formatDocument() {
  if (view().readOnly) { toast('只读模式下不能修改文档'); return false; }
  if (State.sourceMode) {
    const src = sourceArea.value, out = formatCjkSpacing(src);
    if (out === src) { toast('排版没有需要调整的内容'); return false; }
    const pos = sourceArea.selectionStart;
    sourceArea.value = out;
    sourceArea.setSelectionRange(Math.min(pos, out.length), Math.min(pos, out.length));
    markDirty(); saveDraft(); commitHistory('struct'); toast('已优化中英文混排');
    return true;
  }
  const before = serialize(), after = formatCjkSpacing(before);
  if (after === before) { toast('排版没有需要调整的内容'); return false; }
  loadMarkdown(after, true);
  State._serDirty = true; markDirty(); saveDraft(); commitHistory('struct');
  toast('已优化中英文混排');
  return true;
}

/* ---------- 阅读视图开关 ---------- */
export function syncImageAlt() {
  if (!view().noImage) return;
  $$('.md-img', editor).forEach(w => {
    const img = $('img', w);
    if (img && !w.dataset.alt) w.dataset.alt = img.getAttribute('alt') || '图片';
  });
}

export function syncViewButtons() {
  const v = view();
  const set = (id, on) => { const el = document.getElementById(id); if (el) el.classList.toggle('on', !!on); };
  set('st-readonly', v.readOnly);
  set('st-noimage', v.noImage);
  set('st-blur', v.blur);
  set('st-rightoutline', v.rightOutline);
  const ro = $('#right-outline'); if (ro) ro.classList.toggle('show', v.rightOutline);
  const dock = $('#p0-actions'); if (dock) dock.classList.toggle('show', !!v.actionDock);
}

export function applyViewPrefs() {
  const v = view();
  document.body.classList.toggle('p0-readonly', v.readOnly);
  document.body.classList.toggle('p0-no-image', v.noImage);
  document.body.classList.toggle('p0-blur', v.blur);
  document.body.classList.toggle('p0-outline-open', v.rightOutline);
  if (editor) { try { editor.contentEditable = v.readOnly ? 'false' : 'true'; } catch (e) {} }
  if (sourceArea) sourceArea.readOnly = v.readOnly;
  syncImageAlt();
  syncViewButtons();
  refreshRightOutline();
}

export function toggleReadOnly(force) {
  const v = view(); v.readOnly = typeof force === 'boolean' ? force : !v.readOnly;
  applyViewPrefs(); saveDraft();
  toast(v.readOnly ? '已进入只读模式' : '已退出只读模式');
}
export function toggleNoImage(force) {
  const v = view(); v.noImage = typeof force === 'boolean' ? force : !v.noImage;
  applyViewPrefs(); saveDraft();
  toast(v.noImage ? '已隐藏图片（保留 alt 占位）' : '已显示图片');
}
export function toggleBlur(force) {
  const v = view(); v.blur = typeof force === 'boolean' ? force : !v.blur;
  applyViewPrefs(); saveDraft();
  toast(v.blur ? '已开启非当前块模糊' : '已关闭非当前块模糊');
}
export function toggleRightOutline(force) {
  const v = view(); v.rightOutline = typeof force === 'boolean' ? force : !v.rightOutline;
  applyViewPrefs(); saveDraft();
  if (v.rightOutline) refreshRightOutline();
  refreshMenuChecks();
}

/* ---------- 页面宽度 ---------- */
export function normalizePageWidth(px) {
  return Math.max(560, Math.min(1500, Math.round(Number(px) || 860)));
}

export function setPageWidthPx(px) {
  const n = normalizePageWidth(px);
  State.pageWidth = 'custom'; State.pageWidthPx = n;
  document.documentElement.style.setProperty('--paper-max', n + 'px');
  saveDraft(); refreshMenuChecks();
  const label = $('#p0-width-val'); if (label) label.textContent = n + 'px';
  const range = $('#p0-width-range'); if (range && +range.value !== n) range.value = String(n);
}

export function syncWidthSlider() {
  const range = $('#p0-width-range'), label = $('#p0-width-val');
  if (!range) return;
  const fallback = { narrow: 680, standard: 860, wide: 1100, full: 1500 };
  const value = State.pageWidthPx || fallback[State.pageWidth] || 860;
  range.value = String(value); if (label) label.textContent = value + 'px';
}

export function registerReadingViewBaseCommands() {
  cmd('mdPadding', '中文排版：中英文加空格', 'Ctrl+Alt+P', formatDocument);
}

export function registerReadingViewToggleCommands() {
  cmd('rightOutline', '右侧大纲', '', () => toggleRightOutline());
  cmd('readOnly', '只读模式', '', () => toggleReadOnly());
  cmd('noImage', '隐藏图片', '', () => toggleNoImage());
  cmd('blurMode', '非当前块模糊', '', () => toggleBlur());
}

export function bindReadingViewEvents() {
  // 只读拦截：浏览器层阻止输入；按钮类命令由各命令自己判断。
  editorHost.addEventListener('beforeinput', e => {
    if (view().readOnly) { e.preventDefault(); return; }
    if (e.inputType === 'insertText' && e.data === '/' && !State.composing) {
      const b = activeBlock();
      if (b && isTextBlock(b)) {
        const c = getCaret(b), src = nodeToMd(b), before = c ? src.slice(0, c.s) : '';
        if (!before.trim()) { e.preventDefault(); openPalette(); const inp = $('#cmdk-input'); if (inp) inp.placeholder = '输入命令名称…'; return; }
      }
    }
  }, true);
  editorHost.addEventListener('keydown', e => {
    if (!view().readOnly) return;
    const k = e.key; const mod = e.ctrlKey || e.metaKey;
    if (mod && ['c', 'a', 'f', 's'].includes(String(k).toLowerCase())) return;
    if (k === 'Tab' || k === 'Escape' || k.startsWith('Arrow') || k === 'Home' || k === 'End' || k === 'PageUp' || k === 'PageDown') return;
    if (k === 'Backspace' || k === 'Delete' || k === 'Enter' || k.length === 1) e.preventDefault();
  }, true);
  editorHost.addEventListener('paste', e => { if (view().readOnly) e.preventDefault(); }, true);
  editorHost.addEventListener('drop', e => { if (view().readOnly) e.preventDefault(); }, true);
  editorHost.addEventListener('cut', e => { if (view().readOnly) e.preventDefault(); }, true);
}

export function bootstrapReadingView() {
  registerReadingViewBaseCommands();
  registerReadingViewToggleCommands();
  applyViewPrefs();
  bindReadingViewEvents();
}
