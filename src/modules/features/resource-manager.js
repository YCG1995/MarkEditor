/* P1-D 资源管理器弹窗：展示扫描结果并把未引用资源移入工作区回收站。 */
import { $, State, toast, escapeHtml } from '../core.js';
import { moveToTrash } from '../io/trash.js';
import { cmd } from '../commands/registry.js';
import { parseHot } from '../commands/keyboard.js';
import { ensureModal, openModal, closeModal } from '../ui/modal.js';
import { scanResources, formatSize } from './resource-scan.js';

const MODAL_ID = 'p1d-resource-modal';
let lastScan = { files: [], unreferenced: [], missing: [], referenced: [] };
let scanGeneration = 0;

function ensureResourceModal() {
  return ensureModal({
    id: MODAL_ID,
    html: '<div class="modal p1d-resource-modal"><div class="modal-head">资源管理器</div><div class="modal-body"><div id="p1d-resource-summary" class="p1d-resource-summary"></div><div id="p1d-resource-body" class="p1d-resource-body"></div></div><div class="modal-foot"><button class="btn" data-p1d-refresh>刷新</button><button class="btn" data-p1d-close>关闭</button></div></div>',
    onMount(mask) {
      mask.addEventListener('click', (e) => {
        if (e.target === mask || e.target.closest('[data-p1d-close]')) { closeModal(mask); return; }
        if (e.target.closest('[data-p1d-refresh]')) { renderResourceManager(); return; }
        const del = e.target.closest('[data-p1d-delete]');
        if (del) {
          const item = lastScan.unreferenced[+del.dataset.p1dDelete];
          if (item) deleteAsset(item);
        }
      });
    },
  });
}

function renderRows(title, rows, kind) {
  if (!rows.length) return '';
  return '<div class="p1d-resource-section"><h4>' + title + ' <span>' + rows.length + '</span></h4>' + rows.map((item, i) => {
    if (kind === 'missing') {
      return '<div class="p1d-resource-row"><span class="p1d-resource-path" title="' + escapeHtml(item) + '">' + escapeHtml(item) + '</span><span class="p1d-resource-meta">未找到</span></div>';
    }
    return '<div class="p1d-resource-row"><span class="p1d-resource-path" title="' + escapeHtml(item.path) + '">' + escapeHtml(item.path) + '</span><span class="p1d-resource-meta">' + formatSize(item.size) + '</span><button type="button" class="btn p1d-resource-del" data-p1d-delete="' + i + '" title="移入回收站">删除</button></div>';
  }).join('') + '</div>';
}

export async function renderResourceManager() {
  const body = $('#p1d-resource-body');
  const summary = $('#p1d-resource-summary');
  if (!body) return;
  const generation = ++scanGeneration;
  body.innerHTML = '<div class="p1d-resource-empty">扫描中…</div>';
  let scan;
  try { scan = await scanResources(); } catch (e) { body.innerHTML = '<div class="p1d-resource-empty">扫描失败：' + escapeHtml(e.message || e) + '</div>'; return; }
  lastScan = scan;
  if (generation !== scanGeneration) return;
  if (summary) summary.innerHTML = '<span>文档引用 <b>' + scan.refs.length + '</b></span><span>资源文件 <b>' + scan.files.length + '</b></span><span class="warn">未引用 <b>' + scan.unreferenced.length + '</b></span><span class="' + (scan.missing.length ? 'warn' : '') + '">缺失 <b>' + scan.missing.length + '</b></span>';
  const blocks = [];
  blocks.push(renderRows('未引用资源', scan.unreferenced, 'unreferenced'));
  blocks.push(renderRows('缺失引用', scan.missing, 'missing'));
  if (!blocks.join('')) {
    body.innerHTML = '<div class="p1d-resource-empty">没有发现资源文件。拖入图片/附件后，会按设置写入 assets 目录。</div>';
    return;
  }
  body.innerHTML = blocks.join('');
}

async function deleteAsset(item) {
  if (!item || !item.handle) return false;
  if (!State.workspaceWritable) { toast('当前工作区为只读，不能删除资源'); return false; }
  if (!confirm('将资源 "' + item.path + '" 移入回收站？')) return false;
  try {
    await moveToTrash(item.handle, item.trashPath, 'file');
    try { await item.handle.remove(); } catch (e) { toast('回收站已保留副本，但无法移除原文件：' + (e.message || e), 3500); return false; }
    toast('已移入回收站：' + item.name);
    await renderResourceManager();
    return true;
  } catch (e) {
    toast('移入回收站失败：' + (e.message || e), 3500);
    return false;
  }
}

export function openResourceManager() {
  if (!State.workspaceRoot && !State.dirHandle) { toast('请先打开工作区'); return false; }
  ensureResourceModal();
  openModal(MODAL_ID);
  renderResourceManager();
  return true;
}

export function registerResourceManagerCommands() {
  const resourceCmd = cmd('resourceManager', '资源管理器…', 'Ctrl+Alt+R', openResourceManager);
  resourceCmd._hot = parseHot(resourceCmd.hot);
}

export function bootstrapResourceManager() {
  registerResourceManagerCommands();
}
