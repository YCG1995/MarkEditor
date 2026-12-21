/* P1-D 资源扫描：计算附件目录、提取图片引用、遍历 assets 并分类为引用/未引用/缺失。 */
import { State } from '../core.js';
import { serialize } from '../serialize.js';
import { documentImageSettings } from '../paste.js';
import { classifyResources } from '../p1d-utils.js';

const ASSET_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const FILE_LIMIT = 600;

function docDirParts() {
  return String(State.currentPath || '').split('/').filter(Boolean).slice(0, -1);
}

export function assetParts() {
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

export function extractImageRefs(md) {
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

function joinPath(parts, name) { return parts.concat(name).join('/'); }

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

export function formatSize(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
  return (v / 1024 / 1024).toFixed(1) + ' MB';
}

export async function scanResources() {
  const refs = extractImageRefs(serialize());
  const out = [];
  const dir = await assetDirHandle();
  if (dir) await walkAssets(dir, assetParts(), out);
  const classified = classifyResources(refs, out);
  return { files: out, refs, ...classified };
}
