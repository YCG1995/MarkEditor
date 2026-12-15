#!/usr/bin/env node
/* 菜单布局静态门禁：不启动浏览器，直接解析 src/modules/commands/menus.js 的 MENUS 字面量，
   校验 1) 七个菜单的可点项数与基线一致 2) 单个菜单不超过 12 项 3) 跨菜单命令零重复
        4) 子菜单不嵌套（renderMenuItems 只支持一层）5) 子菜单内没有分隔线（会渲染成无 handler 的按钮）
        6) 窄屏菜单高度仍保留 88vh 兜底 + dvh 收口，桌面仍是 70vh
        7) docs/menu-information-architecture.md 第 4 节「当前清单」表的可点项数与本文件解析结果一致。
   改菜单后必须同步 docs/menu-density-baseline.json 与 docs/menu-information-architecture.md 第 4 节清单表，否则这里会失败。
   失败时每条 FAIL 下面给出可执行修复建议，末尾给出统一入口。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MENUS_SRC = path.join(root, 'src/modules/commands/menus.js');
const BASELINE = path.join(root, 'docs/menu-density-baseline.json');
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

const src = fs.readFileSync(MENUS_SRC, 'utf8');
const literal = extractArrayLiteral(src, 'export const MENUS=');
/* MENUS 只依赖 THEMES；静态求值时给一个同形状的桩，主题数量变化不影响「视图」可点项数（主题整体算 1 项）。 */
const THEMES = [['light', '浅色'], ['dark', '深色'], ['auto', '跟随系统']];
const MENUS = new Function('THEMES', `return (${literal});`)(THEMES);

/* failures 每条都带 hint：出错的人不需要翻文档，照着下一行改即可。 */
const failures = [];
const fail = (msg, hint) => failures.push({ msg, hint });
const warnings = [];
const perMenu = {};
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

  for (const item of menu.items) {
    if (item === '-') continue;
    if (typeof item === 'string') { noteCmd(item, label); continue; }
    if (typeof item !== 'object' || item === null) {
      fail(`${label}：无法识别的菜单项 ${String(item)}`,
        '菜单项只能是命令名字符串、"−" 分隔线、{sub, items} 或 {cmd, label}');
      continue;
    }
    if (item.recent) continue;
    if (item.cmd) { noteCmd(item.cmd, label); continue; }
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
      if (typeof child === 'string') { noteCmd(child, label); continue; }
      if (typeof child !== 'object' || child === null) {
        fail(`${label} / ${item.sub}：无法识别的子项 ${String(child)}`,
          '子项只能是命令名字符串或 {cmd, label}');
        continue;
      }
      if (child.sub) {
        fail(`${label} / ${item.sub} / ${child.sub}：出现了二级子菜单（renderMenuItems 不支持）`,
          '把二级子菜单拍平：把该组命令直接放进父级子菜单，或上移到顶层菜单');
        continue;
      }
      if (child.cmd) noteCmd(child.cmd, label);
    }
  }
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

/* 命令存在性：静态扫描 cmd('id' / registerCommand('id' 注册点，只告警不拦。 */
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
for (const cmd of cmdToMenus.keys()) {
  if (!registryIds.has(cmd)) {
    warnings.push(`菜单引用的命令 ${cmd} 没在 cmd('…') 注册点找到（可能是插件注册，确认后忽略）`);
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

let baseline = null;
if (fs.existsSync(BASELINE)) baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
else if (!UPDATE) {
  fail('缺少基线文件 docs/menu-density-baseline.json',
    `运行 ${UPDATE_CMD} 生成基线，评审后一并提交`);
}

const cap = baseline?.maxItemsPerMenu ?? 12;
const baseMenus = baseline?.menus ?? {};

if (UPDATE) {
  /* 结构/CSS/重复这类硬问题不允许用 --update 盖过去：基线只负责数量，不负责兜底错误结构。 */
  if (failures.length) {
    for (const f of failures) {
      console.error(`FAIL ${f.msg}`);
      if (f.hint) console.error(`      ↳ ${f.hint}`);
    }
    console.error(`\n--update 已中止：先修掉上面 ${failures.length} 个结构问题，再刷新基线。`);
    process.exit(1);
  }
  const appVersion = (fs.readFileSync(path.join(root, 'src/modules/core.js'), 'utf8')
    .match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || '';
  const next = {
    $comment: '菜单可点项数基线：改 MENUS 必须同步这里并跑 npm run check:menus',
    version: appVersion,
    maxItemsPerMenu: cap,
    menus: perMenu,
  };
  fs.writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`基线已更新：${Object.entries(perMenu).map(([k, v]) => `${k}:${v}`).join(' ')}`);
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

/* 信息架构文档同步：docs/menu-information-architecture.md 第 4 节「当前清单」表第二列必须等于实际可点项数。 */
const DOC_PATH = path.join(root, 'docs/menu-information-architecture.md');
const DOC_REL = 'docs/menu-information-architecture.md';
if (!fs.existsSync(DOC_PATH)) {
  fail(`缺少 ${DOC_REL}`,
    '恢复该文档（含「当前清单」表：| 菜单 | 可点项 | …），或按第 5 节流程重写');
} else {
  const doc = fs.readFileSync(DOC_PATH, 'utf8');
  const docCounts = new Map();
  for (const m of doc.matchAll(/^\|\s*([^|\n]+?)\s*\|\s*(\d+)\s*\|/gm)) {
    const label = m[1];
    if (!(label in perMenu)) continue;
    const n = Number(m[2]);
    if (docCounts.has(label) && docCounts.get(label) !== n) {
      fail(`${DOC_REL} 清单表里「${label}」出现了两个不同的数字（${docCounts.get(label)} 和 ${n}）`,
        `只保留第 4 节「当前清单」里的一行，并把可点项写成 ${perMenu[label]}`);
    }
    docCounts.set(label, n);
  }
  for (const [label, count] of Object.entries(perMenu)) {
    if (!docCounts.has(label)) {
      fail(`${DOC_REL} 的「当前清单」表缺少「${label}」行`,
        `在第 4 节表格补一行：| ${label} | ${count} | … |，并按实际填写行数/分隔线/子菜单`);
    } else if (docCounts.get(label) !== count) {
      fail(`${DOC_REL} 清单表「${label}」写 ${docCounts.get(label)}，实际 ${count}`,
        `把 ${DOC_REL} 第 4 节「当前清单」里「${label}」的可点项改成 ${count}，并同步该行其余列`);
    }
  }
  for (const label of docCounts.keys()) {
    if (!(label in perMenu)) {
      fail(`${DOC_REL} 清单表里的「${label}」在 MENUS 中不存在`,
        '菜单已删或改名：同步删掉/改名文档清单表对应行，并刷新基线');
    }
  }
}

console.log(`菜单可点项：${Object.entries(perMenu).map(([k, v]) => `${k}:${v}`).join(' ')}（上限 ${cap}，跨菜单重复 ${duplicateCount}）`);
for (const w of warnings) console.log(`WARN ${w}`);

if (failures.length) {
  for (const f of failures) {
    console.error(`FAIL ${f.msg}`);
    if (f.hint) console.error(`      ↳ ${f.hint}`);
  }
  const hints = [...new Set(failures.map((f) => f.hint).filter(Boolean))];
  console.error(`\n共 ${failures.length} 项失败、${hints.length} 条修复建议。`);
  console.error(`统一入口：${UPDATE_CMD}（只刷新基线数量，结构问题仍需手工改 MENUS）`);
  process.exit(1);
}
console.log(`PASS 菜单布局门禁：${Object.keys(perMenu).length} 个菜单结构合规，可点项与基线一致（基线 docs/menu-density-baseline.json）`);