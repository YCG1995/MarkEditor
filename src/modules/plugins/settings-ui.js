/* 插件设置面板：把 manifest.settings schema 渲染到偏好设置弹窗。 */
import { $, $$, escapeHtml, escapeAttr } from '../core.js';
import { listPlugins, setPluginEnabled } from './registry.js';
import { setPluginSettings } from './settings.js';
import { renderPluginSelfCheck } from './self-check-runtime.js';

function control(item, value) {
  const id = 'plugin-set-' + item.key.replace(/[^A-Za-z0-9_-]/g, '-');
  const common = 'data-plugin-setting="' + escapeAttr(item.key) + '"';
  if (item.type === 'boolean') {
    return '<label class="plugin-check"><input type="checkbox" ' + common + (value === true ? ' checked' : '') + '> ' + escapeHtml(item.label) + '</label>';
  }
  if (item.type === 'select') {
    return '<label class="plugin-field"><span>' + escapeHtml(item.label) + '</span><select class="inp" ' + common + '>' +
      item.options.map(option => '<option value="' + escapeAttr(option.value) + '"' + (String(value) === option.value ? ' selected' : '') + '>' + escapeHtml(option.label) + '</option>').join('') +
      '</select></label>';
  }
  if (item.type === 'textarea') {
    return '<label class="plugin-field"><span>' + escapeHtml(item.label) + '</span><textarea class="inp" rows="3" ' + common + '>' + escapeHtml(value) + '</textarea></label>';
  }
  const type = item.type === 'number' ? 'number' : item.type === 'color' ? 'color' : 'text';
  const extra = item.type === 'number'
    ? (Number.isFinite(item.min) ? ' min="' + item.min + '"' : '') + (Number.isFinite(item.max) ? ' max="' + item.max + '"' : '') + (Number.isFinite(item.step) ? ' step="' + item.step + '"' : '')
    : '';
  return '<label class="plugin-field"><span>' + escapeHtml(item.label) + '</span><input class="inp" id="' + id + '" type="' + type + '" ' + common + extra + ' value="' + escapeAttr(value == null ? '' : value) + '"></label>';
}

export function renderPluginSettings(root = document) {
  const box = $('#settings-plugins', root);
  if (!box) return [];
  const plugins = listPlugins();
  box.hidden = !plugins.length;
  box.innerHTML = plugins.map(plugin => {
    const controls = (plugin.settings || []).map(item => control(item, plugin.values && plugin.values[item.key] != null ? plugin.values[item.key] : item.default)).join('');
    const status = plugin.status === 'error' ? '<div class="plugin-error">' + escapeHtml(plugin.error || '启用失败') + '</div>' : '';
    return '<section class="plugin-settings" data-plugin-id="' + escapeAttr(plugin.id) + '">' +
      '<div class="plugin-settings-head"><label class="plugin-check"><input type="checkbox" data-plugin-enabled' + (plugin.enabled ? ' checked' : '') + '> <strong>' + escapeHtml(plugin.name) + '</strong></label>' +
      '<span class="easy-hint">' + escapeHtml(plugin.id) + ' · v' + escapeHtml(plugin.version) + (plugin.builtin ? ' · 内置' : '') + '</span></div>' +
      (plugin.description ? '<div class="easy-hint">' + escapeHtml(plugin.description) + '</div>' : '') +
      status + (controls ? '<div class="plugin-settings-fields">' + controls + '</div>' : '') +
      '</section>';
  }).join('');
  renderPluginSelfCheck(root);
  return plugins;
}

function readControl(input) {
  if (input.type === 'checkbox') return input.checked;
  if (input.type === 'number') return Number(input.value);
  return input.value;
}

export function applyPluginSettingsPanel(root = document) {
  const box = $('#settings-plugins', root);
  if (!box) return;
  for (const group of $$('.plugin-settings', box)) {
    const id = group.dataset.pluginId;
    const plugin = listPlugins().find(item => item.id === id);
    if (!plugin) continue;
    const patch = {};
    for (const input of $$('[data-plugin-setting]', group)) patch[input.dataset.pluginSetting] = readControl(input);
    setPluginSettings(id, patch, plugin.settings);
    const enabledInput = $('[data-plugin-enabled]', group);
    const enabled = enabledInput ? enabledInput.checked : plugin.enabled;
    if (enabled !== plugin.enabled) setPluginEnabled(id, enabled);
  }
}
