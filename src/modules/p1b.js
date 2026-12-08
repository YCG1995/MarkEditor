/* P1-B 插件化第二批 B 组：表格增强（过滤/排序/分页）与图片 Alt+滚轮缩放。
   表格增强只在弹窗中读取数据；排序写回时才修改 DOM，因此过滤和分页不会丢数据。 */
import { $, $$, editor, editorHost, toast, markDirty, escapeHtml, State } from './core.js';
import { activeBlock, focusBlock, scheduleMutate } from './caret.js';
import { commitHistory } from './history.js';
import { saveDraft } from './io/drafts.js';
import { cellText, ensureTrailingParagraph } from './serialize.js';
import { getImgZoom, setImgZoom } from './features.js';
import { Cmds, CmdMap, setCmdMap } from './commands/registry.js';
import { cmd, parseHot } from './commands.js';
import { copyText } from './line-type.js';
import { normalizeTable, filterRows, sortRows, paginateRows, rowsToCsv, compareCells } from './table-data.js';
import { contextMenuItems, getContextMenuItem } from './menu-registry.js';

export * from './table-data.js';

const MODAL_ID = 'p1b-table-modal';
const CTX_ID = 'p1b-table-ctx';
const tableState = { block: null, headers: [], rows: [], query: '', sortCol: -1, sortDir: 'asc', page: 1, pageSize: 10 };
let ctxBlock = null;
const zoomTimers = new WeakMap();

function isReadOnly() {
  return !!(State.view && State.view.readOnly);
}

function tableFromBlock(block) {
  const heads = $$('thead th', block).map(th => cellText(th));
  const rows = $$('tbody tr', block).map(tr => $$('td', tr).map(td => cellText(td)));
  return normalizeTable(heads, rows);
}

function activeTableBlock() {
  const block = activeBlock();
  if (block && block.dataset.type === 'table') return block;
  const sel = window.getSelection && window.getSelection();
  let node = sel && sel.anchorNode;
  if (node && node.nodeType === 3) node = node.parentElement;
  return node && node.closest ? node.closest('.table-block') : null;
}

function ensureTableModal() {
  let mask = $('#' + MODAL_ID);
  if (mask) return mask;
  mask = document.createElement('div');
  mask.className = 'modal-mask p1b-ui';
  mask.id = MODAL_ID;
  mask.innerHTML =
    '<div class="modal p1b-table-modal" role="dialog" aria-modal="true" aria-label="表格增强">' +
      '<div class="modal-head">表格增强</div>' +
      '<div class="modal-body">' +
        '<div class="p1b-table-bar">' +
          '<input id="p1b-table-search" class="p1b-table-search" type="search" placeholder="过滤表格内容…" autocomplete="off">' +
          '<select id="p1b-table-size" class="p1b-table-size" aria-label="每页行数">' +
            '<option value="5">每页 5 行</option><option value="10" selected>每页 10 行</option><option value="20">每页 20 行</option><option value="50">每页 50 行</option>' +
          '</select>' +
        '</div>' +
        '<div id="p1b-table-view" class="p1b-table-view"></div>' +
        '<div class="p1b-table-foot-bar">' +
          '<span id="p1b-table-status" class="p1b-table-status"></span>' +
          '<span class="p1b-table-pager"><button type="button" class="btn" id="p1b-table-prev">上一页</button><button type="button" class="btn" id="p1b-table-next">下一页</button></span>' +
        '</div>' +
      '</div>' +
      '<div class="modal-foot"><button class="btn" id="p1b-table-apply" type="button">按当前排序写回</button><button class="btn" data-p1b-table-close type="button">关闭</button></div>' +
    '</div>';
  document.body.appendChild(mask);
  mask.addEventListener('click', e => {
    if (e.target === mask || e.target.closest('[data-p1b-table-close]')) closeTableEnhance();
  });
  $('#p1b-table-search', mask).addEventListener('input', e => {
    tableState.query = e.target.value;
    tableState.page = 1;
    renderTableEnhance();
  });
  $('#p1b-table-size', mask).addEventListener('change', e => {
    tableState.pageSize = Number(e.target.value) || 10;
    tableState.page = 1;
    renderTableEnhance();
  });
  $('#p1b-table-prev', mask).addEventListener('click', () => {
    tableState.page = Math.max(1, tableState.page - 1);
    renderTableEnhance();
  });
  $('#p1b-table-next', mask).addEventListener('click', () => {
    tableState.page += 1;
    renderTableEnhance();
  });
  $('#p1b-table-apply', mask).addEventListener('click', applyTableSort);
  return mask;
}

function visibleRows() {
  const filtered = filterRows(tableState.rows, tableState.query);
  if (tableState.sortCol < 0) return filtered;
  return sortRows(filtered, tableState.sortCol, tableState.sortDir);
}

function renderTableEnhance() {
  const mask = $('#' + MODAL_ID);
  if (!mask) return;
  const view = $('#p1b-table-view', mask);
  const filtered = visibleRows();
  const page = paginateRows(filtered, tableState.page, tableState.pageSize);
  tableState.page = page.page;
  const arrow = i => tableState.sortCol === i ? (tableState.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
  let html = '<table class="p1b-data-table"><thead><tr>';
  tableState.headers.forEach((head, i) => {
    html += '<th><button type="button" class="p1b-sort" data-col="' + i + '" title="按此列排序">' + escapeHtml(head) + arrow(i) + '</button></th>';
  });
  html += '</tr></thead><tbody>';
  if (!page.rows.length) html += '<tr><td class="p1b-empty" colspan="' + tableState.headers.length + '">没有匹配的行</td></tr>';
  page.rows.forEach(row => {
    html += '<tr>';
    tableState.headers.forEach((_, i) => { html += '<td>' + escapeHtml(row[i] || '') + '</td>'; });
    html += '</tr>';
  });
  html += '</tbody></table>';
  view.innerHTML = html;
  $$('.p1b-sort', view).forEach(btn => {
    btn.addEventListener('click', () => {
      const col = Number(btn.dataset.col);
      if (tableState.sortCol === col) tableState.sortDir = tableState.sortDir === 'asc' ? 'desc' : 'asc';
      else { tableState.sortCol = col; tableState.sortDir = 'asc'; }
      tableState.page = 1;
      renderTableEnhance();
    });
  });
  $('#p1b-table-status', mask).textContent = '共 ' + page.total + ' 行 · 第 ' + page.page + '/' + page.totalPages + ' 页' + (tableState.query ? '（已过滤）' : '');
  $('#p1b-table-prev', mask).disabled = page.page <= 1;
  $('#p1b-table-next', mask).disabled = page.page >= page.totalPages;
}

export function openTableEnhance(block) {
  const target = block && block.dataset && block.dataset.type === 'table' ? block : activeTableBlock();
  if (!target) { toast('请先把光标放到表格中'); return false; }
  const data = tableFromBlock(target);
  tableState.block = target;
  tableState.headers = data.headers;
  tableState.rows = data.rows;
  tableState.query = '';
  tableState.sortCol = -1;
  tableState.sortDir = 'asc';
  tableState.page = 1;
  tableState.pageSize = 10;
  const mask = ensureTableModal();
  $('#p1b-table-search', mask).value = '';
  $('#p1b-table-size', mask).value = '10';
  renderTableEnhance();
  const apply = $('#p1b-table-apply', mask);
  apply.disabled = isReadOnly();
  apply.title = isReadOnly() ? '只读模式下不能写回' : '';
  mask.classList.add('show');
  return true;
}

export function closeTableEnhance() {
  $('#' + MODAL_ID)?.classList.remove('show');
}

export function tableEnhance() {
  return openTableEnhance(activeTableBlock());
}

function applyTableSort() {
  if (isReadOnly()) { toast('只读模式下不能修改文档'); return false; }
  const block = tableState.block;
  if (!block || !block.isConnected) { toast('表格已不存在'); closeTableEnhance(); return false; }
  if (tableState.sortCol < 0) { toast('请先点击表头选择排序列'); return false; }
  const col = tableState.sortCol;
  const factor = tableState.sortDir === 'desc' ? -1 : 1;
  const tbody = $('tbody', block);
  if (!tbody) return false;
  const trs = $$('tr', tbody);
  trs.sort((a, b) => {
    const ac = $$('td', a)[col], bc = $$('td', b)[col];
    return factor * compareCells(ac ? cellText(ac) : '', bc ? cellText(bc) : '');
  });
  trs.forEach(tr => tbody.appendChild(tr));
  markDirty();
  scheduleMutate();
  commitHistory('struct');
  saveDraft();
  toast('已按第 ' + (col + 1) + ' 列' + (tableState.sortDir === 'asc' ? '升序' : '降序') + '写回表格');
  const data = tableFromBlock(block);
  tableState.headers = data.headers;
  tableState.rows = data.rows;
  tableState.sortCol = -1;
  tableState.page = 1;
  renderTableEnhance();
  return true;
}

function tableCtxHtml() {
  const base = '<button type="button" class="ctx-item" data-p1b-act="enhance"><span class="ctx-ico">▦</span>表格增强…</button>' +
    '<button type="button" class="ctx-item" data-p1b-act="copy"><span class="ctx-ico">⧉</span>复制为 CSV</button>' +
    '<button type="button" class="ctx-item" data-p1b-act="export"><span class="ctx-ico">↓</span>导出 CSV</button>' +
    '<div class="ctx-sep"></div>' +
    '<button type="button" class="ctx-item danger" data-p1b-act="delete"><span class="ctx-ico">×</span>删除表格</button>';
  const extra = contextMenuItems('table', []);
  if (!extra.length) return base;
  return base + '<div class="ctx-sep"></div>' + extra.map(item => '<button type="button" class="ctx-item" data-p1b-plugin="' + escapeHtml(item.id) + '"><span class="ctx-ico">' + escapeHtml(item.icon || '•') + '</span>' + escapeHtml(item.label) + '</button>').join('');
}

function ensureTableCtx() {
  let menu = $('#' + CTX_ID);
  if (menu) return menu;
  menu = document.createElement('div');
  menu.id = CTX_ID;
  menu.className = 'ctx-menu p1b-ui';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = tableCtxHtml();
  document.body.appendChild(menu);
  menu.addEventListener('mousedown', e => e.preventDefault());
  menu.addEventListener('click', e => {
    const pluginBtn = e.target.closest('[data-p1b-plugin]');
    if (pluginBtn && ctxBlock) {
      const plugin = getContextMenuItem(pluginBtn.dataset.p1bPlugin);
      const block = ctxBlock;
      hideTableCtx();
      const action = plugin && (plugin.run ? plugin.run({ block, context: 'table' }) : (plugin.command && CmdMap[plugin.command] ? CmdMap[plugin.command].run() : null));
      if (action) Promise.resolve(action).catch(err => toast('插件操作失败：' + (err.message || err)));
      return;
    }
    const item = e.target.closest('[data-p1b-act]');
    if (!item || !ctxBlock) return;
    const act = item.dataset.p1bAct;
    const block = ctxBlock;
    hideTableCtx();
    if (act === 'enhance') openTableEnhance(block);
    else if (act === 'copy') {
      const data = tableFromBlock(block);
      copyText(rowsToCsv(data.headers, data.rows)).then(() => toast('已复制 CSV')).catch(() => toast('复制 CSV 失败'));
    } else if (act === 'export') exportTableCsv(block);
    else if (act === 'delete') {
      if (!confirm('删除整个表格？')) return;
      block.remove();
      ensureTrailingParagraph();
      markDirty();
      scheduleMutate();
      commitHistory('struct');
      saveDraft();
      toast('已删除表格');
    }
  });
  return menu;
}

function exportTableCsv(block) {
  const data = tableFromBlock(block);
  const csv = rowsToCsv(data.headers, data.rows);
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const base = (State.filename || 'table').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'table';
  a.href = url;
  a.download = base + '-table.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已导出 CSV');
}

function showTableCtx(block, x, y) {
  const menu = ensureTableCtx();
  const html = tableCtxHtml();
  if (menu.innerHTML !== html) menu.innerHTML = html;
  ctxBlock = block;
  const del = menu.querySelector('[data-p1b-act="delete"]');
  if (del) del.classList.toggle('disabled', isReadOnly());
  menu.classList.add('show');
  menu.style.left='0px';
  menu.style.top='0px';
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
}

function hideTableCtx() {
  $('#' + CTX_ID)?.classList.remove('show');
  ctxBlock = null;
}

function bindTableContextMenu() {
  document.addEventListener('contextmenu', e => {
    const block = e.target.closest && e.target.closest('.table-block');
    if (!block || !editor.contains(block)) return;
    e.preventDefault();
    e.stopPropagation();
    showTableCtx(block, e.clientX, e.clientY);
  }, true);
  document.addEventListener('click', e => {
    if (!e.target.closest || !e.target.closest('#' + CTX_ID)) hideTableCtx();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTableCtx(); });
  window.addEventListener('resize', hideTableCtx);
  window.addEventListener('scroll', hideTableCtx, true);
}

function bindImageResize() {
  editorHost.addEventListener('wheel', e => {
    if (isReadOnly()) return;
    const img = e.target.closest && e.target.closest('.md-img img');
    if (!img || !e.altKey) return;
    e.preventDefault();
    const wrap = img.closest('.md-img');
    if (!wrap) return;
    const current = getImgZoom(wrap);
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const next = Math.max(0.25, Math.min(4, Math.round(current * factor * 20) / 20));
    setImgZoom(wrap, next, { silent: true });
    let badge = $('.p1b-zoom-badge', wrap);
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'p1b-zoom-badge p1b-ui';
      badge.contentEditable = 'false';
      wrap.appendChild(badge);
    }
    badge.textContent = Math.round(next * 100) + '%';
    clearTimeout(zoomTimers.get(wrap));
    zoomTimers.set(wrap, setTimeout(() => {
      zoomTimers.delete(wrap);
      badge.remove();
      if (!wrap.isConnected) return;
      markDirty();
      scheduleMutate();
      commitHistory('struct');
      saveDraft();
      toast('图片大小：' + Math.round(getImgZoom(wrap) * 100) + '%');
    }, 320));
  }, { passive: false });
}

function registerCommands() {
  cmd('tableEnhance', '表格增强…', 'Ctrl+Alt+T', tableEnhance);
  for (const c of Cmds) if (c._hot == null) c._hot = parseHot(c.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
}

export function bootstrapP1B() {
  registerCommands();
  bindTableContextMenu();
  bindImageResize();
}
