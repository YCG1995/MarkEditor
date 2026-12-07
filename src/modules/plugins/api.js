/* 插件 API：所有能力都经过权限与生命周期包装，第三方插件不直接触达编辑器内部对象。 */
import { toast, warnLog, lsGet, lsSet, lsRemove } from '../core.js';
import { cmd, unregisterCmd, CmdMap } from '../commands/registry.js';
import { registerMenuPlugin, unregisterMenuPlugin } from '../menu-registry.js';
import { registerFenceRenderer } from './fence-registry.js';
import { getPluginSettings, setPluginSettings } from './settings.js';

export const DEFAULT_PLUGIN_PERMISSIONS = ['commands', 'menus', 'fence', 'settings', 'storage'];

function normalizePermissions(value) {
  const list = Array.isArray(value) ? value : DEFAULT_PLUGIN_PERMISSIONS;
  return Array.from(new Set(list.map(item => String(item).trim()).filter(Boolean)));
}

function safeCall(pluginId, label, fn) {
  try {
    return fn();
  } catch (error) {
    warnLog('[plugin:' + pluginId + '] ' + label + ' 失败:', error);
    try { toast('插件“' + pluginId + '”执行失败：' + (error && error.message ? error.message : error), 3500); } catch (e) {}
    return undefined;
  }
}

export function createPluginApi(manifest, disposers) {
  const permissions = new Set(normalizePermissions(manifest.permissions));
  const has = permission => permissions.has(permission);
  const requirePermission = permission => {
    if (!has(permission)) throw new Error('插件缺少权限：' + permission);
  };
  const addCleanup = fn => {
    if (typeof fn === 'function') disposers.push(fn);
    return fn;
  };
  const storageKey = key => 'me-plugin:' + manifest.id + ':' + key;

  const api = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    permissions: Array.from(permissions),
    hasPermission: permission => has(String(permission)),
    onCleanup: addCleanup,
    commands: {
      register(id, title, hot, run) {
        requirePermission('commands');
        const localId = String(id || '').trim();
        if (!localId || !/^[A-Za-z0-9_.-]+$/.test(localId)) throw new Error('命令 id 不合法');
        if (typeof run !== 'function') throw new Error('命令 run 必须是函数');
        const fullId = manifest.id + '.' + localId;
        const command = cmd(fullId, String(title || localId), String(hot || ''), () => safeCall(manifest.id, 'command ' + localId, run));
        CmdMap[fullId] = command;
        addCleanup(() => unregisterCmd(command));
        return fullId;
      },
      unregister(id) {
        requirePermission('commands');
        return unregisterCmd(String(id || ''));
      },
    },
    menus: {
      register(def) {
        requirePermission('menus');
        const pluginId = String(def && def.id || manifest.id);
        const menus = (def && def.menus || []).map(item => ({
          ...item,
          run: typeof item.run === 'function'
            ? (...args) => safeCall(manifest.id, 'menu ' + (item.id || ''), () => item.run(...args))
            : item.run,
        }));
        registerMenuPlugin({ id: pluginId, name: String(def && def.name || manifest.name), version: String(def && def.version || manifest.version), menus });
        addCleanup(() => unregisterMenuPlugin(pluginId));
        return pluginId;
      },
      unregister(id) {
        requirePermission('menus');
        return unregisterMenuPlugin(String(id || manifest.id));
      },
    },
    fence: {
      register(lang, render, meta = {}) {
        requirePermission('fence');
        const off = registerFenceRenderer(lang, (code, block, ctx) => {
          try {
            return render(code, block, { ...ctx, pluginId: manifest.id });
          } catch (error) {
            warnLog('[plugin:' + manifest.id + '] fence ' + lang + ' 失败:', error);
            throw error;
          }
        }, { ...meta, source: manifest.id });
        addCleanup(off);
        return off;
      },
    },
    settings: {
      get() {
        requirePermission('settings');
        return getPluginSettings(manifest.id, manifest.settings);
      },
      set(patch) {
        requirePermission('settings');
        return setPluginSettings(manifest.id, patch, manifest.settings);
      },
    },
    storage: {
      get(key, fallback = null) {
        requirePermission('storage');
        try {
          const raw = lsGet(storageKey(String(key)));
          return raw == null ? fallback : JSON.parse(raw);
        } catch (e) { return fallback; }
      },
      set(key, value) {
        requirePermission('storage');
        lsSet(storageKey(String(key)), JSON.stringify(value));
        return value;
      },
      remove(key) {
        requirePermission('storage');
        lsRemove(storageKey(String(key)));
      },
    },
    ui: {
      toast(message, ms) { try { toast(String(message), ms); } catch (e) {} },
    },
    log(...args) { try { console.log('[plugin:' + manifest.id + ']', ...args); } catch (e) {} },
  };
  return Object.freeze(api);
}
