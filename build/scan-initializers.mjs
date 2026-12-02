// 找出所有顶层 VariableDeclaration，其初始化器引用了 import 来的符号——
// 这些初始化在循环依赖下可能在被引用符号就绪前执行。
import { readFileSync } from 'node:fs';
import { parse } from 'acorn';

const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];

// 收集一个节点内所有标识符
function identifiers(node, out) {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'Identifier') out.push(node.name);
  for (const k in node) {
    if (k === 'type') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach(c => identifiers(c, out));
    else if (v && typeof v.type === 'string') identifiers(v, out);
  }
}

for (const n of names) {
  const text = readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8');
  const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module' });
  const imported = new Set();
  for (const b of ast.body) {
    if (b.type === 'ImportDeclaration') b.specifiers.forEach(s => imported.add(s.local.name));
  }
  const hits = [];
  for (const b of ast.body) {
    let decl = b;
    if (b.type === 'ExportNamedDeclaration' && b.declaration) decl = b.declaration;
    if (decl.type !== 'VariableDeclaration') continue;
    for (const d of decl.declarations) {
      if (!d.init) continue;
      const used = [];
      identifiers(d.init, used);
      const bad = [...new Set(used)].filter(x => imported.has(x));
      if (bad.length) hits.push(text.slice(d.start, d.end).replace(/\s+/g, ' ').slice(0, 75) + '  <<uses: ' + bad.join(',') + '>');
    }
  }
  if (hits.length) {
    console.log('\n[' + n + '] risky initializers: ' + hits.length);
    hits.forEach(h => console.log('  ' + h));
  }
}
