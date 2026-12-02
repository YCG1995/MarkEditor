// 把每个模块顶层的副作用语句移入 export function bootstrap_<module>()，由 main.js 在所有模块初始化后统一调用。
// 这样即使存在循环依赖，事件绑定/立即调用执行时所有模块的 var 都已就绪，消除 TDZ/undefined 时序问题。
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'acorn';

const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];

function isDeclaration(node) {
  if (node.type === 'ImportDeclaration') return true;
  if (node.type === 'FunctionDeclaration') return true;
  if (node.type === 'VariableDeclaration') return true;
  if (node.type === 'ExportNamedDeclaration') {
    if (!node.declaration) return true;
    return ['FunctionDeclaration', 'VariableDeclaration'].includes(node.declaration.type);
  }
  if (node.type === 'ExportDefaultDeclaration') return true;
  return false;
}

for (const n of names) {
  const path = new URL('../src/modules/' + n + '.js', import.meta.url);
  const text = readFileSync(path, 'utf8');
  const body = parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true }).body;
  const side = body.filter(node => !isDeclaration(node));
  if (!side.length) continue;

  // 从后往前移除副作用节点（保留注释与声明），避免位置偏移
  let stripped = text;
  for (let i = side.length - 1; i >= 0; i--) {
    const node = side[i];
    // 连同节点后的换行一并清理，避免连续空行
    let end = node.end;
    if (stripped[end] === ';') end += 1;
    if (stripped[end] === '\n') end += 1;
    stripped = stripped.slice(0, node.start) + stripped.slice(end);
  }
  const fnName = 'bootstrap_' + n.replace(/-/g, '_');
  const stmts = side.map(node => {
    let s = text.slice(node.start, node.end);
    if (!/;\s*$/.test(s)) s += ';';
    return s;
  }).join('\n');

  const out = stripped.replace(/\n+$/, '\n') +
    '\n/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */\n' +
    'export function ' + fnName + '() {\n' + stmts + '\n}\n';
  writeFileSync(path, out);
  console.log(n.padEnd(14), '->', fnName, '| moved statements:', side.length);
}
