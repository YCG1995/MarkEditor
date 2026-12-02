// 用 acorn 精确识别顶层语句，把"声明"与"副作用"分离。
// 副作用（事件绑定、立即调用、赋值等）将被包进 bootstrap_<module>()，由 main.js 在所有模块就绪后统一调用。
import { readFileSync } from 'node:fs';
import { parse } from 'acorn';

const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];

function topLevelNodes(text) {
  const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true });
  return ast.body;
}

// 判断节点是否为"纯声明"（可安全保留在顶层）
function isDeclaration(node) {
  if (node.type === 'ImportDeclaration') return true;
  if (node.type === 'FunctionDeclaration') return true;
  if (node.type === 'VariableDeclaration') return true;
  if (node.type === 'ExportNamedDeclaration') {
    if (!node.declaration) return true; // export { a } / export ... from
    return ['FunctionDeclaration', 'VariableDeclaration'].includes(node.declaration.type);
  }
  if (node.type === 'ExportDefaultDeclaration') return true;
  return false;
}

for (const n of names) {
  const text = readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8');
  const body = topLevelNodes(text);
  const side = [];
  for (const node of body) {
    if (!isDeclaration(node)) {
      const snippet = text.slice(node.start, node.end).replace(/\s+/g, ' ').slice(0, 70);
      side.push(node.type + ': ' + snippet);
    }
  }
  if (side.length) {
    console.log('\n[' + n + '] side-effect statements: ' + side.length);
    side.forEach(s => console.log('  ' + s));
  }
}
