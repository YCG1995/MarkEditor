/* P1-H：格式增强与表格格式操作。
   easy_modify 负责换行符/脚注重编号，text_stylize 负责颜色/背景/字体族；
   这里只做命令、弹窗和表格右键菜单接线。 */
import { $, sourceArea, State, toast, markDirty, saveSettings } from './core.js';
import { cmd, buildMenus } from './commands.js';
import { Cmds, setCmdMap } from './commands/registry.js';
import { activeCell } from './table-dom.js';
import { invalidateBlockMd } from './serialize.js';
import { commitHistory, currentMd } from './history.js';
import { saveDraft } from './io/drafts.js';
import { loadMarkdown } from './parser.js';
import { convertLineEndings, lineEndingName, renumberFootnotes } from './easy-modify.js';
import { stylizeSelection } from './p1g.js';
import { registerMenuPlugin } from './menu-registry.js';

let registered = false;
let modalBound = false;

function currentMarkdown() {
  return currentMd();
}

function commitMarkdown(next, label) {
  const before = currentMarkdown();
  if (!next || next === before) { toast('没有需要修改的内容'); return false; }
  if (State.sourceMode) {
    const pos = sourceArea.selectionStart;
    sourceArea.value = next;
    const end = Math.min(next.length, pos);
    sourceArea.setSelectionRange(end, end);
  } else {
    loadMarkdown(next, true);
  }
  markDirty(); saveDraft(); commitHistory('struct');
  if (label) toast('已' + label);
  return true;
}

export function easyConvertEol(mode) {
  const target = String(mode).toLowerCase() === 'crlf' ? 'crlf' : 'lf';
  if (!State.settings.markdown) State.settings.markdown = {};
  if (State.settings.markdown.eol === target) {
    toast('已经是 ' + (target === 'crlf' ? 'CRLF' : 'LF') + ' 换行');
    return false;
  }
  State.settings.markdown.eol = target;
  saveSettings();
  if (State.sourceMode) {
    const pos = sourceArea.selectionStart;
    sourceArea.value = convertLineEndings(sourceArea.value, target);
    const end = Math.min(sourceArea.value.length, pos);
    sourceArea.setSelectionRange(end, end);
  }
  markDirty();
  saveDraft();
  commitHistory('struct');
  toast('已转为 ' + (target === 'crlf' ? 'CRLF' : 'LF') + ' 换行');
  return true;
}

export function easyRenumberFootnotes() {
  const next = renumberFootnotes(currentMarkdown());
  return commitMarkdown(next, '重编号脚注');
}

function afterTableMove(block, label) {
  invalidateBlockMd(block);
  markDirty();
  saveDraft();
  commitHistory('struct');
  toast('已' + label);
  return true;
}

export function moveTableRow(delta) {
  const cell = activeCell();
  if (!cell) { toast('请先把光标放到表格单元格'); return false; }
  const tr = cell.parentElement;
  const tbody = tr && tr.parentElement;
  if (!tbody || tbody.tagName !== 'TBODY') { toast('表头行不能移动'); return false; }
  const rows = Array.from(tbody.rows || []);
  const index = rows.indexOf(tr);
  const target = rows[index + (delta < 0 ? -1 : 1)];
  if (index < 0 || !target) { toast(delta < 0 ? '已经是第一行' : '已经是最后一行'); return false; }
  if (delta < 0) tbody.insertBefore(tr, target);
  else tbody.insertBefore(tr, target.nextSibling);
  const block = cell.closest('.table-block');
  return afterTableMove(block, delta < 0 ? '上移当前行' : '下移当前行');
}

export function moveTableColumn(delta) {
  const cell = activeCell();
  if (!cell) { toast('请先把光标放到表格单元格'); return false; }
  const table = cell.closest('table');
  const col = cell.cellIndex;
  if (!table || col < 0) { toast('没有找到表格列'); return false; }
  const rows = Array.from(table.rows || []);
  const targetIndex = col + (delta < 0 ? -1 : 1);
  if (targetIndex < 0 || rows.some(row => !row.cells[targetIndex])) {
    toast(delta < 0 ? '已经是第一列' : '已经是最后一列');
    return false;
  }
  rows.forEach(row => {
    const moving = row.cells[col];
    const target = row.cells[targetIndex];
    if (!moving || !target) return;
    if (delta < 0) row.insertBefore(moving, target);
    else row.insertBefore(moving, target.nextSibling);
  });
  const block = cell.closest('.table-block');
  return afterTableMove(block, delta < 0 ? '左移当前列' : '右移当前列');
}

function styleValue(id, fallback) {
  const el = $('#' + id);
  if (!el) return fallback;
  const value = String(el.value || '').trim();
  return value || fallback;
}

export function applyFormatStyle(op, value) {
  return stylizeSelection(op, value);
}

function ensureModal() {
  if ($('#p1h-format-modal')) return;
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.id = 'p1h-format-modal';
  mask.innerHTML = '<div class="modal easy-modify-modal"><div class="modal-head">格式增强</div><div class="modal-body">' +
    '<div class="easy-section"><div class="easy-title">换行符 <span id="p1h-eol-current" class="easy-hint"></span></div><div class="easy-row"><button class="btn" data-p1h="eol-lf">转为 LF</button><button class="btn" data-p1h="eol-crlf">转为 CRLF</button></div></div>' +
    '<div class="easy-section"><div class="easy-title">脚注</div><div class="easy-row"><button class="btn" data-p1h="footnote">按首次引用重编号</button><span class="easy-hint">保留定义块位置，只改标签</span></div></div>' +
    '<div class="easy-section"><div class="easy-title">文字颜色</div><div class="easy-row"><input id="p1h-color-picker" class="inp" type="color" value="#d93025"><input id="p1h-color" class="inp" value="#d93025" placeholder="#d93025 或 rgb(...)"><button class="btn" data-p1h="color">应用颜色</button></div></div>' +
    '<div class="easy-section"><div class="easy-title">背景色</div><div class="easy-row"><input id="p1h-bg-picker" class="inp" type="color" value="#fff3bf"><input id="p1h-bg" class="inp" value="#fff3bf" placeholder="#fff3bf 或 rgba(...)"><button class="btn" data-p1h="background">应用背景</button></div></div>' +
    '<div class="easy-section"><div class="easy-title">字体族</div><div class="easy-row"><input id="p1h-font" class="inp" value="&quot;Microsoft YaHei&quot;, sans-serif" placeholder="字体族，如 serif"><button class="btn" data-p1h="font-family">应用字体</button></div></div>' +
    '</div><div class="modal-foot"><button class="btn" data-p1h="close">关闭</button></div></div>';
  document.body.appendChild(mask);
  if (modalBound) return;
  modalBound = true;
  mask.addEventListener('click', e => {
    if (e.target === mask || e.target.closest('[data-p1h="close"]')) { mask.classList.remove('show'); return; }
    const action = e.target.closest('[data-p1h]')?.dataset.p1h;
    if (!action) return;
    if (action === 'eol-lf') easyConvertEol('lf');
    else if (action === 'eol-crlf') easyConvertEol('crlf');
    else if (action === 'footnote') easyRenumberFootnotes();
    else if (action === 'color') applyFormatStyle('color', styleValue('p1h-color', styleValue('p1h-color-picker', '#d93025')));
    else if (action === 'background') applyFormatStyle('background', styleValue('p1h-bg', styleValue('p1h-bg-picker', '#fff3bf')));
    else if (action === 'font-family') applyFormatStyle('font-family', styleValue('p1h-font', 'serif'));
    refreshEolLabel();
  });
  [['p1h-color-picker', 'p1h-color'], ['p1h-bg-picker', 'p1h-bg']].forEach(([pickerId, textId]) => {
    const picker = $('#' + pickerId), text = $('#' + textId);
    if (picker && text) picker.addEventListener('input', () => { text.value = picker.value; });
  });
}

function refreshEolLabel() {
  const el = $('#p1h-eol-current');
  if (el) el.textContent = '当前：' + lineEndingName(currentMarkdown());
}

export function openFormatEnhance() {
  ensureModal();
  refreshEolLabel();
  const mask = $('#p1h-format-modal');
  if (mask) mask.classList.add('show');
}

function registerCommand(id, title, run) {
  const item = cmd(id, title, '', run);
  item._hot = null;
  return item;
}

function bootstrapCommands() {
  if (registered) return;
  registered = true;
  registerCommand('formatEnhance', '格式增强…', openFormatEnhance);
  registerCommand('easyEolLf', '格式增强：转为 LF', () => easyConvertEol('lf'));
  registerCommand('easyEolCrlf', '格式增强：转为 CRLF', () => easyConvertEol('crlf'));
  registerCommand('easyFootnoteRenumber', '格式增强：脚注重编号', easyRenumberFootnotes);
  registerCommand('tableRowUp', '表格：上移当前行', () => moveTableRow(-1));
  registerCommand('tableRowDown', '表格：下移当前行', () => moveTableRow(1));
  registerCommand('tableColLeft', '表格：左移当前列', () => moveTableColumn(-1));
  registerCommand('tableColRight', '表格：右移当前列', () => moveTableColumn(1));

  registerMenuPlugin({
    id: 'p1h-table-format',
    name: '表格格式增强',
    version: '1.0.0',
    menus: [
      { id: 'p1h-table-row-up', label: '上移当前行', contexts: ['table'], order: 30, icon: '↑', run: () => moveTableRow(-1) },
      { id: 'p1h-table-row-down', label: '下移当前行', contexts: ['table'], order: 31, icon: '↓', run: () => moveTableRow(1) },
      { id: 'p1h-table-col-left', label: '左移当前列', contexts: ['table'], order: 32, icon: '←', run: () => moveTableColumn(-1) },
      { id: 'p1h-table-col-right', label: '右移当前列', contexts: ['table'], order: 33, icon: '→', run: () => moveTableColumn(1) },
    ],
  });
}

export function bootstrapP1H() {
  bootstrapCommands();
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  ensureModal();
  buildMenus();
}
