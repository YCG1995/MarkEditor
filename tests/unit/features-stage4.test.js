// 阶段 4：p0 / p1* 拆分后的每个 feature 最小行为测试。
import './browser-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// browser-env 只覆盖顶层初始化；这里补齐少数被 feature 行为直接调用的最小 DOM 接口。
if (!globalThis.document.getElementById) globalThis.document.getElementById = () => null;
if (!globalThis.document.documentElement) globalThis.document.documentElement = { style: { setProperty() {} } };
if (!globalThis.getSelection) globalThis.getSelection = () => ({ rangeCount: 0, isCollapsed: true, getRangeAt() { return null; } });

const core = await import('../../src/modules/core.js');
const registry = await import('../../src/modules/commands/registry.js');
const { State, escapeHtml } = core;
void escapeHtml;

test('document-context：view 补齐默认字段且保持已有值', async () => {
  const { view, blockLabel } = await import('../../src/modules/features/document-context.js');
  const old = State.view;
  try {
    State.view = { readOnly: true };
    const v = view();
    assert.equal(v.readOnly, true);
    assert.equal(v.noImage, false);
    assert.equal(v.blur, false);
    assert.equal(v.rightOutline, false);
    assert.equal(v.rightTab, 'headings');
    assert.equal(blockLabel(null), '块');
  } finally { State.view = old; }
});

test('templates：非模板输入与空列表渲染安全', async () => {
  const tpl = await import('../../src/modules/features/templates.js');
  assert.equal(tpl.applyTemplate(null), false);
  assert.doesNotThrow(() => tpl.renderTemplateList());
  assert.equal(typeof tpl.bootstrapTemplates, 'function');
});

test('hotkeys：覆盖、生效与恢复命令快捷键', async () => {
  const hk = await import('../../src/modules/features/hotkeys.js');
  const c = registry.cmd('__stage4_hot_test__', '测试命令', 'Ctrl+Alt+Z', () => {});
  try {
    assert.equal(hk.setCommandHotkey(c.id, 'Ctrl+Alt+Y'), true);
    assert.ok(c._hot);
    assert.equal(localStorage.getItem('me-p0-hotkeys').includes('Ctrl+Alt+Y'), true);
    hk.resetCommandHotkey(c.id);
    assert.equal(localStorage.getItem('me-p0-hotkeys').includes('__stage4_hot_test__'), false);
  } finally {
    const i = registry.Cmds.findIndex(x => x.id === c.id);
    if (i >= 0) registry.Cmds.splice(i, 1);
    localStorage.removeItem('me-p0-hotkeys');
  }
});

test('reading-view：页面宽度夹取与只读排版拒绝', async () => {
  const rv = await import('../../src/modules/features/reading-view.js');
  assert.equal(rv.normalizePageWidth(100), 560);
  assert.equal(rv.normalizePageWidth(9999), 1500);
  assert.equal(rv.normalizePageWidth('860'), 860);
  assert.equal(rv.normalizePageWidth('bad'), 860);
  const old = State.view;
  try {
    State.view = { readOnly: true };
    assert.equal(rv.formatDocument(), false);
  } finally { State.view = old; }
});

test('outline：图片与表格折叠状态及按钮文案联动', async () => {
  const outline = await import('../../src/modules/features/outline.js');
  const mk = () => {
    const classes = new Set();
    const toggleBtn = { textContent: '' };
    return {
      toggleBtn,
      classList: {
        toggle: (c) => { if (classes.has(c)) { classes.delete(c); return false; } classes.add(c); return true; },
        contains: (c) => classes.has(c),
      },
      querySelector: (sel) => sel === '.md-img-toggle' || sel === '[data-act="collapse"]' ? toggleBtn : null,
    };
  };
  const img = mk();
  outline.toggleImageCollapse(img);
  assert.equal(img.classList.contains('p0-img-collapsed'), true);
  assert.equal(img.toggleBtn.textContent, '⌄');
  outline.toggleImageCollapse(img);
  assert.equal(img.classList.contains('p0-img-collapsed'), false);
  assert.equal(img.toggleBtn.textContent, '⌃');
  const table = mk();
  outline.toggleTableCollapse(table);
  assert.equal(table.classList.contains('table-collapsed'), true);
  assert.equal(table.toggleBtn.textContent, '展开');
  outline.toggleTableCollapse(table);
  assert.equal(table.toggleBtn.textContent, '折叠');
  assert.equal(outline.toggleTableCollapse(null), undefined);
});

test('action-dock：actionDock 命令切换视图开关并持久化', async () => {
  const dock = await import('../../src/modules/features/action-dock.js');
  const old = State.view;
  const before = registry.Cmds.length;
  try {
    State.view = { readOnly: false, noImage: false, blur: false, rightOutline: false, rightTab: 'headings', actionDock: false };
    dock.registerActionDockCommands();
    assert.equal(registry.Cmds.length, before + 1);
    const cmd = registry.Cmds.find(c => c.id === 'actionDock');
    assert.ok(cmd);
    cmd.run();
    assert.equal(State.view.actionDock, true);
    assert.equal(localStorage.getItem('me-p0-actions-visible'), '1');
    cmd.run();
    assert.equal(State.view.actionDock, false);
    assert.equal(localStorage.getItem('me-p0-actions-visible'), '0');
  } finally {
    while (registry.Cmds.length > before) registry.Cmds.pop();
    State.view = old;
    localStorage.removeItem('me-p0-actions-visible');
  }
});

test('list-collapse：只收集更深缩进的连续子列表', async () => {
  const lc = await import('../../src/modules/features/list-collapse.js');
  const item = (indent, type = 'list') => ({ dataset: { indent: String(indent), type } });
  const all = [item(0), item(1), item(2), item(1), item(0), item('', 'p')];
  assert.deepEqual(lc.listChildren(all[0], all, 0), [all[1], all[2], all[3]]);
  assert.equal(lc.listChildren(all[1], all, 1).length, 1);
  assert.equal(lc.listChildren(all[3], all, 3).length, 0);
  assert.equal(lc.toggleListCollapse(null), false);
});

test('bookmarks：书签按索引/文本/类型解析并识别同一书签', async () => {
  const bm = await import('../../src/modules/features/bookmarks.js');
  const textBlock = (text, type = 'p') => ({
    nodeType: 1, tagName: 'DIV', dataset: { type }, classList: { contains: () => false },
    childNodes: [{ nodeType: 3, nodeValue: text }],
  });
  const blocks = [textBlock('alpha'), textBlock('beta')];
  assert.equal(bm.resolveBookmark({ index: 1, text: 'beta', type: 'p' }, blocks), 1);
  assert.equal(bm.resolveBookmark({ index: 0, text: 'beta', type: 'p' }, blocks), 1);
  assert.equal(bm.resolveBookmark({ index: 0, text: 'missing', type: 'p' }, blocks), -1);
  assert.equal(bm.sameBookmark({ ts: 1, index: 2, text: 'x' }, { ts: 1, index: 2, text: 'x' }), true);
  assert.equal(bm.sameBookmark({ ts: 1, index: 2, text: 'x' }, { ts: 2, index: 2, text: 'x' }), false);
});

test('navigation：空历史前进/后退返回 false 且可重置', async () => {
  const nav = await import('../../src/modules/features/navigation.js');
  nav.resetCursorHistory();
  assert.equal(nav.navForward(), false);
  assert.equal(nav.navBack(), false);
  assert.equal(typeof nav.noteCursor, 'function');
});

test('text-transform：未知转换模式直接返回 false', async () => {
  const tt = await import('../../src/modules/features/text-transform.js');
  assert.equal(tt.transformTextSelection('__unknown__'), false);
});

test('lint：无问题/越界索引时修复返回 false', async () => {
  const lint = await import('../../src/modules/features/lint.js');
  assert.equal(lint.fixLintIssue(999), false);
  assert.equal(lint.fixLintAll(), false);
});

test('table-enhance：无表格目标时打开失败且关闭安全', async () => {
  const te = await import('../../src/modules/features/table-enhance.js');
  const oldBlock = State.activeBlock;
  try {
    State.activeBlock = null;
    assert.equal(te.openTableEnhance(null), false);
    assert.doesNotThrow(() => te.closeTableEnhance());
    assert.equal(te.tableEnhance(), false);
  } finally { State.activeBlock = oldBlock; }
});

test('image-resize：Alt+滚轮步进与 0.25~4 夹取', async () => {
  const ir = await import('../../src/modules/features/image-resize.js');
  assert.equal(ir.nextImageZoom(1, -100), 1.1);
  assert.equal(ir.nextImageZoom(1, 100), 0.9);
  assert.equal(ir.nextImageZoom(4, -100), 4);
  assert.equal(ir.nextImageZoom(0.25, 100), 0.25);
});

test('code-fence：整理无需变化的代码返回 false', async () => {
  const cf = await import('../../src/modules/features/code-fence.js');
  assert.equal(cf.formatCodeBlock({ querySelector: () => null }), false);
  const code = { textContent: 'const x = 1;' };
  const block = { dataset: { lang: 'js' }, querySelector: (s) => s === 'code' ? code : null };
  assert.equal(cf.formatCodeBlock(block), false);
  assert.doesNotThrow(() => cf.decorateCodeFences(null));
});

test('diagram：缩放值夹取与图表缩放读取', async () => {
  const dg = await import('../../src/modules/features/diagram.js');
  assert.equal(dg.diagramZoom({ dataset: {} }), 1);
  assert.equal(dg.nextDiagramZoom(1, 0.25), 1.25);
  assert.equal(dg.nextDiagramZoom(3, 1), 3);
  assert.equal(dg.nextDiagramZoom(0.5, -1), 0.5);
});

test('file-search：绑定入口可调用', async () => {
  const fs = await import('../../src/modules/features/file-search.js');
  assert.equal(typeof fs.bindFileSearchMulti, 'function');
  assert.doesNotThrow(() => fs.bootstrapFileSearch());
});

test('resource-scan：提取 Markdown/HTML 图片引用并格式化大小', async () => {
  const rs = await import('../../src/modules/features/resource-scan.js');
  const md = '![a](assets/a.png) <img src="assets/b.jpg"> ![](https://x/y.svg)';
  assert.deepEqual(rs.extractImageRefs(md), ['assets/a.png', 'https://x/y.svg', 'assets/b.jpg']);
  assert.equal(rs.formatSize(512), '512 B');
  assert.equal(rs.formatSize(1536), '1.5 KB');
  assert.equal(rs.formatSize(1024 * 1024 * 2), '2.0 MB');
});

test('resource-manager：未打开工作区时拒绝打开', async () => {
  const rm = await import('../../src/modules/features/resource-manager.js');
  const oldRoot = State.workspaceRoot, oldHandle = State.dirHandle;
  try {
    State.workspaceRoot = null; State.dirHandle = null;
    assert.equal(rm.openResourceManager(), false);
  } finally { State.workspaceRoot = oldRoot; State.dirHandle = oldHandle; }
});

test('static-markers：切换视图与设置中的静态标记', async () => {
  const sm = await import('../../src/modules/features/static-markers.js');
  const oldView = State.view;
  const oldSettings = State.settings;
  try {
    State.view = { staticMarkers: false };
    State.settings = { markdown: { staticMarkers: false } };
    assert.equal(sm.setStaticMarkers(true), true);
    assert.equal(State.view.staticMarkers, true);
    assert.equal(State.settings.markdown.staticMarkers, true);
    assert.equal(sm.toggleStaticMarkers(), false);
    assert.equal(State.view.staticMarkers, false);
  } finally { State.view = oldView; State.settings = oldSettings; }
});

test('sidebar-files：切换文件树显示所有文件偏好', async () => {
  const sf = await import('../../src/modules/features/sidebar-files.js');
  const oldSettings = State.settings;
  try {
    State.workspaceRoot = null;
    State.settings = { sidebar: { allFiles: false } };
    assert.equal(sf.setSidebarAllFiles(true), true);
    assert.equal(State.settings.sidebar.allFiles, true);
    assert.equal(sf.toggleSidebarAllFiles(), false);
    assert.equal(State.settings.sidebar.allFiles, false);
  } finally { State.settings = oldSettings; }
});

test('easy-modify-ui：未知样式操作与空语言输入拒绝执行', async () => {
  const em = await import('../../src/modules/features/easy-modify-ui.js');
  assert.equal(em.stylizeSelection('__unknown__'), false);
  assert.equal(em.easyFillFenceLanguage('   '), false);
  assert.equal(em.easyReplaceFenceLanguage('js', ''), false);
});

test('format-enhance：未知格式样式与相同换行符返回 false', async () => {
  const fe = await import('../../src/modules/features/format-enhance.js');
  assert.equal(fe.applyFormatStyle('__unknown__'), false);
  const oldSettings = State.settings, oldEol = State.eol;
  try {
    State.settings = { markdown: { eol: 'lf' } };
    State.eol = 'lf';
    assert.equal(fe.easyConvertEol('lf'), false);
  } finally { State.settings = oldSettings; State.eol = oldEol; }
});
