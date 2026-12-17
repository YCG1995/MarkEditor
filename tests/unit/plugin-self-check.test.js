import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import { checkPluginEntries, formatPluginSelfCheck, formatPluginSelfCheckIssue, collectEntrySnapshot, collectEntryOwners, parseEntryKey, diffEntrySnapshot, makePluginBaseline, parsePluginBaseline, baselineDriftIssues, summarizePluginHealth, formatPluginHealthSummary, formatPluginHealthTitle, healthTransition, PLUGIN_BASELINE_KEY, ENTRY_KIND_LABEL } from '../../src/modules/plugins/self-check.js';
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

test('入口快照只收插件侧入口且稳定排序', () => {
  const input = {
    plugins: [
      { id: 'p1', name: 'P1', status: 'active', menuIds: ['a'] },
      { id: 'off', name: 'Off', status: 'disabled' },
      { name: '匿名', status: 'active' },
    ],
    menuPlugins: [{ id: 'mp1', name: 'MP1', itemIds: ['a'] }],
    menuItems: [{ id: 'a', plugin: 'p1' }, { id: ' ping ', plugin: '' }, null],
    commands: [{ id: 'p1.run' }, { id: 'bold' }, { id: 'off.x' }, { id: 'p10.y' }, { id: '' }, null],
  };
  assert.deepEqual(collectEntrySnapshot(input), [
    'command:p1.run', 'menuItem:a', 'menuItem:ping', 'menuPlugin:mp1', 'plugin:p1',
  ]);
  assert.deepEqual(collectEntrySnapshot(), []);
  assert.deepEqual(collectEntrySnapshot({ plugins: null, commands: undefined }), []);
  assert.equal(PLUGIN_BASELINE_KEY, 'me-plugin-selfcheck-baseline');
  assert.deepEqual(ENTRY_KIND_LABEL, { plugin: '插件', menuPlugin: '菜单插件', menuItem: '菜单项', command: '命令' });
});

test('入口键解析：只认 kind:id，id 内可含冒号', () => {
  assert.deepEqual(parseEntryKey('menuItem:a:b'), { key: 'menuItem:a:b', kind: 'menuItem', id: 'a:b' });
  assert.equal(parseEntryKey(':x'), null);
  assert.equal(parseEntryKey('x:'), null);
  assert.equal(parseEntryKey('nocolon'), null);
  assert.equal(parseEntryKey(''), null);
  assert.equal(parseEntryKey(null), null);
});

test('快照对比给出新增与减少，按 key 排序并忽略坏键', () => {
  const d = diffEntrySnapshot(
    ['plugin:a', 'menuItem:x', 'menuItem:keep', 'bad', ':z', 42],
    ['plugin:a', 'menuItem:keep', 'menuItem:new', 'plugin:b', null],
  );
  assert.deepEqual(d.removed.map(e => e.key), ['menuItem:x']);
  assert.deepEqual(d.added.map(e => e.key), ['menuItem:new', 'plugin:b']);
  assert.deepEqual(diffEntrySnapshot(null, undefined), { added: [], removed: [] });
  assert.deepEqual(diffEntrySnapshot(['plugin:a'], ['plugin:a']), { added: [], removed: [] });
});

test('基线生成与宽容解析，坏数据不抛错', () => {
  const b = makePluginBaseline({ plugins: [{ id: 'p1', status: 'active' }], menuPlugins: [], menuItems: [], commands: [] }, { version: '2.9.55', at: '2026/12/16 14:00' });
  assert.deepEqual(b, { version: '2.9.55', at: '2026/12/16 14:00', entries: ['plugin:p1'], owners: { 'plugin:p1': 'p1' } });
  assert.deepEqual(parsePluginBaseline(JSON.stringify(b)), b);
  assert.deepEqual(makePluginBaseline().entries, []);
  assert.deepEqual(makePluginBaseline().owners, {});
  assert.equal(parsePluginBaseline('{oops'), null);
  assert.equal(parsePluginBaseline(null), null);
  assert.equal(parsePluginBaseline({ entries: 'x' }), null);
  assert.equal(parsePluginBaseline('123'), null);
  assert.deepEqual(parsePluginBaseline({ entries: ['plugin:a', 'plugin:a', 123, 'bad', null] }), { version: '', at: '', entries: ['plugin:a'], owners: {} });
  assert.deepEqual(parsePluginBaseline({ version: 3, at: null, entries: [] }), { version: '', at: '', entries: [], owners: {} });
  assert.deepEqual(parsePluginBaseline({ entries: [], owners: { 'menuItem:m': 'p1', 'menuItem:x': 5, 'menuItem:y': '' } }).owners, { 'menuItem:m': 'p1' });
  assert.deepEqual(parsePluginBaseline({ entries: [], owners: ['bad'] }).owners, {});
});

test('入口归属映射：各 kind 对应到所属插件，按 key 排序', () => {
  const input = {
    plugins: [
      { id: 'p1', status: 'active' },
      { id: 'off', status: 'disabled' },
    ],
    menuPlugins: [{ id: 'mp1', itemIds: ['m1'] }],
    menuItems: [{ id: 'm1', plugin: 'mp1' }, { id: 'm2', plugin: '' }],
    commands: [{ id: 'p1.run' }, { id: 'off.run' }, { id: 'bold' }],
  };
  const owners = collectEntryOwners(input);
  assert.deepEqual(owners, {
    'command:p1.run': 'p1',
    'menuItem:m1': 'mp1',
    'menuItem:m2': '',
    'menuPlugin:mp1': 'mp1',
    'plugin:p1': 'p1',
  });
  assert.deepEqual(Object.keys(owners), Object.keys(owners).slice().sort());
  assert.deepEqual(collectEntryOwners(), {});
});

test('快照对比可带归属映射，缺失映射给空串', () => {
  const d = diffEntrySnapshot(
    ['plugin:p1', 'menuItem:m1', 'command:p1.run'],
    ['plugin:p1'],
    { 'menuItem:m1': 'p1', 'command:p1.run': 'p1' },
  );
  assert.deepEqual(d.removed, [
    { key: 'command:p1.run', kind: 'command', id: 'p1.run', owner: 'p1' },
    { key: 'menuItem:m1', kind: 'menuItem', id: 'm1', owner: 'p1' },
  ]);
  const noOwner = diffEntrySnapshot(['menuItem:m9'], [], null);
  assert.equal(noOwner.removed[0].owner, '');
  const addedWithOwner = diffEntrySnapshot([], ['menuItem:new'], { 'menuItem:new': 'p2' });
  assert.equal(addedWithOwner.added[0].owner, 'p2');
});

test('差异问题的归属落点：有 owner 时 menuItem / command 也填 pluginId', () => {
  const out = baselineDriftIssues({
    baselineVersion: '2.9.56', baselineAt: '2026/12/17 09:00',
    removed: [
      { key: 'menuItem:m1', kind: 'menuItem', id: 'm1', owner: 'p1' },
      { key: 'command:p1.run', kind: 'command', id: 'p1.run', owner: 'p1' },
      { key: 'menuItem:m2', kind: 'menuItem', id: 'm2', owner: '' },
    ],
  });
  assert.equal(out[0].pluginId, 'p1');
  assert.equal(out[0].itemId, 'm1');
  assert.equal(out[0].message, '相比上次通过（v2.9.56 · 2026/12/17 09:00）少了菜单项：m1');
  assert.equal(out[1].pluginId, 'p1');
  assert.equal(out[1].itemId, '');
  assert.equal(out[2].pluginId, '');
  assert.equal(out[2].itemId, 'm2');
  const report = formatPluginSelfCheck({
    ok: true, issues: [], summary: {},
    drift: { baselineVersion: '2.9.56', baselineAt: '2026/12/17 09:00', added: [], removed: [{ key: 'menuItem:m1', kind: 'menuItem', id: 'm1', owner: 'p1' }] },
  });
  assert.ok(report.includes('- [ENTRY_MISSING_SINCE_BASELINE][警告] 相比上次通过（v2.9.56 · 2026/12/17 09:00）少了菜单项：m1（plugin=p1, item=m1）'));
});

test('基线差异转成警告问题：kind 决定 pluginId / itemId 落点', () => {
  const drift = {
    baselineVersion: '2.9.55', baselineAt: '2026/12/16 14:00',
    removed: [
      { key: 'plugin:p1', kind: 'plugin', id: 'p1' },
      { key: 'menuPlugin:mp1', kind: 'menuPlugin', id: 'mp1' },
      { key: 'menuItem:m1', kind: 'menuItem', id: 'm1' },
      { key: 'command:p1.run', kind: 'command', id: 'p1.run' },
      { key: 'weird', kind: '', id: 'x' },
      null,
    ],
    added: [],
  };
  const out = baselineDriftIssues(drift);
  assert.equal(out.length, 4);
  assert.ok(out.every(i => i.code === 'ENTRY_MISSING_SINCE_BASELINE' && i.severity === 'warning'));
  assert.equal(out[0].message, '相比上次通过（v2.9.55 · 2026/12/16 14:00）少了插件：p1');
  assert.equal(out[0].pluginId, 'p1');
  assert.equal(out[0].itemId, '');
  assert.equal(out[1].pluginId, 'mp1');
  assert.equal(out[2].itemId, 'm1');
  assert.equal(out[2].pluginId, '');
  assert.match(out[3].message, /少了命令：p1\.run/);
  assert.equal(out[3].pluginId, '');
  const bare = baselineDriftIssues({ removed: [{ key: 'menuItem:m', kind: 'menuItem', id: 'm' }] });
  assert.equal(bare[0].message, '相比上次通过少了菜单项：m');
  const fallback = baselineDriftIssues({ removed: [{ kind: 'custom', id: 'c' }] });
  assert.equal(fallback[0].message, '相比上次通过少了custom：c');
  assert.deepEqual(baselineDriftIssues({}), []);
  assert.deepEqual(baselineDriftIssues(null), []);
});

test('诊断报告在有基线差异时追加基线段', () => {
  const report = formatPluginSelfCheck({
    ok: true, issues: [], summary: { plugins: 1, menuPlugins: 0, menuItems: 1, commands: 2 },
    drift: {
      baselineVersion: '2.9.55', baselineAt: '2026/12/16 14:00',
      removed: [{ key: 'menuItem:m1', kind: 'menuItem', id: 'm1' }],
      added: [{ key: 'plugin:p2', kind: 'plugin', id: 'p2' }],
    },
  });
  const lines = report.split('\n');
  assert.equal(lines[2], '结论：通过（0 个问题）');
  assert.equal(lines[3], '');
  assert.equal(lines[4], '基线：v2.9.55 · 2026/12/16 14:00，相比少了 1 项，新增 1 项');
  assert.equal(lines[5], '- [ENTRY_MISSING_SINCE_BASELINE][警告] 相比上次通过（v2.9.55 · 2026/12/16 14:00）少了菜单项：m1（item=m1）');
  const noDrift = formatPluginSelfCheck({ ok: true, issues: [], summary: {}, drift: { removed: [], added: [] } });
  assert.equal(noDrift.includes('基线'), false);
});

test('健康度摘要：通过 / 基线减少 / 有问题三态与最近通过时间', () => {
  const okRes = { ok: true, issues: [], drift: null, baselineVersion: '2.9.58', baselineAt: '2026/12/17 10:00' };
  const h0 = summarizePluginHealth(okRes);
  assert.equal(h0.state, 'ok');
  assert.equal(h0.ok, true);
  assert.equal(h0.badge, '通过');
  assert.deepEqual([h0.issues, h0.errors, h0.warnings, h0.removed, h0.added], [0, 0, 0, 0, 0]);
  assert.equal(h0.lastPassText, 'v2.9.58 · 2026/12/17 10:00');

  const driftRes = {
    ok: true,
    issues: [],
    baselineVersion: '',
    baselineAt: '',
    drift: { baselineVersion: '2.9.57', baselineAt: '2026/12/16 09:00', removed: [{ key: 'a', kind: 'plugin', id: 'a' }, { key: 'b', kind: 'menuItem', id: 'b' }], added: [{ key: 'c', kind: 'plugin', id: 'c' }] },
  };
  const h1 = summarizePluginHealth(driftRes);
  assert.equal(h1.state, 'drift');
  assert.equal(h1.badge, '通过 · 基线少 2 项');
  assert.deepEqual([h1.removed, h1.added], [2, 1]);
  assert.equal(h1.lastPassText, 'v2.9.57 · 2026/12/16 09:00');

  const badRes = {
    ok: false,
    issues: [{ code: 'PLUGIN_ERROR', severity: 'error' }, { code: 'ENTRY_MISSING_SINCE_BASELINE', severity: 'warning' }, { code: 'X' }],
    baselineVersion: '2.9.58', baselineAt: '2026/12/17 10:05',
    drift: { baselineVersion: '2.9.57', baselineAt: 'x', removed: [{ key: 'a', kind: 'plugin', id: 'a' }], added: [] },
  };
  const h2 = summarizePluginHealth(badRes);
  assert.equal(h2.state, 'issues');
  assert.equal(h2.badge, '发现 3 个问题');
  assert.deepEqual([h2.issues, h2.errors, h2.warnings, h2.removed], [3, 2, 1, 1]);
  assert.equal(h2.lastPassText, 'v2.9.58 · 2026/12/17 10:05');

  const bare = summarizePluginHealth();
  assert.equal(bare.state, 'ok');
  assert.equal(bare.lastPassText, '尚无通过记录');
  assert.equal(summarizePluginHealth(null).badge, '通过');
  assert.equal(summarizePluginHealth({ issues: [{ severity: 'error' }] }).state, 'issues');
  assert.equal(summarizePluginHealth({ ok: true, issues: [], baselineAt: '2026/12/17 10:00' }).lastPassText, '2026/12/17 10:00');
  assert.equal(summarizePluginHealth({ ok: true, issues: [], baselineVersion: '2.9.58' }).lastPassText, 'v2.9.58');
});

test('健康度摘要文案：四行固定结构 + 可选生成时间', () => {
  const text = formatPluginHealthSummary({
    ok: true, issues: [],
    baselineVersion: '2.9.58', baselineAt: '2026/12/17 10:00',
    drift: { baselineVersion: '2.9.57', baselineAt: '2026/12/16 09:00', removed: [{ key: 'a', kind: 'plugin', id: 'a' }], added: [] },
  }, { version: '2.9.58', at: '2026/12/17 10:01' });
  assert.deepEqual(text.split('\n'), [
    '插件入口健康度：通过 · 基线少 1 项（MarkEditor v2.9.58）',
    '当前问题：0（错误 0 / 警告 0）',
    '基线差异：少了 1 项，新增 0 项',
    '最近一次通过：v2.9.58 · 2026/12/17 10:00',
    '生成时间：2026/12/17 10:01',
  ]);
  const short = formatPluginHealthSummary({ ok: false, issues: [{ severity: 'error' }] });
  assert.deepEqual(short.split('\n'), [
    '插件入口健康度：发现 1 个问题',
    '当前问题：1（错误 1 / 警告 0）',
    '基线差异：少了 0 项，新增 0 项',
    '最近一次通过：尚无通过记录',
  ]);
  assert.equal(formatPluginHealthSummary(null, null).split('\n')[0], '插件入口健康度：通过');
});

test('健康度一行提示：状态徽标 + 最近通过，无记录时提示尚无通过记录', () => {
  assert.equal(formatPluginHealthTitle({ ok: true, issues: [], baselineVersion: '2.9.60', baselineAt: '2026/12/17 12:00' }),
    '插件入口：通过 · 最近通过 v2.9.60 · 2026/12/17 12:00');
  assert.equal(formatPluginHealthTitle({
    ok: true, issues: [],
    drift: { baselineVersion: '2.9.59', baselineAt: '2026/12/17 09:00', removed: [{ key: 'a', kind: 'plugin', id: 'a' }], added: [] },
  }), '插件入口：通过 · 基线少 1 项 · 最近通过 v2.9.59 · 2026/12/17 09:00');
  assert.equal(formatPluginHealthTitle({ ok: false, issues: [{ severity: 'error' }] }), '插件入口：发现 1 个问题 · 尚无通过记录');
  assert.equal(formatPluginHealthTitle(), '插件入口：通过 · 尚无通过记录');
});

test('健康度状态迁移：同态或无前值返回 null，变差/好转给出方向与迁移文案', () => {
  const good = { ok: true, issues: [] };
  const drift = { ok: true, issues: [], drift: { removed: [{ kind: 'plugin', id: 'a' }], added: [] } };
  const bad = { ok: false, issues: [{ severity: 'error' }] };
  assert.equal(healthTransition(null, good), null);
  assert.equal(healthTransition(good), null);
  assert.equal(healthTransition(good, { ok: true, issues: [] }), null);
  assert.deepEqual(healthTransition(good, bad), { from: 'ok', to: 'issues', direction: 'down', text: '插件入口健康度：通过 → 发现 1 个问题' });
  assert.deepEqual(healthTransition({ ok: true, issues: [] }, drift), { from: 'ok', to: 'drift', direction: 'down', text: '插件入口健康度：通过 → 通过 · 基线少 1 项' });
  assert.deepEqual(healthTransition(bad, good), { from: 'issues', to: 'ok', direction: 'up', text: '插件入口健康度：发现 1 个问题 → 通过' });
  assert.equal(healthTransition(drift, bad).direction, 'down');
  assert.equal(healthTransition(drift, bad).text, '插件入口健康度：通过 · 基线少 1 项 → 发现 1 个问题');
  assert.equal(healthTransition(bad, drift).direction, 'up');
  assert.equal(healthTransition(bad, drift).to, 'drift');
  // 直接传 summary 对象也可
  assert.equal(healthTransition({ state: 'ok', badge: '通过' }, { state: 'issues', badge: '发现 2 个问题' }).text, '插件入口健康度：通过 → 发现 2 个问题');
});
