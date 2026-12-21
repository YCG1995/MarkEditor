// 架构依赖门禁：解析 src 的静态 import/export 图，阻止新增循环依赖和越层依赖。
// 说明：现有 1 个历史循环（tex/blocks/block-build/inline-render）记录在 architecture-baseline.json，
// 仅在阶段 5 清理前作为已知债务放行；新增循环或越层依赖立即失败。--strict 要求循环为 0。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SRC = path.join(ROOT, 'src');
const BASELINE_PATH = path.join(HERE, 'architecture-baseline.json');
const STRICT = process.argv.includes('--strict');

function slash(p) { return p.split(path.sep).join('/'); }
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}
function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return { external: spec };
  let target = path.resolve(path.dirname(fromFile), spec);
  if (!fs.existsSync(target)) target += '.js';
  if (!fs.existsSync(target)) {
    return { missing: slash(path.relative(ROOT, target)) };
  }
  return { file: slash(path.relative(ROOT, target)) };
}

const absFiles = walk(SRC);
const files = absFiles.map((p) => slash(path.relative(ROOT, p)));
const graph = new Map();
const externalImports = new Map();
const missing = [];
const violations = [];

for (const abs of absFiles) {
  const rel = slash(path.relative(ROOT, abs));
  const source = fs.readFileSync(abs, 'utf8');
  let ast;
  try {
    ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
  } catch (error) {
    violations.push(`${rel}: 解析失败 ${error.message}`);
    graph.set(rel, []);
    continue;
  }
  const specs = new Set();
  for (const node of ast.body) {
    if (node.type === 'ImportDeclaration' && node.source) specs.add(node.source.value);
    if ((node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') && node.source) {
      specs.add(node.source.value);
    }
  }
  const deps = [];
  for (const spec of specs) {
    const r = resolveImport(abs, spec);
    if (r.file) deps.push(r.file);
    else if (r.missing) missing.push({ from: rel, target: r.missing });
    else if (r.external) {
      if (!externalImports.has(rel)) externalImports.set(rel, []);
      externalImports.get(rel).push(r.external);
    }
  }
  graph.set(rel, [...new Set(deps)].sort());

  // 分层规则：shared 只能依赖 shared；md 只能依赖 md/shared 或外部包。
  for (const dep of deps) {
    if (rel.startsWith('src/shared/') && !dep.startsWith('src/shared/')) {
      violations.push(`${rel} 违反 shared 边界：导入了 ${dep}`);
    }
    if (rel.startsWith('src/md/') && !dep.startsWith('src/md/') && !dep.startsWith('src/shared/')) {
      violations.push(`${rel} 违反 md 边界：导入了 ${dep}`);
    }
    if (rel.startsWith('src/modules/ui/') && dep.startsWith('src/modules/features/')) {
      violations.push(`${rel} 违反 ui/features 方向：ui 不能反向导入 ${dep}`);
    }
    if (rel.startsWith('src/modules/features/') && dep === 'src/main.js') {
      violations.push(`${rel} 违反组合根边界：feature 不能反向导入 src/main.js`);
    }
  }
}

for (const m of missing) violations.push(`${m.from} 引用了不存在的模块 ${m.target}`);

// Tarjan 强连通分量：大小 > 1 或自环即循环依赖。
let nextIndex = 0;
const indices = new Map();
const low = new Map();
const stack = [];
const onStack = new Set();
const components = [];
function strongConnect(v) {
  indices.set(v, nextIndex);
  low.set(v, nextIndex);
  nextIndex++;
  stack.push(v);
  onStack.add(v);
  for (const w of graph.get(v) || []) {
    if (!graph.has(w)) continue;
    if (!indices.has(w)) {
      strongConnect(w);
      low.set(v, Math.min(low.get(v), low.get(w)));
    } else if (onStack.has(w)) {
      low.set(v, Math.min(low.get(v), indices.get(w)));
    }
  }
  if (low.get(v) === indices.get(v)) {
    const comp = [];
    while (true) {
      const w = stack.pop();
      onStack.delete(w);
      comp.push(w);
      if (w === v) break;
    }
    const cyclic = comp.length > 1 || (graph.get(v) || []).includes(v);
    if (cyclic) components.push(comp.sort());
  }
}
for (const f of [...graph.keys()].sort()) {
  if (!indices.has(f)) strongConnect(f);
}
components.sort((a, b) => a.join(',').localeCompare(b.join(',')));
const currentCycles = components.map((c) => c);

let baseline = { circularComponents: [] };
if (fs.existsSync(BASELINE_PATH)) {
  baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
}
const baselineSet = new Set((baseline.circularComponents || []).map((c) => [...c].sort().join(',')));
const currentSet = new Set(currentCycles.map((c) => c.join(',')));

if (STRICT) {
  for (const c of currentCycles) violations.push(`存在循环依赖：${c.join(' -> ')}`);
} else {
  for (const c of currentCycles) {
    if (!baselineSet.has(c.join(','))) violations.push(`新增循环依赖：${c.join(' -> ')}`);
  }
  for (const c of baselineSet) {
    if (!currentSet.has(c)) {
      console.log(`[info] 已清理基线循环依赖：${c}（可从 scripts/architecture-baseline.json 移除）`);
    }
  }
}

const edgeCount = [...graph.values()].reduce((n, d) => n + d.length, 0);
console.log(`扫描 ${files.length} 个 JS 文件，${edgeCount} 条内部依赖边，${currentCycles.length} 个循环分量`);
if (currentCycles.length) {
  for (const c of currentCycles) console.log(`  cycle${baselineSet.has(c.join(',')) ? ' (baseline)' : ''}: ${c.join(' -> ')}`);
}
if (violations.length) {
  for (const v of violations) console.error(`FAIL ${v}`);
  console.error(`\n共 ${violations.length} 项架构违规`);
  process.exit(1);
}
console.log(`PASS 架构依赖门禁：没有新增循环依赖或越层依赖${STRICT ? '（strict）' : ''}`);