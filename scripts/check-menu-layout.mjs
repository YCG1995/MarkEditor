#!/usr/bin/env node
/* 菜单布局静态门禁：不启动浏览器，直接解析 src/modules/commands/menus.js 的字面量，
   校验 1) 七个菜单的可点项数与基线一致 2) 单个菜单不超过 12 项 3) 跨菜单命令零重复
        4) 子菜单不嵌套（renderMenuItems 只支持一层）5) 子菜单内没有分隔线（会渲染成无 handler 的按钮）
        6) 窄屏菜单高度仍保留 88vh 兜底 + dvh 收口，桌面仍是 70vh
        7) 每个菜单的叶级命令名单（按显示顺序）与基线 leaves 一致：新增/移除/移动/顺序调整都会报
        8) docs/menu-information-architecture.md 第 4 节「当前清单」表的可点项与叶级条目数与本文件解析结果一致
        9) 右键菜单 CTX：扁平无子菜单、分隔线不连续、命令不重复、每个命令都在某菜单叶级名单里有归属、数量 ≤ 上限
       10) 选区浮动工具栏 SEL_TOOLBAR：项格式 [命令id, 显示文本] 或 ["|"]、命令不重复且有归属、按钮数 ≤ 上限
       11) 命令注册表覆盖：MENUS / CTX / SEL_TOOLBAR 引用的每个命令都能静态找到 cmd(...) 或 registerCommand(...) 注册点
           （注册表里没有它，命令面板也搜不到，菜单点了也没反应）。
   改菜单后必须同步 docs/menu-density-baseline.json（menus/leaves/surfaces）与 docs/menu-information-architecture.md 第 4 节清单表，否则这里会失败。
   失败时每条 FAIL 下面给出可执行修复建议，末尾给出统一入口。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MENUS_SRC = path.join(root, 'src/modules/commands/menus.js');
const SETTINGS_SRC = path.join(root, 'src/modules/commands/settings.js');
const BASELINE = path.join(root, 'docs/menu-density-baseline.json');
const DOC_PATH = path.join(root, 'docs/menu-information-architecture.md');
const DOC_REL = 'docs/menu-information-architecture.md';
const UPDATE = process.argv.includes('--update');
const UPDATE_CMD = 'npm run check:menus -- --update';

function extractArrayLiteral(text, marker) {
  const at = text.indexOf(marker);
  if (at < 0) throw new Error(`未找到 ${marker}`);
  const start = text.indexOf('[', at + marker.length);
  if (start < 0) throw new Error(`${marker} 后面没有数组`);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i], nx = text[i + 1];
    if (line) { if (ch === '\n') line = false; continue; }
    if (block) { if (ch === '*' && nx === '/') { block = false; i++; } continue; }
    if (quote) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && nx === '/') { line = true; i++; continue; }
    if (ch === '/' && nx === '*') { block = true; i++; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('MENUS 数组未闭合');
}

/* failures 每条都带 hint：出错的人不需要翻文档，照着下一行改即可。 */
const failures = [];
const fail = (msg, hint) => failures.push({ msg, hint });

/* THEMES 从 settings.js 的实际字面量解析（不是桩）：它决定「视图 › 主题」子菜单的叶级条目数。
   v2.9.49 的门禁这里用的是 3 项桩，而真实 THEMES 是 5 项，导致文档把视图叶级写成 34+3。 */
let THEMES = [];
try {
  const settingsText = fs.readFileSync(SETTINGS_SRC, 'utf8');
  THEMES = new Function(`return (${extractArrayLiteral(settingsText, 'export const THEMES=')});`)();
  if (!Array.isArray(THEMES) || THEMES.length === 0) throw new Error('THEMES 不是非空数组');
} catch (e) {
  fail(`无法从 src/modules/commands/settings.js 静态解析 THEMES：${e.message}`,
    '保持 export const THEMES=[["id","名称"],…] 这种纯字面量写法，门禁要靠它枚举「主题」子菜单的叶级条目');
}

const src = fs.readFileSync(MENUS_SRC, 'utf8');
const literal = extractArrayLiteral(src, 'export const MENUS=');
const MENUS = new Function('THEMES', `return (${literal});`)(THEMES);

/* 其他入口：右键菜单 CTX 与选区浮动工具栏 SEL_TOOLBAR，同样在 menus.js 里，用同一套静态读取。 */
let CTX = [];
let SEL_TOOLBAR = [];
try {
  CTX = new Function(`return (${extractArrayLiteral(src, 'export const CTX=')});`)();
  if (!Array.isArray(CTX)) throw new Error('CTX 不是数组');
} catch (e) {
  fail(`无法从 src/modules/commands/menus.js 解析 CTX：${e.message}`,
    '保持 export const CTX=[…] 这种纯字面量写法（命令 id 字符串与 "-" 分隔线）');
}
try {
  SEL_TOOLBAR = new Function(`return (${extractArrayLiteral(src, 'export const SEL_TOOLBAR=')});`)();
  if (!Array.isArray(SEL_TOOLBAR)) throw new Error('SEL_TOOLBAR 不是数组');
} catch (e) {
  fail(`无法从 src/modules/commands/menus.js 解析 SEL_TOOLBAR：${e.message}`,
    '保持 export const SEL_TOOLBAR=[[命令id,显示文本],…,["|"]] 这种纯字面量写法');
}

const perMenu = {};
const leaves = {};
const cmdToMenus = new Map();
let duplicateCount = 0;

function noteCmd(cmd, menuLabel) {
  if (!cmd) return;
  if (!cmdToMenus.has(cmd)) cmdToMenus.set(cmd, new Set());
  cmdToMenus.get(cmd).add(menuLabel);
}

for (const menu of MENUS) {
  const label = menu.label;
  if (typeof label !== 'string' || !Array.isArray(menu.items)) {
    fail(`菜单结构异常：${JSON.stringify(menu).slice(0, 60)}`,
      '检查该条目的字段：顶层只能是 {label, items}，items 里放命令名或 {sub, items}');
    continue;
  }
  const clickable = menu.items.filter((it) => it !== '-');
  perMenu[label] = clickable.length;

  /* 叶级名单：按显示顺序记录点开子菜单后能触达的最终条目；最近记录是动态列表不计入。 */
  const menuLeaves = [];
  const seenLeaf = new Set();
  const addLeaf = (id, kind = 'cmd') => {
    if (!id) return;
    if (seenLeaf.has(id)) {
      fail(`「${label}」内叶级命令 ${id} 出现了多次`,
        `同一菜单里只保留一处 ${id}；重复项没有意义，删掉多余那处`);
      return;
    }
    seenLeaf.add(id);
    menuLeaves.push(id);
    if (kind === 'cmd') noteCmd(id, label);
  };

  for (const item of menu.items) {
    if (item === '-') continue;
    if (typeof item === 'string') { addLeaf(item); continue; }
    if (typeof item !== 'object' || item === null) {
      fail(`${label}：无法识别的菜单项 ${String(item)}`,
        '菜单项只能是命令名字符串、"-" 分隔线、{sub, items} 或 {cmd, label}');
      continue;
    }
    if (item.recent) continue;
    if (item.cmd) { addLeaf(item.cmd); continue; }
    if (item.theme) { addLeaf(`theme:${item.theme}`, 'theme'); continue; }
    if (!item.sub) {
      fail(`${label}：菜单项既没有 cmd 也没有 sub ${JSON.stringify(item).slice(0, 60)}`,
        '补 {cmd:"命令id", label:"显示名"} 或 {sub:"子菜单名", items:[...]}');
      continue;
    }
    if (!Array.isArray(item.items) || item.items.length === 0) {
      fail(`${label} / ${item.sub}：子菜单为空`,
        '子菜单至少放 1 个命令；如果这组还没想好，先删掉这个 {sub} 条目');
      continue;
    }
    for (const child of item.items) {
      if (child === '-') {
        fail(`${label} / ${item.sub}：子菜单内出现分隔线（会渲染成无 handler 的按钮）`,
          '删掉子菜单里的 "-"：用命令排列顺序表达分组，别用分隔线');
        continue;
      }
      if (typeof child === 'string') { addLeaf(child); continue; }
      if (typeof child !== 'object' || child === null) {
        fail(`${label} / ${item.sub}：无法识别的子项 ${String(child)}`,
          '子项只能是命令名字符串、{cmd, label} 或主题项');
        continue;
      }
      if (child.sub) {
        fail(`${label} / ${item.sub} / ${child.sub}：出现了二级子菜单（renderMenuItems 不支持）`,
          '把二级子菜单拍平：把该组命令直接放进父级子菜单，或上移到顶层菜单');
        continue;
      }
      if (child.cmd) addLeaf(child.cmd);
      else if (child.theme) addLeaf(`theme:${child.theme}`, 'theme');
      else {
        fail(`${label} / ${item.sub}：子项缺少 cmd 或 theme ${JSON.stringify(child).slice(0, 60)}`,
          '子项写成 {cmd:"命令id",label:"显示名"}，主题项写成 {theme:"主题id",label:"名称"}');
      }
    }
  }
  leaves[label] = menuLeaves;
}

for (const [cmd, labels] of cmdToMenus) {
  if (labels.size > 1) duplicateCount++;
}
if (duplicateCount > 0) {
  const dupes = [...cmdToMenus].filter(([, l]) => l.size > 1);
  const detail = dupes.map(([cmd, l]) => `${cmd}→${[...l].join('/')}`).join('、');
  fail(`跨菜单重复命令 ${duplicateCount} 个：${detail}`,
    `按「单一归属」从多余菜单删掉这些命令；只保留最贴近使用场景的那一个菜单（当前重复：${detail}）`);
}

/* ---------- 其他入口：右键菜单 CTX / 选区浮动工具栏 SEL_TOOLBAR ---------- */
const leafCommandSet = new Set(cmdToMenus.keys());
const CTX_NAME = '右键菜单';
const TB_NAME = '选区浮动工具栏';

function checkSeparators(name, seq, sep) {
  if (!seq.length) return;
  if (seq[0] === sep) fail(`${name}不能以分隔线开头`, '删掉开头的分隔线');
  if (seq[seq.length - 1] === sep) fail(`${name}不能以分隔线结尾`, '删掉结尾的分隔线');
  for (let i = 1; i < seq.length; i++) if (seq[i] === sep && seq[i - 1] === sep) {
    fail(`${name}第 ${i} 与第 ${i + 1} 项是连续两条分隔线`, '连续分隔线没有意义，删掉其中一条');
  }
}

/* CTX：右键菜单只支持「命令 id 字符串 + '-' 分隔线」的扁平列表；对象项/子菜单渲染器不会显示。 */
const ctxItems = [];
if (Array.isArray(CTX)) {
  const seen = new Set();
  CTX.forEach((entry, i) => {
    if (entry === '-') { ctxItems.push('-'); return; }
    if (typeof entry !== 'string' || !entry) {
      fail(`右键菜单 CTX 第 ${i + 1} 项不是命令 id 字符串：${JSON.stringify(entry).slice(0, 40)}`,
        'CTX 只能放命令 id 字符串与 "-" 分隔线；右键菜单不支持子菜单/对象项（三级项不会显示）');
      return;
    }
    if (seen.has(entry)) {
      fail(`右键菜单内命令 ${entry} 出现了多次`, `CTX 里同一命令只保留一处；删掉重复的 ${entry}`);
      return;
    }
    seen.add(entry);
    ctxItems.push(entry);
  });
  checkSeparators(CTX_NAME, ctxItems, '-');
  for (const cmd of ctxItems) if (cmd !== '-' && !leafCommandSet.has(cmd)) {
    fail(`右键菜单里的命令 ${cmd} 不在任何顶部菜单的叶级名单里（无单一归属）`,
      `先在 MENUS 里给 ${cmd} 一个归属（右键菜单只做快捷入口），或从 CTX 里删掉它`);
  }
}

/* SEL_TOOLBAR：每项 [命令id, 按钮显示文本]，分隔符写 ['|']。 */
const tbItems = [];
if (Array.isArray(SEL_TOOLBAR)) {
  const seen = new Set();
  SEL_TOOLBAR.forEach((entry, i) => {
    if (Array.isArray(entry) && entry[0] === '|') { tbItems.push('|'); return; }
    if (!Array.isArray(entry) || entry.length !== 2 ||
        typeof entry[0] !== 'string' || !entry[0] ||
        typeof entry[1] !== 'string' || !entry[1]) {
      fail(`选区浮动工具栏 SEL_TOOLBAR 第 ${i + 1} 项格式不对：${JSON.stringify(entry).slice(0, 40)}`,
        '每项写成 [命令id, 按钮显示文本]，分隔符写成 ["|"]');
      return;
    }
    const cmdId = entry[0];
    if (seen.has(cmdId)) {
      fail(`选区浮动工具栏内命令 ${cmdId} 出现了多次`, `SEL_TOOLBAR 里同一命令只保留一处；删掉重复的 ${cmdId}`);
      return;
    }
    seen.add(cmdId);
    tbItems.push(cmdId);
  });
  checkSeparators(TB_NAME, tbItems, '|');
  for (const cmd of tbItems) if (cmd !== '|' && !leafCommandSet.has(cmd)) {
    fail(`选区浮动工具栏里的命令 ${cmd} 不在任何顶部菜单的叶级名单里（无单一归属）`,
      `先在 MENUS 里给 ${cmd} 一个归属（浮动工具栏只做快捷入口），或从 SEL_TOOLBAR 里删掉它`);
  }
}

/* 命令注册表覆盖：MENUS / CTX / SEL_TOOLBAR 引用的每个命令都必须能静态找到 cmd(...) 或 registerCommand(...)。
   注册表是命令面板（Cmds.filter(palette!==false)）的数据源：找不到注册点 = 命令面板搜不到、菜单点了也没反应。 */
const registryIds = new Set();
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!entry.name.endsWith('.js')) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const m of text.matchAll(/\b(?:cmd|registerCommand)\('([A-Za-z0-9_]+)'/g)) registryIds.add(m[1]);
  }
}(path.join(root, 'src')));
const referenced = new Map();
for (const [cmd, labels] of cmdToMenus) referenced.set(cmd, `顶部菜单 ${[...labels].join('/')}`);
for (const cmd of [...ctxItems, ...tbItems]) {
  if (cmd === '-' || cmd === '|') continue;
  if (!referenced.has(cmd)) referenced.set(cmd, '右键菜单 / 浮动工具栏');
}
for (const [cmd, where] of referenced) {
  if (!registryIds.has(cmd)) {
    fail(`「${where}」引用的命令 ${cmd} 在 cmd('…') / registerCommand('…') 注册点里找不到`,
      `补一条字面量注册（cmd('${cmd}', 标题, 快捷键, 处理函数) 或 registerCommand('${cmd}', …)），或从引用处移除；注册表里没有它，命令面板也搜不到`);
  }
}

/* 菜单高度口径：窄屏必须同时保留 88vh 兜底与 dvh 收口，桌面保持 70vh。 */
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const compact = css.replace(/\s+/g, '');
if (!/\.menu-dropdown\{[^}]*max-height:min\(88vh,calc\(100dvh-96px\)\)/.test(compact)) {
  fail('窄屏 .menu-dropdown 缺少 max-height:min(88vh,calc(100dvh - 96px)) 收口',
    '在窄屏（@media max-width:820px）的 .menu-dropdown 里补上 max-height:min(88vh,calc(100dvh - 96px))');
}
if (!/\.menu-dropdown\{[^}]*max-height:88vh;max-height:min\(88vh,calc\(100dvh-96px\)\)/.test(compact)) {
  fail('窄屏 .menu-dropdown 的 88vh 兜底声明缺失或顺序错误（必须先 vh 后 dvh）',
    '两行必须紧挨着写：max-height:88vh;max-height:min(88vh,calc(100dvh - 96px))；后一行是 dvh 收口，前一行给老内核兜底');
}
if ((compact.match(/\.menu-dropdown\{[^}]*max-height:70vh/g) || []).length !== 1) {
  fail('桌面 .menu-dropdown 的 70vh 上限数量不为 1（被改动或重复）',
    '桌面规则保持一处 max-height:70vh；不要复制出第二份，也不要把桌面值改成 dvh');
}

/* 叶级名单对比：先配对跨菜单移动（A→B），剩余的报新增/移除，最后报纯顺序调整。 */
function diffLeaves(oldLeaves, newLeaves) {
  const items = [];
  const removedBy = new Map();
  const addedBy = new Map();
  const labels = Object.keys(newLeaves).filter((l) => oldLeaves && l in oldLeaves);
  for (const label of labels) {
    const oldList = oldLeaves[label] || [];
    const newList = newLeaves[label] || [];
    const oldSet = new Set(oldList), newSet = new Set(newList);
    for (const x of oldList) if (!newSet.has(x)) {
      if (!removedBy.has(x)) removedBy.set(x, []);
      removedBy.get(x).push(label);
    }
    for (const x of newList) if (!oldSet.has(x)) {
      if (!addedBy.has(x)) addedBy.set(x, []);
      addedBy.get(x).push(label);
    }
  }
  for (const [cmd, froms] of removedBy) {
    const tos = addedBy.get(cmd);
    if (!tos || !tos.length) continue;
    while (froms.length && tos.length) {
      const from = froms.shift(), to = tos.shift();
      if (from !== to) items.push({
        msg: `移动：${cmd} ${from}→${to}`,
        hint: `确认 ${cmd} 的最终归属符合 ${DOC_REL} 第 2 节「单一归属」；确认后运行 ${UPDATE_CMD}`,
      });
    }
  }
  for (const [cmd, froms] of removedBy) for (const label of froms) items.push({
    msg: `移除：${cmd}（从「${label}」）`,
    hint: `确认是有意删除；若只是改名，检查替代命令是否已就位；确认后运行 ${UPDATE_CMD}`,
  });
  for (const [cmd, tos] of addedBy) for (const label of tos) items.push({
    msg: `新增：${cmd}（放入「${label}」）`,
    hint: `按 ${DOC_REL} 第 2 节确认归属；确认后运行 ${UPDATE_CMD}`,
  });
  for (const label of labels) {
    const oldList = oldLeaves[label] || [], newList = newLeaves[label] || [];
    if (oldList.length === newList.length && oldList.every((x) => newList.includes(x)) &&
        oldList.join('\u0001') !== newList.join('\u0001')) {
      items.push({
        msg: `顺序调整：${label} 的叶级顺序与基线不同`,
        hint: `若只是调整展示顺序，运行 ${UPDATE_CMD} 刷新基线；若不该动，恢复原顺序`,
      });
    }
  }
  return items;
}

/* 线性入口（右键菜单 / 选区浮动工具栏）对比：按集合报新增/移除，集合相同但排列变了报排列调整。 */
function diffLinear(name, oldList, newList) {
  const items = [];
  const oldSet = new Set(oldList), newSet = new Set(newList);
  for (const x of oldList) if (!newSet.has(x)) items.push({
    msg: `移除：${x}（从${name}）`,
    hint: `确认是有意从${name}移除；确认后运行 ${UPDATE_CMD}`,
  });
  for (const x of newList) if (!oldSet.has(x)) items.push({
    msg: `新增：${x}（放入${name}）`,
    hint: `确认${name}作为快捷入口仍符合 ${DOC_REL} 第 7 节；确认后运行 ${UPDATE_CMD}`,
  });
  if (items.length === 0 && oldList.join('\u0001') !== newList.join('\u0001')) items.push({
    msg: `排列调整：${name}的顺序或分隔线与基线不同`,
    hint: `若只是调整展示顺序/分组，运行 ${UPDATE_CMD}；若不该动，恢复原顺序`,
  });
  return items;
}

let baseline = null;
if (fs.existsSync(BASELINE)) baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
else if (!UPDATE) {
  fail('缺少基线文件 docs/menu-density-baseline.json',
    `运行 ${UPDATE_CMD} 生成基线，评审后一并提交`);
}

const cap = baseline?.maxItemsPerMenu ?? 12;
const baseMenus = baseline?.menus ?? {};
const surf = baseline?.surfaces ?? {};
const ctxCap = surf.contextMenu?.maxCommands ?? 16;
const tbCap = surf.selectionToolbar?.maxButtons ?? 10;
const ctxCount = ctxItems.filter((x) => x !== '-').length;
const ctxSeps = ctxItems.filter((x) => x === '-').length;
const tbCount = tbItems.filter((x) => x !== '|').length;
const tbSeps = tbItems.filter((x) => x === '|').length;
if (ctxCount > ctxCap) {
  fail(`右键菜单命令 ${ctxCount} 个超过上限 ${ctxCap}`,
    `从 CTX 移除低频命令（它们在顶部菜单和命令面板仍可达），压到 ${ctxCap} 个以内`);
}
if (tbCount > tbCap) {
  fail(`选区浮动工具栏按钮 ${tbCount} 个超过上限 ${tbCap}`,
    `从 SEL_TOOLBAR 移除低频按钮（它们在顶部菜单和命令面板仍可达），压到 ${tbCap} 个以内`);
}

if (UPDATE) {
  /* 结构/CSS/重复/超上限这类硬问题不允许用 --update 盖过去：基线只负责记录，不负责兜底错误结构。 */
  if (failures.length) {
    for (const f of failures) {
      console.error(`FAIL ${f.msg}`);
      if (f.hint) console.error(`      ↳ ${f.hint}`);
    }
    console.error(`\n--update 已中止：先修掉上面 ${failures.length} 个结构问题，再刷新基线。`);
    process.exit(1);
  }
  const oldLeaves = baseline?.leaves;
  const leafChanges = oldLeaves ? diffLeaves(oldLeaves, leaves) : [];
  const oldSurfaces = baseline?.surfaces;
  const surfaceChanges = [];
  if (oldSurfaces) {
    if (Array.isArray(oldSurfaces.contextMenu?.items)) {
      surfaceChanges.push(...diffLinear(CTX_NAME, oldSurfaces.contextMenu.items, ctxItems));
    }
    if (Array.isArray(oldSurfaces.selectionToolbar?.items)) {
      surfaceChanges.push(...diffLinear(TB_NAME, oldSurfaces.selectionToolbar.items, tbItems));
    }
  }
  const appVersion = (fs.readFileSync(path.join(root, 'src/modules/core/constants.js'), 'utf8')
    .match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || '';
  const next = {
    $comment: '菜单密度基线：menus 是每个菜单的顶层可点项数；leaves 是各菜单按显示顺序的叶级条目（命令 id；theme:xxx 为主题项）；surfaces 是右键菜单与选区浮动工具栏的条目顺序（"-" / "|" 为分隔线）及上限。改 MENUS/CTX/SEL_TOOLBAR 必须同步这里并跑 npm run check:menus',
    version: appVersion,
    maxItemsPerMenu: cap,
    menus: perMenu,
    leaves,
    surfaces: {
      contextMenu: { maxCommands: ctxCap, items: ctxItems },
      selectionToolbar: { maxButtons: tbCap, items: tbItems },
    },
  };
  fs.writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`基线已更新：${Object.entries(perMenu).map(([k, v]) => `${k}:${v}`).join(' ')}`);
  if (!oldLeaves) console.log('已写入 leaves 叶级名单（旧基线没有该字段，无法给出对比）');
  else if (leafChanges.length) {
    console.log('叶级名单变化：');
    for (const it of leafChanges) console.log(`  • ${it.msg}`);
  } else console.log('叶级名单无变化');
  if (!oldSurfaces) console.log('已写入 surfaces 入口名单（右键菜单 / 选区浮动工具栏）');
  else if (surfaceChanges.length) {
    console.log('入口名单变化：');
    for (const it of surfaceChanges) console.log(`  • ${it.msg}`);
  } else console.log('入口名单无变化');
  console.log(`下一步：git diff docs/menu-density-baseline.json 逐项确认，再提交`);
  process.exit(0);
}

for (const [label, count] of Object.entries(perMenu)) {
  if (count > cap) {
    fail(`「${label}」可点项 ${count} 超过上限 ${cap}`,
      `把「${label}」里同一对象的命令收进一个 {sub}（当前 ${count} 项，需压到 ${cap} 项以内）`);
  }
  if (!(label in baseMenus)) {
    fail(`「${label}」不在基线里（新增菜单需先 --update 并评审）`,
      `新菜单要先评审信息架构，确认后运行 ${UPDATE_CMD} 并把基线 diff 一起提交`);
  } else if (baseMenus[label] !== count) {
    fail(`「${label}」可点项 ${count} 与基线 ${baseMenus[label]} 不一致`,
      `确认这 ${Math.abs(count - baseMenus[label])} 项增删是必要的；确认后运行 ${UPDATE_CMD}，提交时附基线 diff 说明理由`);
  }
}
for (const label of Object.keys(baseMenus)) {
  if (!(label in perMenu)) {
    fail(`基线里的「${label}」菜单在 MENUS 中不存在`,
      `菜单被删或改名了？确认后运行 ${UPDATE_CMD} 刷新；若只是笔误，把 label 改回去`);
  }
}

/* 叶级名单校验：即使顶层可点项数量没变，换命令/移动/重排也能报出来。 */
if (baseline && !baseline.leaves) {
  fail('基线缺少 leaves 字段（旧格式只记数量，无法发现命令被替换/移动）',
    `运行 ${UPDATE_CMD} 生成含叶级命令名单的基线`);
} else if (baseline?.leaves) {
  for (const it of diffLeaves(baseline.leaves, leaves)) fail(it.msg, it.hint);
}

/* 其他入口名单校验：右键菜单与选区浮动工具栏的新增/移除/排列调整。 */
if (baseline && !baseline.surfaces) {
  fail('基线缺少 surfaces 字段（右键菜单与选区浮动工具栏没有名单基线）',
    `运行 ${UPDATE_CMD} 生成 surfaces 基线`);
} else if (baseline?.surfaces) {
  const oldCtx = baseline.surfaces.contextMenu?.items;
  const oldTb = baseline.surfaces.selectionToolbar?.items;
  if (!Array.isArray(oldCtx)) fail('基线 surfaces.contextMenu.items 缺失', `运行 ${UPDATE_CMD} 重建 surfaces 基线`);
  else for (const it of diffLinear(CTX_NAME, oldCtx, ctxItems)) fail(it.msg, it.hint);
  if (!Array.isArray(oldTb)) fail('基线 surfaces.selectionToolbar.items 缺失', `运行 ${UPDATE_CMD} 重建 surfaces 基线`);
  else for (const it of diffLinear(TB_NAME, oldTb, tbItems)) fail(it.msg, it.hint);
}

/* 信息架构文档同步：第 4 节「当前清单」表的可点项列与叶级条目列必须等于实际值。 */
if (!fs.existsSync(DOC_PATH)) {
  fail(`缺少 ${DOC_REL}`,
    '恢复该文档（含「当前清单」表：| 菜单 | 可点项 | … | 叶级条目 | …），或按第 5 节流程重写');
} else {
  const doc = fs.readFileSync(DOC_PATH, 'utf8');
  const docRows = new Map();
  let inInventory = false;
  for (const line of doc.split(/\r?\n/)) {
    if (/^##\s/.test(line)) { inInventory = /^##\s*4[.\s、]/.test(line); continue; }
    if (!inInventory || !line.startsWith('|')) continue;
    const cells = line.split('|').map((s) => s.trim());
    const label = cells[1];
    if (!label) continue;
    if (cells.slice(1, -1).every((c) => /^:?-+:?$/.test(c))) continue; /* 分隔行 */
    if (label === '菜单') continue; /* 表头 */
    if (!(label in perMenu)) {
      fail(`${DOC_REL} 第 4 节清单表里的「${label}」在 MENUS 中不存在`,
        '菜单已删或改名：同步删掉/改名该行，并刷新基线');
      continue;
    }
    const clickableRaw = cells[2] || '';
    const leafRaw = cells[6] || '';
    if (!/^\d+$/.test(clickableRaw)) {
      fail(`${DOC_REL} 清单表「${label}」的可点项列不是数字（${clickableRaw || '空'}）`,
        `第 4 节该行第 2 列写成纯数字 ${perMenu[label]}`);
      continue;
    }
    if (docRows.has(label)) {
      const prev = docRows.get(label);
      if (prev.clickable !== Number(clickableRaw)) {
        fail(`${DOC_REL} 清单表里「${label}」出现了两个不同的数字（${prev.clickable} 和 ${clickableRaw}）`,
          `只保留第 4 节「当前清单」里的一行，并把可点项写成 ${perMenu[label]}`);
      }
      continue;
    }
    docRows.set(label, { clickable: Number(clickableRaw), leafRaw });
  }
  for (const [label, count] of Object.entries(perMenu)) {
    if (!docRows.has(label)) {
      fail(`${DOC_REL} 的「当前清单」表缺少「${label}」行`,
        `在第 4 节表格补一行：| ${label} | ${count} | … | ${leaves[label].length} | … |，并按实际填写行数/分隔线/子菜单`);
      continue;
    }
    const row = docRows.get(label);
    if (row.clickable !== count) {
      fail(`${DOC_REL} 清单表「${label}」写 ${row.clickable}，实际 ${count}`,
        `把 ${DOC_REL} 第 4 节「当前清单」里「${label}」的可点项改成 ${count}，并同步该行其余列`);
    }
    const leafCount = leaves[label].length;
    const leafNum = /^(\d+)/.exec(row.leafRaw || '');
    if (!leafNum) {
      fail(`${DOC_REL} 清单表「${label}」的叶级条目列不是数字（${row.leafRaw || '空'}）`,
        `第 4 节「当前清单」叶级条目列写成纯数字 ${leafCount}（主题按其实际选项数计），不要带 "+ n 主题" 之类后缀`);
    } else if (Number(leafNum[1]) !== leafCount) {
      fail(`${DOC_REL} 清单表「${label}」叶级条目写 ${leafNum[1]}，实际 ${leafCount}`,
        `把 ${DOC_REL} 第 4 节「当前清单」里「${label}」的叶级条目改成 ${leafCount}，并同步合计行`);
    }
  }
}

const leafTotals = Object.entries(leaves).map(([k, v]) => `${k}:${v.length}`).join(' ');
console.log(`菜单可点项：${Object.entries(perMenu).map(([k, v]) => `${k}:${v}`).join(' ')}（上限 ${cap}，跨菜单重复 ${duplicateCount}）`);
console.log(`叶级条目：${leafTotals}（合计 ${Object.values(leaves).reduce((a, b) => a + b.length, 0)}）`);
console.log(`右键菜单：${ctxCount} 个命令 / ${ctxSeps} 条分隔线（上限 ${ctxCap}，扁平无子菜单）`);
console.log(`浮动工具栏：${tbCount} 个按钮 / ${tbSeps} 条分隔线（上限 ${tbCap}）`);

if (failures.length) {
  for (const f of failures) {
    console.error(`FAIL ${f.msg}`);
    if (f.hint) console.error(`      ↳ ${f.hint}`);
  }
  const hints = [...new Set(failures.map((f) => f.hint).filter(Boolean))];
  console.error(`\n共 ${failures.length} 项失败、${hints.length} 条修复建议。`);
  console.error(`统一入口：${UPDATE_CMD}（刷新基线数量、叶级名单与入口名单，结构问题仍需手工改源码）`);
  process.exit(1);
}
console.log(`PASS 菜单布局门禁：${Object.keys(perMenu).length} 个菜单结构合规，可点项/叶级名单/右键菜单/浮动工具栏均与基线一致，文档清单表同步，命令注册表覆盖全部入口（基线 docs/menu-density-baseline.json）`);