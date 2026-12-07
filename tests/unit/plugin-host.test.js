// 插件宿主单元测试：schema、权限、命令/菜单生命周期、围栏注册表与错误隔离。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const core = await import('../../src/modules/core.js');
const host = await import('../../src/modules/plugins/index.js');
const menu = await import('../../src/modules/menu-registry.js');
const commands = await import('../../src/modules/commands/registry.js');

core.loadSettings();
core.State.settings.plugins = {};

test('插件 schema：默认值、类型校验与非法项过滤', () => {
  const schema = host.normalizeSettingSchema([
    { key: 'mode', type: 'select', label: '模式', options: ['a', 'b'], default: 'b' },
    { key: 'count', type: 'number', default: 99, min: 1, max: 5 },
    { key: 'on', type: 'boolean', default: true },
    { key: 'bad key', type: 'text' },
    { key: 'mode', type: 'text' },
    null,
  ]);
  assert.deepEqual(schema.map(item => item.key), ['mode', 'count', 'on']);
  assert.equal(schema[0].default, 'b');
  assert.equal(schema[1].default, 5);
  const defaults = host.defaultPluginSettings(schema);
  assert.deepEqual(defaults, { mode: 'b', count: 5, on: true });
});

test('围栏注册表：注册、重复、反注册与非法输入', () => {
  host.resetFenceRenderersForTest();
  const off = host.registerFenceRenderer('Demo', () => 'ok', { title: '演示' });
  assert.equal(host.hasFenceRenderer('demo'), true);
  assert.equal(host.getFenceRenderer('DEMO').title, '演示');
  assert.equal(host.listFenceRenderers().length, 1);
  assert.throws(() => host.registerFenceRenderer('demo', () => {}), /已存在/);
  assert.throws(() => host.registerFenceRenderer('bad lang', () => {}), /不合法/);
  assert.throws(() => host.registerFenceRenderer('x', null), /必须是函数/);
  assert.equal(off(), true);
  assert.equal(off(), false);
  assert.equal(host.hasFenceRenderer('demo'), false);
  host.resetFenceRenderersForTest();
});

test('插件生命周期：命令、菜单、设置、存储与清理', () => {
  host.resetPluginsForTest();
  menu.resetContextMenuItemsForTest();
  let ran = 0, cleaned = 0, fenceRendered = false;
  const id = host.registerPlugin({
    id: 'unit-plugin',
    name: '单元插件',
    version: '1.0.0',
    permissions: ['commands', 'menus', 'settings', 'storage', 'fence'],
    settings: [{ key: 'mode', type: 'select', options: ['a', 'b'], default: 'a' }],
    menus: [{ id: 'unit-menu', label: '单元菜单', contexts: ['editor'], run: () => { ran++; } }],
    activate(api) {
      api.commands.register('hello', 'Hello', '', () => { ran++; });
      api.fence.register('unit-fence', () => { fenceRendered = true; return '<b>ok</b>'; });
      api.settings.set({ mode: 'b' });
      api.storage.set('k', { x: 1 });
      api.onCleanup(() => { cleaned++; });
    },
  });
  const info = host.getPlugin(id);
  assert.equal(info.status, 'active');
  assert.equal(info.values.mode, 'b');
  assert.deepEqual(host.getPluginApi(id).storage.get('k'), { x: 1 });
  assert.equal(host.getPluginApi(id).storage.get('missing', 'fallback'), 'fallback');
  const command = commands.Cmds.find(c => c.id === 'unit-plugin.hello');
  assert.ok(command);
  command.run();
  assert.equal(ran, 1);
  menu.getContextMenuItem('unit-menu').run();
  assert.equal(ran, 2);
  assert.equal(host.hasFenceRenderer('unit-fence'), true);
  const renderer = host.getFenceRenderer('unit-fence');
  renderer.render('x', {}, {});
  assert.equal(fenceRendered, true);
  assert.equal(host.setPluginEnabled(id, false), true);
  assert.equal(host.getPlugin(id).status, 'disabled');
  assert.equal(commands.Cmds.some(c => c.id === 'unit-plugin.hello'), false);
  assert.equal(host.setPluginEnabled(id, true), true);
  assert.equal(commands.Cmds.some(c => c.id === 'unit-plugin.hello'), true);
  assert.equal(host.unregisterPlugin(id), true);
  assert.equal(host.getPlugin(id), null);
  assert.equal(cleaned, 2);
  assert.equal(menu.getContextMenuItem('unit-menu'), null);
  assert.equal(host.hasFenceRenderer('unit-fence'), false);
});

test('插件错误隔离：activate 抛错与权限不足都落到 error', () => {
  host.resetPluginsForTest();
  const thrown = host.registerPlugin({ id: 'unit-bad', name: '坏插件', activate() { throw new Error('boom'); } });
  assert.equal(host.getPlugin(thrown).status, 'error');
  assert.match(host.getPlugin(thrown).error, /boom/);
  const denied = host.registerPlugin({
    id: 'unit-denied', name: '无权限', permissions: ['settings'],
    activate(api) { api.commands.register('x', 'X', '', () => {}); },
  });
  assert.equal(host.getPlugin(denied).status, 'error');
  assert.match(host.getPlugin(denied).error, /权限/);
  host.unregisterPlugin(thrown);
  host.unregisterPlugin(denied);
});

test('插件 API：未授权能力直接抛错，命令 id 校验', () => {
  host.resetPluginsForTest();
  const id = host.registerPlugin({
    id: 'unit-api', name: 'API', permissions: ['commands'],
    activate(api) {
      assert.throws(() => api.settings.get(), /权限/);
      assert.throws(() => api.menus.register({ menus: [] }), /权限/);
      assert.throws(() => api.commands.register('bad id', 'x', '', () => {}), /不合法/);
      assert.throws(() => api.commands.register('ok', 'x', '', null), /必须是函数/);
    },
  });
  assert.equal(host.getPlugin(id).status, 'active');
  host.unregisterPlugin(id);
  assert.equal(host.listPlugins().length, 0);
});

test('插件 API：命令回调异常被隔离，反注册与存储删除', () => {
  host.resetPluginsForTest();
  const id = host.registerPlugin({
    id: 'unit-safe', name: 'Safe', permissions: ['commands', 'menus', 'settings', 'storage'],
    activate(api) {
      api.commands.register('boom', 'Boom', '', () => { throw new Error('command boom'); });
      api.commands.register('gone', 'Gone', '', () => {});
      api.menus.register({ id: 'unit-safe-menus', name: 'Safe', menus: [{ id: 'unit-safe-menu', label: '项', contexts: ['editor'], run: () => {} }] });
      api.storage.set('x', 1);
      api.storage.remove('x');
      assert.equal(api.storage.get('x', 'fallback'), 'fallback');
      assert.equal(api.commands.unregister('unit-safe.gone'), true);
      assert.equal(api.menus.unregister('unit-safe-menus'), true);
    },
  });
  assert.equal(host.getPlugin(id).status, 'active');
  const command = commands.Cmds.find(c => c.id === 'unit-safe.boom');
  assert.equal(command.run(), undefined);
  assert.equal(commands.Cmds.some(c => c.id === 'unit-safe.gone'), false);
  host.unregisterPlugin(id);
});

test('插件 registry：异步失败、deactivate 抛错、缺失 id 与非法 manifest', async () => {
  host.resetPluginsForTest();
  const asyncId = host.registerPlugin({
    id: 'unit-async', name: 'Async',
    async activate() { throw new Error('async boom'); },
  });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(host.getPlugin(asyncId).status, 'error');
  const deact = host.registerPlugin({
    id: 'unit-deact', name: 'Deact',
    deactivate() { throw new Error('deact boom'); },
  });
  assert.equal(host.setPluginEnabled(deact, false), true);
  assert.equal(host.getPlugin(deact).status, 'disabled');
  assert.equal(host.activatePlugin('missing'), false);
  assert.equal(host.deactivatePlugin('missing'), false);
  assert.equal(host.unregisterPlugin('missing'), false);
  assert.equal(host.setPluginEnabled('missing', true), false);
  assert.equal(host.getPluginApi('missing'), null);
  assert.equal(host.getPlugin('missing'), null);
  assert.throws(() => host.normalizeManifest(null), /manifest/);
  assert.throws(() => host.normalizeManifest({ id: 'bad id', name: 'x' }), /id/);
  assert.throws(() => host.normalizeManifest({ id: 'ok' }), /name/);
  assert.throws(() => host.normalizeManifest({ id: 'ok', name: 'x', activate: 1 }), /activate/);
  assert.throws(() => host.normalizeManifest({ id: 'ok', name: 'x', deactivate: 1 }), /deactivate/);
  assert.throws(() => host.normalizeManifest({ id: 'ok', name: 'x', menus: [1] }), /menus/);
  host.unregisterPlugin(asyncId);
  host.unregisterPlugin(deact);
});

test('插件 settings：空 schema、select 对象选项、非法值与删除', () => {
  host.resetPluginsForTest();
  const schema = host.normalizeSettingSchema([
    { key: 'empty', type: 'select', options: [] },
    { key: 'obj', type: 'select', options: [{ value: 'x', label: 'X' }, { value: '' }] },
    { key: 'text', type: 'text', default: null },
    { key: 'num', type: 'number', default: NaN, min: 2 },
  ]);
  assert.equal(schema[0].options[0].value, '');
  assert.deepEqual(schema[1].options, [{ value: 'x', label: 'X' }]);
  assert.equal(schema[2].default, '');
  assert.equal(schema[3].default, 2);
  assert.equal(host.getPluginSettings('unit-settings-none', []).x, undefined);
  assert.equal(host.setPluginSettings('unit-settings-none', { a: 1, 'bad key': 2, o: { x: 1 } }).a, 1);
  assert.equal(host.setPluginSettings('unit-settings-none', { b: true }).b, true);
  assert.equal(host.isPluginEnabledState('unit-settings-none'), true);
  assert.equal(host.setPluginEnabledState('unit-settings-none', false), false);
  assert.equal(host.isPluginEnabledState('unit-settings-none'), false);
  assert.equal(host.removePluginSettings('unit-settings-none'), true);
  assert.equal(host.removePluginSettings('unit-settings-none'), false);
  assert.equal(host.getPluginSettings('unit-settings-none', []).x, undefined);
});

test('插件 settings：更多 schema 与状态分支', () => {
  host.resetPluginsForTest();
  assert.deepEqual(host.normalizeSettingSchema(null), []);
  assert.deepEqual(host.normalizeSettingSchema([null, 1, {}, { key: 'x', type: 'unknown' }]).map(x => x.type), ['text']);
  const schema = host.normalizeSettingSchema([
    { key: 's1', type: 'select' },
    { key: 's2', type: 'select', options: ['a'], default: 'missing' },
    { key: 's3', type: 'select', options: [{ value: 'v' }] },
    { key: 't1', type: 'text', default: 'v' },
  ]);
  assert.equal(schema[0].options[0].value, '');
  assert.equal(schema[1].default, 'a');
  assert.deepEqual(schema[2].options, [{ value: 'v', label: 'v' }]);
  assert.equal(schema[3].default, 'v');

  core.State.settings.plugins = { p: { enabled: false, settings: null } };
  assert.equal(host.isPluginEnabledState('p'), false);
  assert.equal(host.ensurePluginSettings('p', [{ key: 'a', type: 'text' }], true).enabled, false);
  assert.equal(host.getPluginSettings('p', []).a, '');
  core.State.settings.plugins.p.settings = null;
  assert.equal(host.setPluginSettings('p', null, []).a, undefined);

  const full = [
    { key: 'b', type: 'boolean', default: false },
    { key: 'n', type: 'number', default: 1 },
    { key: 's', type: 'select', options: ['a', 'b'], default: 'a' },
  ];
  host.setPluginSettings('p', { b: 'true', n: 'abc', s: 'z' }, full);
  assert.deepEqual(host.getPluginSettings('p', full), { b: true, n: 1, s: 'a' });
  host.setPluginSettings('p', null, full);
  core.State.settings.plugins = null;
  assert.equal(host.isPluginEnabledState('new'), true);
  assert.equal(host.removePluginSettings('missing'), false);
});

test('插件 API：更多权限/参数/错误分支', () => {
  host.resetPluginsForTest();
  const id = host.registerPlugin({
    id: 'unit-api-more', name: 'API More', permissions: ['commands', 'menus', 'fence', 'settings', 'storage'],
    activate(api) {
      assert.throws(() => api.commands.register('', 'x', '', () => {}), /不合法/);
      api.commands.register('empty', '', '', () => {});
      assert.equal(api.commands.unregister(''), false);
      api.menus.register({ id: 'unit-api-more-extra', menus: [{ id: 'unit-api-more-cmd', label: '命令项', contexts: ['editor'], command: 'unit-api-more.empty' }] });
      assert.equal(api.menus.unregister('unit-api-more-extra'), true);
      const off = api.fence.register('unit-api-more-fence', () => { throw new Error('fence boom'); });
      assert.throws(() => host.getFenceRenderer('unit-api-more-fence').render('x', {}, {}), /fence boom/);
      off();
      api.storage.set('corrupt', 1);
      localStorage.setItem('me-plugin:unit-api-more:corrupt', '{bad');
      assert.equal(api.storage.get('corrupt', 'fb'), 'fb');
      api.ui.toast('x');
      api.log('x');
    },
    deactivate() { throw new Error('deact boom'); },
    menus: [{ id: 'unit-api-more-menu', label: '菜单', contexts: ['editor'], run: () => { throw new Error('menu boom'); } }],
  });
  assert.equal(host.getPlugin(id).status, 'active');
  // 菜单回调异常由 safeCall 隔离；直接调用包装后的 run 验证不冒泡
  const wrapped = menu.getContextMenuItem('unit-api-more-menu');
  assert.ok(wrapped);
  assert.equal(wrapped.run(), undefined);
  assert.equal(host.getPluginApi(id).menus.unregister(), true);
  host.setPluginEnabled(id, false);
  host.setPluginEnabled(id, false);
  host.deactivatePlugin(id);
  host.unregisterPlugin(id);
});

test('插件 settings：状态容器与无 schema 分支', () => {
  host.resetPluginsForTest();
  const saved = core.State.settings;
  core.State.settings = null;
  assert.equal(host.getPluginSettings('state-plugin', []).x, undefined);
  core.State.settings = { plugins: [] };
  assert.equal(host.isPluginEnabledState('state-plugin'), true);
  core.State.settings = { plugins: { p: { enabled: true, settings: 'bad' } } };
  assert.deepEqual(host.getPluginSettings('p', []), {});
  host.setPluginSettings('p', { ok: 'v' });
  assert.equal(host.getPluginSettings('p', []).ok, 'v');
  host.setPluginSettings('p', Object.assign(Object.create(null), { n: null, f: () => {}, o: {} }), []);
  assert.equal(host.getPluginSettings('p', []).n, null);
  core.State.settings = saved;
});

test('插件 registry：重复注册、内置排序、字符串异常与清理异常', () => {
  host.resetPluginsForTest();
  const a = host.registerPlugin({ id: 'unit-a', name: 'A', builtin: false, meta: { x: 1 } });
  const b = host.registerPlugin({ id: 'unit-b', name: 'B', builtin: true });
  assert.deepEqual(host.listPlugins().map(p => p.id), ['unit-b', 'unit-a']);
  assert.throws(() => host.registerPlugin({ id: a, name: 'dup' }), /已注册/);
  const str = host.registerPlugin({ id: 'unit-string', name: 'S', activate() { throw 'string boom'; } });
  assert.equal(host.getPlugin(str).status, 'error');
  assert.equal(host.getPlugin(str).error, 'string boom');
  const cleanup = host.registerPlugin({
    id: 'unit-cleanup', name: 'C',
    activate(api) { api.onCleanup(() => { throw new Error('cleanup boom'); }); },
  });
  assert.equal(host.unregisterPlugin(cleanup), true);
  const deact = host.registerPlugin({ id: 'unit-reset', name: 'R', deactivate() { throw new Error('deact'); } });
  host.resetPluginsForTest();
  assert.equal(host.listPlugins().length, 0);
  host.unregisterPlugin(a);host.unregisterPlugin(b);host.unregisterPlugin(str);host.unregisterPlugin(deact);
});

test('插件宿主：补齐空值、重复激活与默认菜单分支', () => {
  host.resetPluginsForTest();
  assert.throws(() => host.registerFenceRenderer('', () => {}), /不合法/);
  assert.throws(() => host.registerFenceRenderer(null, () => {}), /不合法/);
  host.registerPlugin({ id: 'unit-empty-menus', name: 'M', menus: [] });
  host.registerPlugin({ id: 'unit-null-activate', name: 'N', activate: null });
  const twice = host.registerPlugin({ id: 'unit-twice', name: 'T' });
  assert.equal(host.activatePlugin(twice), true);
  assert.equal(host.activatePlugin(twice), true);

  const menuPlugin = host.registerPlugin({
    id: 'unit-menu-defaults', name: 'Menu', permissions: ['menus', 'commands'],
    activate(api) {
      api.menus.register({ menus: [{ id: 'unit-menu-def', label: '默认', contexts: ['editor'], run: () => {} }] });
      assert.equal(api.menus.unregister(), true);
      api.menus.register({ id: 'unit-menu-cmd', menus: [{ id: 'unit-menu-command', label: '命令', contexts: ['editor'], command: 'unit-menu-defaults.x' }] });
      api.menus.unregister('unit-menu-cmd');
      api.commands.register('boom-string', 'B', '', () => { throw 'string'; });
    },
  });
  assert.equal(host.getPlugin(menuPlugin).status, 'active');
  commands.Cmds.find(c => c.id === 'unit-menu-defaults.boom-string').run();

  assert.equal(host.normalizeSettingSchema([{ key: 'only' }])[0].label, 'only');
  const saved = core.State.settings;
  core.State.settings = { plugins: undefined };
  assert.equal(host.removePluginSettings('x'), false);
  core.State.settings = saved;
  host.resetPluginsForTest();
});
