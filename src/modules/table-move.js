/* 表格行列移动：DOM 操作集中在这里，p1h 菜单/命令与表格工具栏共用。 */
import { moveIndex } from './table-data.js';

export function moveTableRowElement(tr, delta) {
  const tbody = tr && tr.parentElement;
  if (!tbody || tbody.tagName !== 'TBODY') return { ok: false, reason: 'header' };
  const rows = Array.from(tbody.rows || []);
  const index = rows.indexOf(tr);
  const targetIndex = moveIndex(index, rows.length, delta);
  if (targetIndex < 0) return { ok: false, reason: delta < 0 ? 'first' : 'last' };
  const target = rows[targetIndex];
  if (delta < 0) tbody.insertBefore(tr, target);
  else tbody.insertBefore(tr, target.nextSibling);
  return { ok: true, index, targetIndex };
}

export function moveTableColumnElement(cell, delta) {
  const table = cell && cell.closest ? cell.closest('table') : null;
  const col = cell ? cell.cellIndex : -1;
  if (!table || col < 0) return { ok: false, reason: 'table' };
  const rows = Array.from(table.rows || []);
  const width = rows.length ? rows[0].cells.length : 0;
  const targetIndex = moveIndex(col, width, delta);
  if (targetIndex < 0 || rows.some(row => !row.cells[targetIndex])) {
    return { ok: false, reason: delta < 0 ? 'first' : 'last' };
  }
  rows.forEach(row => {
    const moving = row.cells[col], target = row.cells[targetIndex];
    if (!moving || !target) return;
    if (delta < 0) row.insertBefore(moving, target);
    else row.insertBefore(moving, target.nextSibling);
  });
  return { ok: true, index: col, targetIndex };
}
