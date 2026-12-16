/* 插件宿主：manifest 规范化、启用/停用、生命周期清理与错误隔离。 */
import { State, saveSettings, warnLog, toast } from '../core.js';
import { createPluginApi } from './api.js';
import { ensurePluginSettings, getPluginSettings, setPluginEnabledState, isPluginEnabledState, removePluginSettings, normalizeSettingSchema } from './settings.js';
import { unregisterMenuPlugin } from '../menu-registry.js';

const plugins = new Map();

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

function normalizeManifest(def) {
  if (!def || typeof def !== 'object') throw new Error('插件 manifest 必须是对象');
  const id = String(def.id || '').trim();
  if (!ID_RE.test(id)) throw new Error('插件 id 不合法：' + def.id);
  const name = String(def.name || '').trim();
  if (!name) throw new Error('插件需要 name');
  const version = String(def.version || '1.0.0').trim() || '1.0.0';
  if (def.activate != null && typeof def.activate !== 'function') throw new Error('插件 activate 必须是函数');
  if (def.deactivate != null && typeof def.deactivate !== 'function') throw new Error('插件 deactivate 必须是函数');
  const menus = Array.isArray(def.menus) ? def.menus : [];
  if (menus.length && !menus.every(item => item && typeof item === 'object')) throw new Error('插件 menus 必须是对象数组');
  return {
    id,
    name,
    version,
    description: String(def.description || ''),
    author: String(def.author || ''),
    builtin: !!def.builtin,
    permissions: def.permissions,
    settings: normalizeSettingSchema(def.settings),
    menus,
    activate: def.activate || null,
    deactivate: def.deactivate || null,
    meta: def.meta && typeof def.meta === 'object' ? { ...def.meta } : {},
  };
}

function recordView(record) {
  const manifest = record.manifest;
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    author: manifest.author,
    builtin: manifest.builtin,
    permissions: Array.isArray(manifest.permissions) ? manifest.permissions.slice() : [],
    settings: manifest.settings.map(item => ({ ...item, options: item.options ? item.options.slice() : undefined })),
    values: getPluginSettings(manifest.id, manifest.settings),
    menus: manifest.menus.length,
    menuIds: manifest.menus.map(item => String(item && item.id || '')).filter(Boolean),
    status: record.status,
    enabled: isPluginEnabledState(manifest.id),
    error: record.error || '',
  };
}

function cleanupRecord(record) {
  const disposers = record.disposers.splice(0).reverse();
  for (const dispose of disposers) {
    try { dispose(); } catch (error) { warnLog('[plugin:' + record.manifest.id + '] cleanup 失败:', error); }
  }
  try { unregisterMenuPlugin(record.manifest.id); } catch (e) {}
}

export function registerPlugin(def) {
  const manifest = normalizeManifest(def);
  if (plugins.has(manifest.id)) throw new Error('插件已注册：' + manifest.id);
  const record = {
    manifest,
    status: 'registered',
    api: null,
    disposers: [],
    error: '',
  };
  plugins.set(manifest.id, record);
  ensurePluginSettings(manifest.id, manifest.settings, true);
  saveSettings();
  if (isPluginEnabledState(manifest.id)) activatePlugin(manifest.id);
  return manifest.id;
}

export function activatePlugin(id) {
  const record = plugins.get(String(id));
  if (!record) return false;
  if (record.status === 'active') return true;
  const disposers = [];
  try {
    const api = createPluginApi(record.manifest, disposers);
    record.api = api;
    record.disposers = disposers;
    if (record.manifest.menus.length) {
      api.menus.register({
        id: record.manifest.id,
        name: record.manifest.name,
        version: record.manifest.version,
        menus: record.manifest.menus,
      });
    }
    if (record.manifest.activate) {
      const result = record.manifest.activate(api);
      if (result && typeof result.then === 'function') {
        result.catch(error => {
          record.error = String(error && error.message || error);
          record.status = 'error';
          warnLog('[plugin:' + record.manifest.id + '] 异步 activate 失败:', error);
        });
      }
    }
    record.status = 'active';
    record.error = '';
    return true;
  } catch (error) {
    record.error = String(error && error.message || error);
    record.status = 'error';
    cleanupRecord(record);
    record.api = null;
    warnLog('[plugin:' + record.manifest.id + '] 启用失败:', error);
    return false;
  }
}

export function deactivatePlugin(id) {
  const record = plugins.get(String(id));
  if (!record) return false;
  if (record.status === 'disabled') return true;
  try {
    if (record.manifest.deactivate && record.api) record.manifest.deactivate(record.api);
  } catch (error) {
    warnLog('[plugin:' + record.manifest.id + '] deactivate 失败:', error);
  }
  cleanupRecord(record);
  record.api = null;
  record.status = 'disabled';
  return true;
}

export function unregisterPlugin(id) {
  const key = String(id);
  const record = plugins.get(key);
  if (!record) return false;
  deactivatePlugin(key);
  plugins.delete(key);
  removePluginSettings(key);
  return true;
}

export function setPluginEnabled(id, enabled) {
  const record = plugins.get(String(id));
  if (!record) return false;
  setPluginEnabledState(record.manifest.id, !!enabled);
  if (enabled) return activatePlugin(record.manifest.id);
  return deactivatePlugin(record.manifest.id);
}

export function getPlugin(id) {
  const record = plugins.get(String(id));
  return record ? recordView(record) : null;
}

export function listPlugins() {
  return Array.from(plugins.values())
    .map(recordView)
    .sort((a, b) => (a.builtin === b.builtin ? a.id.localeCompare(b.id) : a.builtin ? -1 : 1));
}

export function getPluginApi(id) {
  const record = plugins.get(String(id));
  return record ? record.api : null;
}

export function resetPluginsForTest() {
  for (const id of Array.from(plugins.keys())) {
    try { deactivatePlugin(id); } catch (e) {}
  }
  plugins.clear();
  if (State.settings) State.settings.plugins = {};
}

export { normalizeManifest };
