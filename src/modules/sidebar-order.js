/* 侧栏显示顺序：只改变文件树展示顺序，不改变磁盘上的目录项顺序。
   顺序按“工作区名 + 相对父目录”分桶保存，避免不同工作区互相污染。 */

export function sidebarOrderKey(rootName, parentPath) {
  return String(rootName || '') + '::' + String(parentPath || '');
}

export function normalizeSidebarOrder(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  Object.keys(value).forEach(key => {
    const list = value[key];
    if (!Array.isArray(list)) return;
    const seen = new Set();
    out[key] = list.filter(name => typeof name === 'string' && name && !seen.has(name) && seen.add(name));
  });
  return out;
}

export function sidebarOrderFor(settings, rootName, parentPath) {
  const all = settings && settings.sidebar && settings.sidebar.order;
  const list = all && all[sidebarOrderKey(rootName, parentPath)];
  return Array.isArray(list) ? list : [];
}

/** 目录始终排在文件前；同一类型内先按自定义顺序，再按中文名。 */
export function sortSidebarEntries(entries, order = []) {
  const rank = new Map();
  (Array.isArray(order) ? order : []).forEach((name, index) => {
    if (!rank.has(name)) rank.set(name, index);
  });
  return entries.slice().sort((a, b) => {
    const ad = a.kind === 'directory', bd = b.kind === 'directory';
    if (ad !== bd) return ad ? -1 : 1;
    const ai = rank.has(a.name) ? rank.get(a.name) : Infinity;
    const bi = rank.has(b.name) ? rank.get(b.name) : Infinity;
    if (ai !== bi) return ai - bi;
    return String(a.name).localeCompare(String(b.name), 'zh-CN');
  });
}

/** 把 source 移到 target 前/后，返回包含全部现有项的新顺序。 */
export function moveSidebarEntry(order, allNames, source, target, after = false) {
  const names = [];
  const seen = new Set();
  const push = name => {
    if (typeof name !== 'string' || !name || seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  (Array.isArray(order) ? order : []).forEach(push);
  (Array.isArray(allNames) ? allNames : []).forEach(push);
  const from = names.indexOf(source);
  if (from < 0 || source === target || !names.includes(target)) return names;
  names.splice(from, 1);
  let index = names.indexOf(target);
  if (index < 0) return names;
  if (after) index++;
  names.splice(index, 0, source);
  return names;
}

export function sameSidebarParent(a, b) {
  const parent = path => String(path || '').split('/').slice(0, -1).join('/');
  return parent(a) === parent(b);
}
