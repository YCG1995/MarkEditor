/* 插件设置：schema 校验、默认值合并与持久化。所有值都落在 State.settings.plugins[id].settings。 */
import { State, saveSettings } from '../core.js';

export const PLUGIN_SETTING_TYPES = new Set(['boolean', 'number', 'text', 'textarea', 'select', 'color']);

export function normalizeSettingSchema(schema) {
  if (!Array.isArray(schema)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of schema) {
    if (!raw || typeof raw !== 'object') continue;
    const key = String(raw.key || '').trim();
    if (!key || !/^[A-Za-z0-9_.-]+$/.test(key) || seen.has(key)) continue;
    seen.add(key);
    const type = PLUGIN_SETTING_TYPES.has(raw.type) ? raw.type : 'text';
    const item = {
      key,
      type,
      label: String(raw.label || key),
      description: String(raw.description || ''),
      default: raw.default,
    };
    if (type === 'number') {
      item.min = Number.isFinite(raw.min) ? raw.min : undefined;
      item.max = Number.isFinite(raw.max) ? raw.max : undefined;
      item.step = Number.isFinite(raw.step) ? raw.step : undefined;
      item.default = clampNumber(raw.default, item);
    } else if (type === 'boolean') {
      item.default = raw.default === true;
    } else if (type === 'select') {
      item.options = (Array.isArray(raw.options) ? raw.options : []).map(option => {
        if (option && typeof option === 'object') return { value: String(option.value), label: String(option.label || option.value) };
        return { value: String(option), label: String(option) };
      }).filter(option => option.value !== '');
      if (!item.options.length) item.options = [{ value: '', label: '（空）' }];
      item.default = String(raw.default == null ? item.options[0].value : raw.default);
      if (!item.options.some(option => option.value === item.default)) item.default = item.options[0].value;
    } else {
      item.default = String(raw.default == null ? '' : raw.default);
    }
    out.push(item);
  }
  return out;
}

function clampNumber(value, schema) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = Number(schema && schema.default);
  if (!Number.isFinite(n)) n = 0;
  if (Number.isFinite(schema.min)) n = Math.max(schema.min, n);
  if (Number.isFinite(schema.max)) n = Math.min(schema.max, n);
  return n;
}

export function defaultPluginSettings(schema) {
  const out = {};
  for (const item of normalizeSettingSchema(schema)) out[item.key] = item.default;
  return out;
}

function pluginBucket(id, create = true) {
  if (!State.settings) State.settings = {};
  if (!State.settings.plugins || typeof State.settings.plugins !== 'object') State.settings.plugins = {};
  let bucket = State.settings.plugins[id];
  if (!bucket && create) {
    bucket = { enabled: true, settings: {} };
    State.settings.plugins[id] = bucket;
  }
  if (bucket && (!bucket.settings || typeof bucket.settings !== 'object')) bucket.settings = {};
  return bucket || null;
}

export function ensurePluginSettings(id, schema, enabled = true) {
  const bucket = pluginBucket(id, true);
  const defaults = defaultPluginSettings(schema);
  bucket.settings = { ...defaults, ...bucket.settings };
  if (typeof bucket.enabled !== 'boolean') bucket.enabled = enabled !== false;
  return bucket;
}

export function getPluginSettings(id, schema) {
  const bucket = pluginBucket(id, true);
  const defaults = defaultPluginSettings(schema);
  return { ...defaults, ...(bucket.settings || {}) };
}

export function setPluginSettings(id, patch, schema) {
  const bucket = pluginBucket(id, true);
  const normalizedSchema = normalizeSettingSchema(schema);
  const next = { ...(bucket.settings || {}) };
  for (const item of normalizedSchema) {
    if (!patch || !Object.prototype.hasOwnProperty.call(patch, item.key)) continue;
    next[item.key] = coerceSettingValue(item, patch[item.key]);
  }
  // 未声明 schema 的插件允许保存任意标量键，但不能写入对象/函数。
  if (!normalizedSchema.length && patch && typeof patch === 'object') {
    for (const [key, value] of Object.entries(patch)) {
      if (/^[A-Za-z0-9_.-]+$/.test(key) && (value == null || ['string', 'number', 'boolean'].includes(typeof value))) next[key] = value;
    }
  }
  bucket.settings = next;
  saveSettings();
  return { ...next };
}

function coerceSettingValue(item, value) {
  if (item.type === 'boolean') return value === true || value === 'true' || value === 1;
  if (item.type === 'number') return clampNumber(value, item);
  if (item.type === 'select') {
    const text = String(value == null ? '' : value);
    return item.options.some(option => option.value === text) ? text : item.default;
  }
  return String(value == null ? '' : value);
}

export function setPluginEnabledState(id, enabled) {
  const bucket = pluginBucket(id, true);
  bucket.enabled = !!enabled;
  saveSettings();
  return bucket.enabled;
}

export function isPluginEnabledState(id) {
  const bucket = pluginBucket(id, false);
  return !bucket || bucket.enabled !== false;
}

export function removePluginSettings(id) {
  if (!State.settings || !State.settings.plugins) return false;
  const existed = Object.prototype.hasOwnProperty.call(State.settings.plugins, id);
  delete State.settings.plugins[id];
  saveSettings();
  return existed;
}
