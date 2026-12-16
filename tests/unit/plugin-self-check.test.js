import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import { checkPluginEntries, formatPluginSelfCheck, formatPluginSelfCheckIssue } from '../../src/modules/plugins/self-check.js';
const core = await import('../../src/modules/core.js');
const host = await import('../../src/modules/plugins/index.js');
const menu = await import('../../src/modules/menu-registry.js');
const commands = await import('../../src/modules/commands/registry.js');
core.loadSettings();
core.State.settings.plugins = {};

const item = (id, extra = {}) => ({ id, label: '项 ' + id, contexts: ['editor'], command: '', run: () => {}, plugin: '', ...extra });

test('无插件入口时自检通过，汇总计数正确', () => {
  const r = checkPluginEntries({ plugins: [], menuPlugins: [], menuItems: [], commandMap: {}, commands: [] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.summary, { plugins: 0, menuPlugins: 0, menuItems: 0, commands: 0, issues: 0 });
});

test('插件启用失败与缺失 id 都给出可诊断问题', () => {
  const r = checkPluginEntries({
    plugins: [
      { id: 'bad', name: '坏插件', status: 'error', error: 'boom', menuIds: [] },
      { name: '匿名', status: 'active' },
    ],
    menuPlugins: [], menuItems: [], commandMap: {}, commands: [],
  });
  assert.equal(r.ok, false);
  const codes = r.issues.map(x => x.code);
  assert.ok(codes.includes('PLUGIN_ERROR'));
  assert.ok(codes.includes('PLUGIN_ID_MISSING'));
  assert.match(r.issues.find(x => x.code === 'PLUGIN_ERROR').message, /坏插件.*boom/);
});

test('活跃插件声明的菜单未注册会被发现（按 menuIds 与数量两种口径）', () => {
  const r = checkPluginEntries({
    plugins: [
      { id: 'p1', name: 'P1', status: 'active', menuIds: ['a', 'b'] },
      { id: 'p2', name: 'P2', status: 'active', menus: 2, menuIds: null },
    ],
    menuPlugins: [],
    menuItems: [item('a', { plugin: 'p1' }), item('x', { plugin: 'p2' })],
    commandMap: {}, commands: [],
  });
  const issues = r.issues.filter(x => x.code === 'PLUGIN_MENU_MISSING');
  assert.equal(issues.length, 2);
  assert.match(issues[0].message, /未注册：b/);
  assert.match(issues[1].message, /声明 2 个菜单项，运行时只注册 1 个/);
  const ok = checkPluginEntries({
    plugins: [{ id: 'p1', name: 'P1', status: 'active', menuIds: ['a'] }],
    menuPlugins: [], menuItems: [item('a', { plugin: 'p1' })], commandMap: {}, commands: [],
  });
  assert.equal(ok.ok, true);
  const disabled = checkPluginEntries({
    plugins: [{ id: 'off', name: 'Off', status: 'disabled', menuIds: ['z'] }],
    menuPlugins: [], menuItems: [], commandMap: {}, commands: [],
  });
  assert.equal(disabled.ok, true);
});

test('菜单插件与菜单项归属不一致/缺失会报错', () => {
  const r = checkPluginEntries({
    plugins: [],
    menuPlugins: [{ id: 'mp', name: '菜单插件', itemIds: ['a', 'missing'] }],
    menuItems: [item('a', { plugin: 'other' }), item('dup'), item('dup')],
    commandMap: {}, commands: [],
  });
  const codes = r.issues.map(x => x.code);
  assert.ok(codes.includes('MENU_PLUGIN_ITEM_MISSING'));
  assert.ok(codes.includes('MENU_PLUGIN_ITEM_OWNERSHIP'));
  assert.ok(codes.includes('MENU_ITEM_DUPLICATE'));
  const orphan = checkPluginEntries({
    plugins: [], menuPlugins: [], menuItems: [item('a', { plugin: 'ghost' })], commandMap: {}, commands: [],
  });
  assert.equal(orphan.issues.some(x => x.code === 'MENU_ITEM_ORPHAN_PLUGIN'), true);
});

test('菜单项字段、动作与命令引用校验', () => {
  const r = checkPluginEntries({
    plugins: [],
    menuPlugins: [],
    menuItems: [
      item('', { label: '' }),
      item('no-action', { run: null, command: '' }),
      item('missing-cmd', { command: 'nope.cmd' }),
      item('bad-cmd', { command: 'broken' }),
      item('file-cmd', { command: 'ok', run: null, contexts: ['file'] }),
    ],
    commandMap: { broken: { id: 'broken', run: null }, ok: { id: 'ok', run: () => {} } },
    commands: [],
  });
  const codes = r.issues.map(x => x.code);
  assert.ok(codes.includes('MENU_ITEM_FIELD_MISSING'));
  assert.ok(codes.includes('MENU_ITEM_NO_ACTION'));
  assert.ok(codes.includes('MENU_ITEM_COMMAND_MISSING'));
  assert.ok(codes.includes('MENU_ITEM_COMMAND_INVALID'));
  assert.equal(r.issues.some(x => x.code === 'MENU_ITEM_CONTEXT_ACTION' && /file/.test(x.message)), true);
  const ok = checkPluginEntries({
    plugins: [], menuPlugins: [],
    menuItems: [item('cmd', { command: 'ok', run: null }), item('file-run', { contexts: ['file'], command: 'ok' })],
    commandMap: { ok: { id: 'ok', run: () => {} } }, commands: [],
  });
  assert.equal(ok.ok, true);
});

test('插件前缀命令未进入运行时命令映射与无效命令都会被检出', () => {
  const r = checkPluginEntries({
    plugins: [{ id: 'plug', name: 'Plug', status: 'active', menuIds: [] }],
    menuPlugins: [], menuItems: [],
    commandMap: { 'plug.bad': { id: 'plug.bad', run: null }, 'other.bad': { id: 'other.bad' } },
    commands: [{ id: 'plug.ok', run: () => {} }, { id: 'plug.bad', run: () => {} }, { id: 'builtin', run: () => {} }],
  });
  const codes = r.issues.map(x => x.code);
  assert.ok(codes.includes('PLUGIN_COMMAND_UNMAPPED'));
  assert.ok(codes.includes('COMMAND_INVALID'));
  const unmapped = r.issues.filter(x => x.code === 'PLUGIN_COMMAND_UNMAPPED');
  assert.equal(unmapped.length, 2);
  assert.ok(unmapped.some(x => /plug\.ok/.test(x.message)));
  assert.ok(unmapped.some(x => /plug\.bad/.test(x.message)));
});

test('运行时自检：真实插件宿主注册缺命令菜单与失败插件后能发现问题，清理后恢复通过', () => {
  host.resetPluginsForTest();
  menu.resetContextMenuItemsForTest();
  const badId = host.registerPlugin({ id: 'unit-selfcheck-bad', name: '坏插件', activate() { throw new Error('selfcheck boom'); } });
  const menuId = host.registerPlugin({
    id: 'unit-selfcheck-menu', name: '缺命令插件', permissions: ['menus'],
    menus: [{ id: 'unit-selfcheck-item', label: '缺失命令菜单', contexts: ['editor'], command: 'unit-selfcheck-menu.missing' }],
  });
  const r1 = host.runPluginSelfCheck();
  assert.equal(r1.ok, false);
  assert.ok(r1.issues.some(x => x.code === 'PLUGIN_ERROR' && x.pluginId === 'unit-selfcheck-bad'));
  assert.ok(r1.issues.some(x => x.code === 'MENU_ITEM_COMMAND_MISSING' && x.itemId === 'unit-selfcheck-item'));
  host.unregisterPlugin(badId);
  host.unregisterPlugin(menuId);
  const r2 = host.runPluginSelfCheck();
  assert.equal(r2.ok, true);
  assert.equal(r2.issues.length, 0);
  host.resetPluginsForTest();
  menu.resetContextMenuItemsForTest();
});

test('诊断文案：单条与整份报告格式稳定，便于直接贴 issue', () => {
  const issue = { code: 'PLUGIN_ERROR', severity: 'error', message: '插件“坏插件”启用失败：boom', pluginId: 'bad', itemId: '' };
  assert.equal(formatPluginSelfCheckIssue(issue), '[PLUGIN_ERROR][错误] 插件“坏插件”启用失败：boom（plugin=bad）');
  assert.equal(formatPluginSelfCheckIssue({ code: 'X', message: 'm', pluginId: 'p', itemId: 'i' }), '[X][问题] m（plugin=p, item=i）');
  assert.equal(formatPluginSelfCheckIssue(null), '');
  const report = formatPluginSelfCheck({
    ok: false,
    issues: [issue, { code: 'MENU_ITEM_COMMAND_MISSING', severity: 'error', message: '菜单项缺命令', pluginId: 'p1', itemId: 'i1' }],
    summary: { plugins: 2, menuPlugins: 1, menuItems: 3, commands: 120 },
  }, { version: '2.9.55', at: '2026-12-16 13:30' });
  const lines = report.split('\n');
  assert.equal(lines[0], 'MarkEditor 插件入口自检 v2.9.55');
  assert.equal(lines[1], '插件 2 / 菜单插件 1 / 菜单项 3 / 命令 120');
  assert.equal(lines[2], '结论：发现 2 个问题');
  assert.ok(report.includes('时间：2026-12-16 13:30'));
  assert.ok(report.includes('- [PLUGIN_ERROR][错误] 插件“坏插件”启用失败：boom（plugin=bad）'));
  assert.ok(report.includes('- [MENU_ITEM_COMMAND_MISSING][错误] 菜单项缺命令（plugin=p1, item=i1）'));
  const pass = formatPluginSelfCheck({ ok: true, issues: [], summary: { plugins: 0, menuPlugins: 0, menuItems: 0, commands: 5 } });
  assert.equal(pass.split('\n')[2], '结论：通过（0 个问题）');
  assert.equal(pass.split('\n').length, 3);
  assert.equal(formatPluginSelfCheck(null).split('\n')[2], '结论：通过（0 个问题）');
});
