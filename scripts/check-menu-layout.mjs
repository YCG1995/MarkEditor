#!/usr/bin/env node
/* 菜单布局静态门禁：不启动浏览器，直接解析 src/modules/commands/menus.js 的 MENUS 字面量，
   校验 1) 七个菜单的可点项数与基线一致 2) 单个菜单不超过 12 项 3) 跨菜单命令零重复
        4) 子菜单不嵌套（renderMenuItems 只支持一层）5) 子菜单内没有分隔线（会渲染成无 handler 的按钮）。
   改菜单后必须同步 docs/menu-density-baseline.json，否则这里会失败。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MENUS_SRC = path.join(root, 'src/modules/commands/menus.js');
const BASELINE = path.join(root, 'docs/menu-density-baseline.json');
const UPDATE = process.argv.includes('--update');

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

const failures = [];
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
    failures.push(`菜单结构异常：${JSON.stringify(menu).slice(0, 60)}`);
    continue;
  }
  const clickable = menu.items.filter((it) => it !== '-');
  perMenu[label] = clickable.length;

  for (const item of menu.items) {
    if (item === '-') continue;
    if (typeof item === 'string') { noteCmd(item, label); continue; }
    if (typeof item !== 'object' || item === null) {
      failures.push(`${label}：无法识别的菜单项 ${String(item)}`);
      continue;
    }
    if (item.recent) continue;
    if (item.cmd) { noteCmd(item.cmd, label); continue; }
    if (!item.sub) {
      failures.push(`${label}：菜单项既没有 cmd 也没有 sub ${JSON.stringify(item).slice(0, 60)}`);
      continue;
    }
    if (!Array.isArray(item.items) || item.items.length === 0) {
      failures.push(`${label} / ${item.sub}：子菜单为空`);
      continue;
    }
    for (const child of item.items) {
      if (child === '-') {
        failures.push(`${label} / ${item.sub}：子菜单内出现分隔线（会渲染成无 handler 的按钮）`);
        continue;
      }
      if (typeof child === 'string') { noteCmd(child, label); continue; }
      if (typeof child !== 'object' || child === null) {
        failures.push(`${label} / ${item.sub}：无法识别的子项 ${String(child)}`);
        continue;
      }
      if (child.sub) {
        failures.push(`${label} / ${item.sub} / ${child.sub}：出现了二级子菜单（renderMenuItems 不支持）`);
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
  const detail = [...cmdToMenus].filter(([, l]) => l.size > 1)
    .map(([cmd, l]) => `${cmd}→${[...l].join('/')}`).join('、');
  failures.push(`跨菜单重复命令 ${duplicateCount} 个：${detail}`);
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
  failures.push('窄屏 .menu-dropdown 缺少 max-height:min(88vh,calc(100dvh - 96px)) 收口');
}
if (!/\.menu-dropdown\{[^}]*max-height:88vh;max-height:min\(88vh,calc\(100dvh-96px\)\)/.test(compact)) {
  failures.push('窄屏 .menu-dropdown 的 88vh 兜底声明缺失或顺序错误（必须先 vh 后 dvh）');
}
if ((compact.match(/\.menu-dropdown\{[^}]*max-height:70vh/g) || []).length !== 1) {
  failures.push('桌面 .menu-dropdown 的 70vh 上限数量不为 1（被改动或重复）');
}

let baseline = null;
if (fs.existsSync(BASELINE)) baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
else if (!UPDATE) failures.push('缺少基线文件 docs/menu-density-baseline.json');

const cap = baseline?.maxItemsPerMenu ?? 12;
const baseMenus = baseline?.menus ?? {};

if (UPDATE) {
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
  process.exit(0);
}

for (const [label, count] of Object.entries(perMenu)) {
  if (count > cap) failures.push(`「${label}」可点项 ${count} 超过上限 ${cap}`);
  if (!(label in baseMenus)) failures.push(`「${label}」不在基线里（新增菜单需先 --update 并评审）`);
  else if (baseMenus[label] !== count) failures.push(`「${label}」可点项 ${count} 与基线 ${baseMenus[label]} 不一致`);
}
for (const label of Object.keys(baseMenus)) {
  if (!(label in perMenu)) failures.push(`基线里的「${label}」菜单在 MENUS 中不存在`);
}

console.log(`菜单可点项：${Object.entries(perMenu).map(([k, v]) => `${k}:${v}`).join(' ')}（上限 ${cap}，跨菜单重复 ${duplicateCount}）`);
for (const w of warnings) console.log(`WARN ${w}`);

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log(`PASS 菜单布局门禁：${Object.keys(perMenu).length} 个菜单结构合规，可点项与基线一致`);