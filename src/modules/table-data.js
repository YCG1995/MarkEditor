/* datatables 的纯数据层：不依赖 DOM，便于单测覆盖过滤、排序和分页。 */
import { cellTextValue } from './table/table-text.js';

export function normalizeTable(headers = [], rows = []) {
  const width = Math.max(1, headers.length, ...rows.map(row => row.length));
  const pad = row => Array.from({ length: width }, (_, i) => cellTextValue(row[i]));
  return {
    headers: pad(headers).map((value, i) => value || `列 ${i + 1}`),
    rows: rows.map(pad),
  };
}

export function filterRows(rows, query) {
  const keyword = String(query == null ? '' : query).trim().toLowerCase();
  if (!keyword) return rows.slice();
  return rows.filter(row => row.some(value => cellTextValue(value).toLowerCase().includes(keyword)));
}

function numericValue(value) {
  const text = cellTextValue(value).trim().replace(/,/g, '').replace(/%$/, '');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export function compareCells(a, b) {
  const na = numericValue(a), nb = numericValue(b);
  if (na != null && nb != null) return na - nb;
  return cellTextValue(a).localeCompare(cellTextValue(b), 'zh-Hans-CN', { numeric: true, sensitivity: 'base' });
}

export function sortRows(rows, column, direction = 'asc') {
  const col = Math.max(0, Number(column) | 0);
  const factor = direction === 'desc' ? -1 : 1;
  return rows.slice().sort((a, b) => factor * compareCells(a[col], b[col]));
}

export function paginateRows(rows, page = 1, pageSize = 10) {
  const size = Math.max(1, Number(pageSize) | 0);
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const current = Math.max(1, Math.min(totalPages, Number(page) | 0 || 1));
  return {
    rows: rows.slice((current - 1) * size, current * size),
    page: current,
    totalPages,
    total,
    pageSize: size,
  };
}

function csvCell(value) {
  const text = cellTextValue(value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function rowsToCsv(headers, rows) {
  return [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
}


/** 返回行/列索引移动一步后的目标；越界或非法索引返回 -1。 */
export function moveIndex(index, length, delta) {
  const i = Number(index), n = Math.max(0, Number(length) || 0), step = delta < 0 ? -1 : 1;
  if (!Number.isInteger(i) || i < 0 || i >= n) return -1;
  const target = i + step;
  return target >= 0 && target < n ? target : -1;
}
