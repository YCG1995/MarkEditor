/* 右键菜单注册表：内置菜单与插件菜单在渲染时合并。
   插件项只描述“在哪个上下文出现、显示什么、执行哪条命令或回调”，
   不直接操作 DOM，避免菜单实现被第三方扩展绑死。 */

const VALID_CONTEXTS = new Set(['editor', 'file', 'asset', 'directory', 'table']);
const items = new Map();

function normalize(def) {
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
  };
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

export function resetContextMenuItemsForTest() {
  items.clear();
}
