/* 插件入口运行时自检的纯函数层：只吃快照，不碰 DOM，便于单测。
   校验对象：宿主插件状态、宿主插件声明的菜单是否落地、菜单插件与菜单项归属、
   菜单项动作/命令引用是否存在、上下文是否支持该动作、插件前缀命令是否进入运行时命令映射。 */

const FILE_LIKE_CONTEXTS = new Set(['file', 'asset', 'directory']);

function issue(code, message, extra = {}) {
  return { code, severity: 'error', message, pluginId: extra.pluginId || '', itemId: extra.itemId || '' };
}

export function checkPluginEntries(input = {}) {
  const plugins = Array.isArray(input.plugins) ? input.plugins : [];
  const menuPlugins = Array.isArray(input.menuPlugins) ? input.menuPlugins : [];
  const menuItems = Array.isArray(input.menuItems) ? input.menuItems : [];
  const commands = Array.isArray(input.commands) ? input.commands : [];
  const commandMap = input.commandMap && typeof input.commandMap === 'object' ? input.commandMap : {};
  const issues = [];
  const add = (code, message, extra) => issues.push(issue(code, message, extra));

  const itemsById = new Map();
  const duplicateItemIds = new Set();
  for (const item of menuItems) {
    const id = item && item.id != null ? String(item.id) : '';
    if (!id) continue;
    if (itemsById.has(id)) duplicateItemIds.add(id);
    else itemsById.set(id, item);
  }
  for (const id of duplicateItemIds) add('MENU_ITEM_DUPLICATE', '菜单项 id 重复：' + id, { itemId: id });

  for (const plugin of plugins) {
    if (!plugin || !plugin.id) {
      add('PLUGIN_ID_MISSING', '存在缺少 id 的插件记录');
      continue;
    }
    const name = plugin.name ? String(plugin.name) : String(plugin.id);
    if (plugin.status === 'error') {
      add('PLUGIN_ERROR', '插件“' + name + '”启用失败：' + (plugin.error || '未知错误'), { pluginId: plugin.id });
    }
    if (plugin.status !== 'active') continue;
    const expectedIds = Array.isArray(plugin.menuIds) ? plugin.menuIds.map(String) : null;
    if (expectedIds) {
      const actualIds = new Set(menuItems.filter(item => item && item.plugin === plugin.id).map(item => String(item.id)));
      const missing = expectedIds.filter(id => !actualIds.has(id));
      if (missing.length) {
        add('PLUGIN_MENU_MISSING', '插件“' + name + '”声明了菜单项但未注册：' + missing.join('、'), { pluginId: plugin.id });
      }
    } else if (Number(plugin.menus) > 0) {
      const actualCount = menuItems.filter(item => item && item.plugin === plugin.id).length;
      if (actualCount < Number(plugin.menus)) {
        add('PLUGIN_MENU_MISSING', '插件“' + name + '”声明 ' + plugin.menus + ' 个菜单项，运行时只注册 ' + actualCount + ' 个', { pluginId: plugin.id });
      }
    }
  }

  for (const plugin of menuPlugins) {
    if (!plugin || !plugin.id) {
      add('MENU_PLUGIN_ID_MISSING', '存在缺少 id 的菜单插件记录');
      continue;
    }
    const ids = Array.isArray(plugin.itemIds) ? plugin.itemIds.map(String) : [];
    for (const itemId of ids) {
      const item = itemsById.get(itemId);
      if (!item) {
        add('MENU_PLUGIN_ITEM_MISSING', '菜单插件“' + (plugin.name || plugin.id) + '”的菜单项未注册：' + itemId, { pluginId: plugin.id, itemId });
      } else if (String(item.plugin || '') !== String(plugin.id)) {
        add('MENU_PLUGIN_ITEM_OWNERSHIP', '菜单项“' + itemId + '”归属应为“' + plugin.id + '”，实际为“' + (item.plugin || '无') + '”', { pluginId: plugin.id, itemId });
      }
    }
  }

  const knownOwner = id => menuPlugins.some(mp => mp && String(mp.id) === String(id)) || plugins.some(p => p && String(p.id) === String(id));
  for (const item of menuItems) {
    if (!item || typeof item !== 'object') {
      add('MENU_ITEM_INVALID', '菜单项记录不是对象');
      continue;
    }
    const id = item.id != null ? String(item.id).trim() : '';
    const label = item.label != null ? String(item.label).trim() : '';
    if (!id || !label) {
      add('MENU_ITEM_FIELD_MISSING', '菜单项缺少 id 或 label：' + (id || '(无 id)'), { itemId: id });
    }
    if (item.plugin && !knownOwner(item.plugin)) {
      add('MENU_ITEM_ORPHAN_PLUGIN', '菜单项“' + (id || label || '?') + '”标记的所属插件不存在：' + item.plugin, { pluginId: String(item.plugin), itemId: id });
    }
    const cmdId = item.command ? String(item.command).trim() : '';
    const hasRun = typeof item.run === 'function';
    if (!cmdId && !hasRun) {
      add('MENU_ITEM_NO_ACTION', '菜单项“' + (label || id || '?') + '”既没有 command 也没有可执行 run', { pluginId: item.plugin || '', itemId: id });
      continue;
    }
    if (cmdId) {
      const cmd = Object.prototype.hasOwnProperty.call(commandMap, cmdId) ? commandMap[cmdId] : null;
      if (!cmd) {
        add('MENU_ITEM_COMMAND_MISSING', '菜单项“' + (label || id) + '”引用的命令不存在：' + cmdId, { pluginId: item.plugin || '', itemId: id });
      } else if (typeof cmd.run !== 'function') {
        add('MENU_ITEM_COMMAND_INVALID', '菜单项“' + (label || id) + '”引用的命令不可执行：' + cmdId, { pluginId: item.plugin || '', itemId: id });
      }
      const contexts = Array.isArray(item.contexts) ? item.contexts.map(String) : [];
      if (!hasRun && contexts.some(c => FILE_LIKE_CONTEXTS.has(c))) {
        add('MENU_ITEM_CONTEXT_ACTION', '菜单项“' + (label || id) + '”在 ' + contexts.filter(c => FILE_LIKE_CONTEXTS.has(c)).join('/') + ' 上下文只有 command 没有 run，文件右键菜单不会执行该命令', { pluginId: item.plugin || '', itemId: id });
      }
    }
  }

  const pluginPrefixes = plugins.filter(p => p && p.id).map(p => String(p.id) + '.');
  for (const cmd of commands) {
    if (!cmd || !cmd.id) continue;
    const id = String(cmd.id);
    const owner = pluginPrefixes.find(prefix => id.startsWith(prefix));
    if (!owner) continue;
    const mapped = Object.prototype.hasOwnProperty.call(commandMap, id) ? commandMap[id] : null;
    if (!mapped || typeof mapped.run !== 'function') {
      add('PLUGIN_COMMAND_UNMAPPED', '插件命令未进入运行时命令映射：' + id, { pluginId: owner.slice(0, -1) });
    }
  }

  for (const key of Object.keys(commandMap)) {
    const cmd = commandMap[key];
    if (!cmd || typeof cmd.run !== 'function') {
      const owner = pluginPrefixes.find(prefix => key.startsWith(prefix)) || '';
      add('COMMAND_INVALID', '运行时命令缺少可执行 run：' + key, { pluginId: owner ? owner.slice(0, -1) : '' });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    summary: {
      plugins: plugins.length,
      menuPlugins: menuPlugins.length,
      menuItems: menuItems.length,
      commands: commands.length,
      issues: issues.length,
    },
  };
}

/* 诊断文案：单条与整份报告都用同一套格式，方便用户直接贴到 issue 里。 */
const SEVERITY_LABEL = { error: '错误', warning: '警告' };

export function formatPluginSelfCheckIssue(item) {
  if (!item || typeof item !== 'object') return '';
  const sev = SEVERITY_LABEL[item.severity] || item.severity || '问题';
  const where = [];
  if (item.pluginId) where.push('plugin=' + item.pluginId);
  if (item.itemId) where.push('item=' + item.itemId);
  return '[' + (item.code || 'UNKNOWN') + '][' + sev + '] ' + String(item.message || '') +
    (where.length ? '（' + where.join(', ') + '）' : '');
}

export function formatPluginSelfCheck(result, meta = {}) {
  const res = result && typeof result === 'object' ? result : { ok: true, issues: [], summary: {} };
  const s = res.summary || {};
  const issues = Array.isArray(res.issues) ? res.issues : [];
  const head = 'MarkEditor 插件入口自检' + (meta.version ? ' v' + meta.version : '');
  const counts = '插件 ' + (s.plugins || 0) + ' / 菜单插件 ' + (s.menuPlugins || 0) +
    ' / 菜单项 ' + (s.menuItems || 0) + ' / 命令 ' + (s.commands || 0);
  const verdict = res.ok ? '结论：通过（0 个问题）' : '结论：发现 ' + issues.length + ' 个问题';
  const lines = [head, counts, verdict];
  if (meta.at) lines.push('时间：' + meta.at);
  if (meta.version) lines.push('版本：' + meta.version);
  if (issues.length) lines.push('');
  for (const item of issues) lines.push('- ' + formatPluginSelfCheckIssue(item));
  return lines.join('\n');
}
