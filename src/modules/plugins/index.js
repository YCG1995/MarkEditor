export {
  registerPlugin, activatePlugin, deactivatePlugin, unregisterPlugin,
  setPluginEnabled, getPlugin, getPluginApi, listPlugins, resetPluginsForTest, normalizeManifest,
} from './registry.js';
export {
  registerFenceRenderer, unregisterFenceRenderer, getFenceRenderer, hasFenceRenderer,
  listFenceRenderers, resetFenceRenderersForTest,
} from './fence-registry.js';
export {
  normalizeSettingSchema, defaultPluginSettings, getPluginSettings, setPluginSettings,
  setPluginEnabledState, isPluginEnabledState, removePluginSettings, ensurePluginSettings,
} from './settings.js';
export { createPluginApi, DEFAULT_PLUGIN_PERMISSIONS } from './api.js';
export { renderPluginSettings, applyPluginSettingsPanel } from './settings-ui.js';
export { runPluginSelfCheck, renderPluginSelfCheck, openPluginSelfCheck, bootstrapPluginSelfCheck } from './self-check-runtime.js';
