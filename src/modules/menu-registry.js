/* 右键菜单注册表：内置菜单与插件菜单在渲染时合并。
   插件项只描述“在哪个上下文出现、显示什么、执行哪条命令或回调”，
   不直接操作 DOM，避免菜单实现被第三方扩展绑死。
   插件 manifest 负责把一组菜单项作为一个生命周期管理，卸载时整组移除。 */

const VALID_CONTEXTS = new Set(['editor', 'file', 'asset', 'directory', 'table']);
const items = new Map();
const plugins = new Map();

function normalize(def, pluginId = '') {
  if (!def || typeof def !== 'object') throw new Error('菜单项必须是对象');
  const id = String(def.id || '').trim();
  const label = String(def.label || '').trim();
  if (!id || !label) throw new Error('菜单项需要 id 和 label');
  const contexts = (Array.isArray(def.contexts) ? def.contexts : [def.context || 'editor'])
    .map(c => String(c))
    .filter(c => VALID_CONTEXTS.has(c));
  if (!contexts.length) throw new Error('菜单项没有合法上下文');
  if (!def.command && typeof def.run !== 'function') throw new Error('菜单项需要 command 或 run');
  return {
    id,
    label,
    contexts: Array.from(new Set(contexts)),
    command: def.command ? String(def.command) : '',
    run: typeof def.run === 'function' ? def.run : null,
    order: Number.isFinite(def.order) ? def.order : 100,
    danger: !!def.danger,
    icon: def.icon ? String(def.icon) : '•',
    plugin: pluginId,
  };
}

function normalizePlugin(def) {
  if (!def || typeof def !== 'object') throw new Error('插件 manifest 必须是对象');
  const id = String(def.id || '').trim();
  const name = String(def.name || '').trim();
  const version = String(def.version || '').trim() || '1.0.0';
  if (!id || !name) throw new Error('插件需要 id 和 name');
  if (!Array.isArray(def.menus) || !def.menus.length) throw new Error('插件需要至少一个菜单项');
  if (plugins.has(id)) throw new Error('插件已注册：' + id);
  const menus = def.menus.map(item => normalize(item, id));
  const local = new Set();
  for (const item of menus) {
    if (local.has(item.id)) throw new Error('插件内菜单项重复：' + item.id);
    if (items.has(item.id)) throw new Error('菜单项已存在：' + item.id);
    local.add(item.id);
  }
  return { id, name, version, menus };
}

export function registerContextMenuItem(def) {
  const item = normalize(def);
  items.set(item.id, item);
  return item.id;
}

export function unregisterContextMenuItem(id) {
  return items.delete(String(id));
}

export function getContextMenuItem(id) {
  return items.get(String(id)) || null;
}

export function listContextMenuItems(context) {
  const list = Array.from(items.values());
  return (context ? list.filter(item => item.contexts.includes(context)) : list)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function contextMenuItems(context, base = []) {
  return base.concat(listContextMenuItems(context));
}

/** 注册一组菜单项，卸载时整组移除。 */
export function registerMenuPlugin(def) {
  const plugin = normalizePlugin(def);
  for (const item of plugin.menus) items.set(item.id, item);
  plugins.set(plugin.id, {
    id: plugin.id,
    name: plugin.name,
    version: plugin.version,
    itemIds: plugin.menus.map(item => item.id),
  });
  return plugin.id;
}

export function unregisterMenuPlugin(id) {
  const key = String(id || '');
  const plugin = plugins.get(key);
  if (!plugin) return false;
  plugin.itemIds.forEach(itemId => items.delete(itemId));
  plugins.delete(key);
  return true;
}

export function listMenuPlugins() {
  return Array.from(plugins.values()).map(plugin => ({
    id: plugin.id,
    name: plugin.name,
    version: plugin.version,
    itemIds: plugin.itemIds.slice(),
  }));
}

export function resetContextMenuItemsForTest() {
  items.clear();
  plugins.clear();
}
