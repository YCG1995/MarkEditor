/* P1-D 资源路径与引用分类的纯函数层。
   路径规则集中在这里，便于单测覆盖；DOM / File System Access API 留在 p1d.js。 */

function decodePath(url) {
  let clean = String(url == null ? '' : url).split(/[?#]/)[0].replace(/\\/g, '/');
  try { clean = decodeURIComponent(clean); } catch (e) {}
  return clean;
}

/* front matter 里的 typora-root-url / asset-root 只接受工作区相对路径；
   http(s)、data:、协议相对路径不参与本地资源根推导。 */
export function normalizeAssetRoot(value) {
  let raw = String(value == null ? '' : value).trim().replace(/^['"]|['"]$/g, '').replace(/\\/g, '/');
  if (!raw) return '';
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) return '';
  raw = raw.replace(/^\.\//, '').replace(/\/+$/, '');
  return raw;
}

/* 统一把 Markdown 图片/附件路径转成相对工作区的路径分段。
   assetRoot 存在时，先以当前文档目录为基准应用 root，再拼 URL；
   这样 typora-root-url: ../assets 可从 docs/a.md 指向工作区 assets/。 */
export function buildAssetParts(url, opts = {}) {
  const clean = decodePath(url);
  const currentPath = String(opts.currentPath || '');
  const workspace = !!opts.workspace;
  const absolute = clean.startsWith('/');
  const parts = workspace && !absolute
    ? currentPath.split('/').filter(Boolean).slice(0, -1)
    : [];
  const root = normalizeAssetRoot(opts.assetRoot);
  if (root) {
    for (const part of root.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') { if (parts.length) parts.pop(); }
      else parts.push(part);
    }
  }
  for (const part of clean.replace(/^\/+/, '').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (parts.length) parts.pop(); }
    else parts.push(part);
  }
  return parts;
}

/* 引用归一化：去掉尖括号、query/hash、URL 编码和 ./ 前缀；
   外链与 data URI 返回空串，资源管理器不把它们当成工作区文件。 */
export function normalizeResourceRef(ref) {
  let s = decodePath(String(ref == null ? '' : ref).trim().replace(/^</, '').replace(/>$/, ''));
  if (!s) return '';
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(s)) return '';
  s = s.replace(/^\.\//, '').replace(/^\/+/, '');
  return s;
}

export function assetBasename(path) {
  const s = String(path || '').replace(/\\/g, '/').replace(/\/+$/, '');
  return s.slice(s.lastIndexOf('/') + 1);
}

/* 文档引用与资源文件对账：路径命中优先，其次按 basename 命中（兼容 assets 根重定向）。
   返回的 missing 只包含本地引用；外部链接在 normalizeResourceRef 阶段已过滤。 */
export function classifyResources(refs, files) {
  const cleanRefs = [];
  const seen = new Set();
  for (const ref of refs || []) {
    const n = normalizeResourceRef(ref);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    cleanRefs.push(n);
  }
  const byPath = new Map();
  const byBase = new Map();
  for (const file of files || []) {
    const p = normalizeResourceRef(file.path || file.name || '');
    if (!p) continue;
    byPath.set(p, file);
    const base = assetBasename(p);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(file);
  }
  const referenced = [];
  const missing = [];
  const used = new Set();
  for (const ref of cleanRefs) {
    const hit = byPath.get(ref) || byBase.get(assetBasename(ref))?.[0] || null;
    if (hit) { referenced.push({ ref, file: hit }); used.add(hit); }
    else missing.push(ref);
  }
  const unreferenced = (files || []).filter(file => !used.has(file));
  return { refs: cleanRefs, referenced, unreferenced, missing };
}
