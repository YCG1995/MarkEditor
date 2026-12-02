// 分析跨模块引用，生成每个模块顶部的 import。
// 先以 DRY 环境变量控制是否写文件；默认 dry-run 打印，便于人工核对。
import { readFileSync, writeFileSync } from 'node:fs';

const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];
const modules = new Map();
for (const n of names) modules.set(n, readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8'));

// 1) 符号 -> 声明模块（仅顶层 export 声明）
const symbolMap = new Map();
for (const n of names) {
  const text = modules.get(n);
  const re = /^export\s+(?:async\s+)?(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(text))) symbolMap.set(m[1], n);
}

// 2) 每个模块的本地声明名（任意缩进，含嵌套函数/变量/多声明）
function localNames(text) {
  const set = new Set();
  let m;
  const fn = /(?:function)\s+([A-Za-z_$][\w$]*)/g;
  while ((m = fn.exec(text))) set.add(m[1]);
  const decl = /(?:const|let|var)\s+([^=;]+)/g;
  while ((m = decl.exec(text))) {
    const ids = m[1].match(/[A-Za-z_$][\w$]*/g) || [];
    for (const id of ids) set.add(id);
  }
  // 函数参数：(...) 内的标识符（含箭头/普通函数），粗粒度收集
  const params = /(?:function\s*[A-Za-z_$]*|\))\s*\(([^)]*)\)|=>\s*\(([^)]*)\)|\(([^)]*)\)\s*=>/g;
  while ((m = params.exec(text))) {
    const grp = m[1] || m[2] || m[3] || '';
    (grp.match(/[A-Za-z_$][\w$]*/g) || []).forEach(id => set.add(id));
  }
  return set;
}

const plan = new Map();
for (const n of names) {
  const text = modules.get(n);
  const local = localNames(text);
  const need = new Map(); // source module -> Set(names)
  const tokens = text.match(/[A-Za-z_$][\w$]*/g) || [];
  for (const tok of tokens) {
    const src = symbolMap.get(tok);
    if (!src || src === n) continue;
    if (local.has(tok)) continue;
    if (!need.has(src)) need.set(src, new Set());
    need.get(src).add(tok);
  }
  plan.set(n, need);
}

let total = 0;
for (const n of names) {
  const parts = [];
  for (const [src, syms] of plan.get(n)) {
    parts.push("from './" + src + ".js': " + [...syms].join(', '));
    total += syms.size;
  }
  console.log('\n[' + n + ']');
  parts.forEach(p => console.log('  import { ' + p + ' }'));
}
console.log('\nTOTAL import bindings:', total);

if (process.env.DRY === '0') {
  for (const n of names) {
    const text = modules.get(n);
    const lines = [];
    for (const [src, syms] of plan.get(n)) {
      lines.push("import { " + [...syms].join(', ') + " } from './" + src + ".js';");
    }
    writeFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), lines.join('\n') + '\n\n' + text);
  }
  console.log('imports written (DRY=0)');
}
