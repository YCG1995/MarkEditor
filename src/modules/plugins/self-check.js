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
  const drift = res.drift && typeof res.drift === 'object' ? res.drift : null;
  const driftIssues = drift ? baselineDriftIssues(drift) : [];
  if (driftIssues.length) {
    lines.push('');
    lines.push('基线：' + [
      drift.baselineVersion ? 'v' + drift.baselineVersion : '',
      drift.baselineAt || '未知时间',
    ].filter(Boolean).join(' · ') + '，相比少了 ' + driftIssues.length + ' 项，新增 ' +
      (Array.isArray(drift.added) ? drift.added.length : 0) + ' 项');
    for (const item of driftIssues) lines.push('- ' + formatPluginSelfCheckIssue(item));
  }
  return lines.join('\n');
}

/* ── 入口清单基线与变更对比（v2.9.56） ──
   基线 = 上次自检通过时的入口键集合（plugin / menuPlugin / menuItem / command）。
   下次自检若发现基线里有、当前没有的入口，说明有插件「悄悄」少注册了东西：
   它未必违反静态一致性（ok 仍可为 true），但值得提示「相比上次少了 X」。 */
export const PLUGIN_BASELINE_KEY = 'me-plugin-selfcheck-baseline';
export const ENTRY_KIND_LABEL = { plugin: '插件', menuPlugin: '菜单插件', menuItem: '菜单项', command: '命令' };

function entryKey(kind, id) { return kind + ':' + String(id); }

/* 从自检输入收集入口键：只收启用中插件的入口，不含内置命令（内置命令随版本增删，不应触发「少了」）。 */
export function collectEntrySnapshot(input = {}) {
  const plugins = Array.isArray(input.plugins) ? input.plugins : [];
  const menuPlugins = Array.isArray(input.menuPlugins) ? input.menuPlugins : [];
  const menuItems = Array.isArray(input.menuItems) ? input.menuItems : [];
  const commands = Array.isArray(input.commands) ? input.commands : [];
  const keys = new Set();
  for (const p of plugins) {
    if (p && p.id && p.status === 'active') keys.add(entryKey('plugin', p.id));
  }
  for (const mp of menuPlugins) {
    if (mp && mp.id) keys.add(entryKey('menuPlugin', mp.id));
  }
  for (const item of menuItems) {
    const id = item && item.id != null ? String(item.id).trim() : '';
    if (id) keys.add(entryKey('menuItem', id));
  }
  const prefixes = plugins.filter(p => p && p.id && p.status === 'active').map(p => String(p.id) + '.');
  for (const cmd of commands) {
    if (!cmd || !cmd.id) continue;
    const id = String(cmd.id);
    if (prefixes.some(prefix => id.startsWith(prefix))) keys.add(entryKey('command', id));
  }
  return Array.from(keys).sort();
}

/* 入口归属：入口键 → 所属插件 id（menuItem 取 item.plugin；command 取前缀插件；其余为自身 id）。 */
export function collectEntryOwners(input = {}) {
  const plugins = Array.isArray(input.plugins) ? input.plugins : [];
  const menuPlugins = Array.isArray(input.menuPlugins) ? input.menuPlugins : [];
  const menuItems = Array.isArray(input.menuItems) ? input.menuItems : [];
  const commands = Array.isArray(input.commands) ? input.commands : [];
  const map = {};
  for (const p of plugins) {
    if (p && p.id && p.status === 'active') map[entryKey('plugin', p.id)] = String(p.id);
  }
  for (const mp of menuPlugins) {
    if (mp && mp.id) map[entryKey('menuPlugin', mp.id)] = String(mp.id);
  }
  for (const item of menuItems) {
    const id = item && item.id != null ? String(item.id).trim() : '';
    if (id) map[entryKey('menuItem', id)] = item.plugin ? String(item.plugin) : '';
  }
  for (const p of plugins) {
    if (!p || !p.id || p.status !== 'active') continue;
    const prefix = String(p.id) + '.';
    for (const cmd of commands) {
      if (!cmd || !cmd.id) continue;
      const id = String(cmd.id);
      if (id.startsWith(prefix)) map[entryKey('command', id)] = String(p.id);
    }
  }
  const out = {};
  for (const key of Object.keys(map).sort()) out[key] = map[key];
  return out;
}

export function parseEntryKey(key) {
  const s = String(key == null ? '' : key);
  const i = s.indexOf(':');
  if (i <= 0 || i === s.length - 1) return null;
  return { key: s, kind: s.slice(0, i), id: s.slice(i + 1) };
}

export function diffEntrySnapshot(baseEntries = [], currentEntries = [], owners = null) {
  const base = new Set((Array.isArray(baseEntries) ? baseEntries : []).map(String));
  const cur = new Set((Array.isArray(currentEntries) ? currentEntries : []).map(String));
  const ownerOf = key => (owners && typeof owners === 'object' && typeof owners[key] === 'string') ? owners[key] : '';
  const removed = [];
  const added = [];
  for (const key of base) if (!cur.has(key)) { const e = parseEntryKey(key); if (e) { e.owner = ownerOf(key); removed.push(e); } }
  for (const key of cur) if (!base.has(key)) { const e = parseEntryKey(key); if (e) { e.owner = ownerOf(key); added.push(e); } }
  const cmp = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  removed.sort(cmp);
  added.sort(cmp);
  return { added, removed };
}

export function makePluginBaseline(input = {}, meta = {}) {
  return {
    version: meta.version ? String(meta.version) : '',
    at: meta.at ? String(meta.at) : '',
    entries: collectEntrySnapshot(input),
    owners: collectEntryOwners(input),
  };
}

/* 宽容解析：坏 JSON、缺 entries、非字符串项都不抛错，只丢非法项；完全不可用时返回 null。 */
export function parsePluginBaseline(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch (e) { return null; }
  }
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.entries)) return null;
  const entries = Array.from(new Set(obj.entries.filter(x => typeof x === 'string' && parseEntryKey(x)))).sort();
  const owners = {};
  if (obj.owners && typeof obj.owners === 'object' && !Array.isArray(obj.owners)) {
    for (const key of Object.keys(obj.owners).sort()) {
      const value = obj.owners[key];
      if (typeof value === 'string' && value) owners[key] = value;
    }
  }
  return {
    version: typeof obj.version === 'string' ? obj.version : '',
    at: typeof obj.at === 'string' ? obj.at : '',
    entries,
    owners,
  };
}

function driftIssue(drift, entry) {
  const label = ENTRY_KIND_LABEL[entry.kind] || entry.kind;
  const meta = [drift && drift.baselineVersion ? 'v' + drift.baselineVersion : '', drift && drift.baselineAt ? drift.baselineAt : '']
    .filter(Boolean).join(' · ');
  return {
    code: 'ENTRY_MISSING_SINCE_BASELINE',
    severity: 'warning',
    message: '相比上次通过' + (meta ? '（' + meta + '）' : '') + '少了' + label + '：' + entry.id,
    pluginId: entry.owner || (entry.kind === 'plugin' || entry.kind === 'menuPlugin' ? entry.id : ''),
    itemId: entry.kind === 'menuItem' ? entry.id : '',
  };
}

export function baselineDriftIssues(drift = {}) {
  const removed = Array.isArray(drift && drift.removed) ? drift.removed : [];
  return removed.filter(e => e && e.kind && e.id != null).map(entry => driftIssue(drift, entry));
}

/* ── 插件入口健康度摘要（v2.9.58） ──
   把自检结果（当前问题 / 基线差异 / 最近一次通过）压成一组可直接展示或复制的字段，
   供设置弹窗顶部的单一入口与「复制摘要」使用；纯函数，不依赖 DOM。 */
export function summarizePluginHealth(result = {}) {
  const res = result && typeof result === 'object' ? result : {};
  const issues = Array.isArray(res.issues) ? res.issues : [];
  const drift = res.drift && typeof res.drift === 'object' ? res.drift : null;
  const removed = drift && Array.isArray(drift.removed) ? drift.removed : [];
  const added = drift && Array.isArray(drift.added) ? drift.added : [];
  const ok = res.ok !== false && issues.length === 0;
  const state = !ok ? 'issues' : (removed.length ? 'drift' : 'ok');
  const errors = issues.filter(item => item && item.severity !== 'warning').length;
  const warnings = issues.length - errors;
  const lastPassAt = (res.baselineAt || (drift && drift.baselineAt) || '').toString();
  const lastPassVersion = (res.baselineVersion || (drift && drift.baselineVersion) || '').toString();
  const lastPassText = (lastPassAt || lastPassVersion)
    ? [lastPassVersion ? 'v' + lastPassVersion : '', lastPassAt].filter(Boolean).join(' · ')
    : '尚无通过记录';
  const badge = state === 'issues' ? '发现 ' + issues.length + ' 个问题'
    : state === 'drift' ? '通过 · 基线少 ' + removed.length + ' 项' : '通过';
  return {
    state,
    ok,
    badge,
    issues: issues.length,
    errors,
    warnings,
    removed: removed.length,
    added: added.length,
    lastPassAt,
    lastPassVersion,
    lastPassText,
  };
}

export function formatPluginHealthSummary(result, meta = {}) {
  const h = summarizePluginHealth(result);
  const m = meta && typeof meta === 'object' ? meta : {};
  const lines = [
    '插件入口健康度：' + h.badge + (m.version ? '（MarkEditor v' + m.version + '）' : ''),
    '当前问题：' + h.issues + '（错误 ' + h.errors + ' / 警告 ' + h.warnings + '）',
    '基线差异：少了 ' + h.removed + ' 项，新增 ' + h.added + ' 项',
    '最近一次通过：' + h.lastPassText,
  ];
  if (m.at) lines.push('生成时间：' + m.at);
  return lines.join('\n');
}

/* 状态栏 / title 用的一行提示：插件入口：<徽标> · 最近通过 <版本 · 时间>（无记录时显示「尚无通过记录」）。 */
export function formatPluginHealthTitle(result) {
  const h = summarizePluginHealth(result);
  return '插件入口：' + h.badge + (h.lastPassAt || h.lastPassVersion ? ' · 最近通过 ' + h.lastPassText : ' · 尚无通过记录');
}

/* 健康度状态迁移（v2.9.61）：对比前后两次健康度（原始结果或 summarizePluginHealth 摘要），
   状态变化时返回 {from, to, direction, text}，其中 direction 为 up（好转）/ down（变差）；
   无前值或状态未变返回 null。供状态栏圆点的迁移闪烁与提示使用。 */
export function healthTransition(prev, next) {
  if (!prev || !next) return null;
  const asSummary = x => (x && typeof x.state === 'string' && typeof x.badge === 'string') ? x : summarizePluginHealth(x);
  const a = asSummary(prev), b = asSummary(next);
  if (a.state === b.state) return null;
  const rank = { ok: 0, drift: 1, issues: 2 };
  const direction = (rank[b.state] || 0) > (rank[a.state] || 0) ? 'down' : 'up';
  return { from: a.state, to: b.state, direction, text: '插件入口健康度：' + a.badge + ' → ' + b.badge };
}
