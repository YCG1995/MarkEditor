/* P1-D 资源管理器：扫描当前文档的图片引用与 assets 目录，列出未引用/缺失资源。
   删除统一走工作区回收站；只读工作区不提供写操作。 */
import { $, State, toast, escapeHtml } from './core.js';
import { serialize } from './serialize.js';
import { documentImageSettings } from './paste.js';
import { moveToTrash } from './io/trash.js';
import { classifyResources } from './p1d-utils.js';
import { cmd, buildMenus, parseHot } from './commands.js';
import { Cmds, setCmdMap } from './commands/registry.js';

const MODAL_ID = 'p1d-resource-modal';
const ASSET_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const FILE_LIMIT = 600;
let lastScan = { files: [], unreferenced: [], missing: [], referenced: [] };
let scanGeneration = 0;

function docDirParts() {
  return String(State.currentPath || '').split('/').filter(Boolean).slice(0, -1);
}

function assetParts() {
  const cfg = documentImageSettings();
  const stem = String(State.filename || 'document').replace(/\.[^.]+$/, '');
  const raw = String(cfg.directory || 'assets').replace(/\$\{filename\}/g, stem).replace(/\\/g, '/');
  const parts = docDirParts();
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (parts.length) parts.pop(); }
    else parts.push(part);
  }
  return parts;
}

function extractImageRefs(md) {
  const refs = [];
  String(md || '').replace(/!\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g, (_, url) => {
    refs.push(url);
    return '';
  });
  String(md || '').replace(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi, (_, url) => {
    refs.push(url);
    return '';
  });
  return refs;
}

async function assetDirHandle() {
  const root = State.workspaceRoot || State.dirHandle;
  if (!root) return null;
  let dir = root;
  try {
    for (const part of assetParts()) dir = await dir.getDirectoryHandle(part);
    return dir;
  } catch (e) {
    return null;
  }
}

function joinPath(parts, name) {
  return parts.concat(name).join('/');
}

async function walkAssets(dir, parts, out) {
  if (out.length >= FILE_LIMIT) return;
  const entries = [];
  try {
    for await (const entry of dir.values()) entries.push(entry);
  } catch (e) {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  for (const entry of entries) {
    if (out.length >= FILE_LIMIT) return;
    if (entry.kind === 'directory') {
      await walkAssets(entry, parts.concat(entry.name), out);
      continue;
    }
    if (!ASSET_RE.test(entry.name)) continue;
    let size = 0;
    try { size = (await entry.getFile()).size || 0; } catch (e) {}
    out.push({
      name: entry.name,
      path: joinPath(parts, entry.name),
      trashPath: joinPath(parts, entry.name),
      handle: entry,
      size,
    });
  }
}

function formatSize(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
  return (v / 1024 / 1024).toFixed(1) + ' MB';
}

function ensureModal() {
  if ($('#' + MODAL_ID)) return;
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.id = MODAL_ID;
  mask.innerHTML = '<div class="modal p1d-resource-modal"><div class="modal-head">资源管理器</div><div class="modal-body"><div id="p1d-resource-summary" class="p1d-resource-summary"></div><div id="p1d-resource-body" class="p1d-resource-body"></div></div><div class="modal-foot"><button class="btn" data-p1d-refresh>刷新</button><button class="btn" data-p1d-close>关闭</button></div></div>';
  document.body.appendChild(mask);
  mask.addEventListener('click', (e) => {
    if (e.target === mask || e.target.closest('[data-p1d-close]')) { mask.classList.remove('show'); return; }
    if (e.target.closest('[data-p1d-refresh]')) { renderResourceManager(); return; }
    const del = e.target.closest('[data-p1d-delete]');
    if (del) {
      const item = lastScan.unreferenced[+del.dataset.p1dDelete];
      if (item) deleteAsset(item);
    }
  });
}

async function scanResources() {
  const refs = extractImageRefs(serialize());
  const out = [];
  const dir = await assetDirHandle();
  if (dir) await walkAssets(dir, assetParts(), out);
  const classified = classifyResources(refs, out);
  lastScan = { files: out, refs, ...classified };
  return lastScan;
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
  ensureModal();
  const mask = $('#' + MODAL_ID);
  if (mask) mask.classList.add('show');
  renderResourceManager();
  return true;
}

export function bootstrapP1D() {
  const resourceCmd = cmd('resourceManager', '资源管理器…', 'Ctrl+Alt+R', openResourceManager);
  resourceCmd._hot = parseHot(resourceCmd.hot);
  setCmdMap(Object.fromEntries(Cmds.map(c => [c.id, c])));
  buildMenus();
}

export { extractImageRefs, assetParts, scanResources };
