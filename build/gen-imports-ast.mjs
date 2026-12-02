// 基于 acorn 的正确词法作用域分析：精确找出每个模块的"自由变量"，
// 自由变量中属于其他模块 export 的，即为需要 import 的符号。
// 正确识别成员属性（a.b 的 b）、对象 key、声明位置等，避免正则方案的误报。
import { readFileSync } from 'node:fs';
import { parse } from 'acorn';

const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];

const GLOBALS = new Set([
  'undefined', 'NaN', 'Infinity', 'globalThis', 'Object', 'Array', 'String', 'Number', 'Boolean',
  'Symbol', 'BigInt', 'Math', 'JSON', 'Date', 'RegExp', 'Error', 'TypeError', 'RangeError',
  'ReferenceError', 'SyntaxError', 'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'ArrayBuffer',
  'DataView', 'Float64Array', 'Uint8Array', 'Intl', 'Reflect', 'Proxy', 'parseInt', 'parseFloat',
  'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI',
  'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader', 'FormData', 'TextEncoder', 'TextDecoder',
  'AbortController', 'AbortSignal', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent',
  'PointerEvent', 'DragEvent', 'InputEvent', 'ClipboardEvent', 'FocusEvent', 'WheelEvent',
  'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'DOMParser', 'XMLSerializer',
  'DocumentFragment', 'Node', 'NodeList', 'Element', 'HTMLElement', 'HTMLInputElement',
  'HTMLTextAreaElement', 'HTMLAnchorElement', 'HTMLImageElement', 'Range', 'Selection',
  'getComputedStyle', 'structuredClone', 'queueMicrotask', 'window', 'document', 'self', 'top',
  'parent', 'frames', 'navigator', 'location', 'console', 'localStorage', 'sessionStorage',
  'indexedDB', 'fetch', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
  'cancelIdleCallback', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'alert', 'confirm', 'prompt', 'performance', 'crypto', 'atob', 'btoa', 'history', 'screen',
  'scrollTo', 'scroll', 'getSelection', 'matchMedia', 'open', 'close', 'postMessage',
  'ClipboardItem', 'DataTransfer', 'DataTransferItem', 'ShadowRoot', 'Neutralino',
  'katex', 'mermaid', 'hljs', 'Prism',
]);

// 收集一个声明模式里的绑定名
function patternNames(pat, scope, kind) {
  if (!pat) return;
  if (pat.type === 'Identifier') { scope.add(pat.name, kind); return; }
  if (pat.type === 'AssignmentPattern') { patternNames(pat.left, scope, kind); return; }
  if (pat.type === 'RestElement') { patternNames(pat.argument, scope, kind); return; }
  if (pat.type === 'ArrayPattern') { pat.elements.forEach(e => e && patternNames(e, scope, kind)); return; }
  if (pat.type === 'ObjectPattern') {
    pat.properties.forEach(pr => {
      if (pr.type === 'Property') patternNames(pr.value, scope, kind);
      else if (pr.type === 'RestElement') patternNames(pr.argument, scope, kind);
    });
  }
}

function freeVariables(text) {
  const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });
  const root = { parent: null, names: new Map() };
  const free = new Set();

  function declare(scope, name, kind) { scope.names.set(name, kind); }
  function resolve(scope, name) {
    for (let s = scope; s; s = s.parent) if (s.names.has(name)) return true;
    return false;
  }

  function visit(node, scope) {
    if (!node || typeof node.type !== 'string') return;

    // ---- 声明类节点：先登记绑定，再访问子节点 ----
    switch (node.type) {
      case 'ImportDeclaration':
        node.specifiers.forEach(s => declare(scope, s.local.name, 'import'));
        return;
      case 'FunctionDeclaration':
        if (node.id) declare(scope, node.id.name, 'fn');
        visitFunction(node, scope);
        return;
      case 'ClassDeclaration':
        if (node.id) declare(scope, node.id.name, 'class');
        break;
      case 'VariableDeclaration': {
        const kind = node.kind === 'var' ? 'var' : 'lex';
        for (const d of node.declarations) {
          patternNames(d.id, { add: (n) => declare(scope, n, kind) }, kind);
          visit(d.init, scope);
        }
        return;
      }
      case 'BlockStatement': case 'StaticBlock': {
        const child = { parent: scope, names: new Map() };
        node.body.forEach(st => visit(st, child));
        return;
      }
      case 'ForStatement': {
        const child = { parent: scope, names: new Map() };
        visit(node.init, child); visit(node.test, child); visit(node.update, child);
        visit(node.body, child);
        return;
      }
      case 'ForInStatement': case 'ForOfStatement': {
        const child = { parent: scope, names: new Map() };
        if (node.left.type === 'VariableDeclaration') {
          const kind = node.left.kind === 'var' ? 'var' : 'lex';
          node.left.declarations.forEach(d => patternNames(d.id, { add: (n) => declare(child, n, kind) }, kind));
        } else visit(node.left, child);
        visit(node.right, child); visit(node.body, child);
        return;
      }
      case 'CatchClause': {
        const child = { parent: scope, names: new Map() };
        if (node.param) patternNames(node.param, { add: (n) => declare(child, n, 'lex') }, 'lex');
        visit(node.body, child);
        return;
      }
      case 'FunctionExpression': case 'ArrowFunctionExpression':
        visitFunction(node, scope);
        return;
      case 'Property':
        // { key: val }：非 computed 的 key 不是引用；shorthand/method 的 key 是引用
        if (node.computed) visit(node.key, scope);
        else if (node.shorthand) ref(node.key, scope);
        visit(node.value, scope);
        return;
      case 'MemberExpression':
        visit(node.object, scope);
        if (node.computed) visit(node.property, scope); // a[b] 的 b 是真实引用
        return;
      case 'Identifier':
        ref(node, scope);
        return;
    }
    // 通用递归
    for (const k in node) {
      if (k === 'type') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(c => visit(c, scope));
      else if (v && typeof v.type === 'string') visit(v, scope);
    }
  }

  function visitFunction(fn, scope) {
    const child = { parent: scope, names: new Map() };
    if (fn.type === 'FunctionExpression' && fn.id) declare(child, fn.id.name, 'fn');
    for (const p of fn.params) patternNames(p, { add: (n) => declare(child, n, 'arg') }, 'arg');
    if (fn.body.type === 'BlockStatement') fn.body.body.forEach(st => visit(st, child));
    else visit(fn.body, child); // 箭头函数表达式体
  }

  function ref(idNode, scope) {
    if (!resolve(scope, idNode.name) && !GLOBALS.has(idNode.name)) free.add(idNode.name);
  }

  ast.body.forEach(b => visit(b, root));
  return free;
}

// 各模块 export 符号表
const exportMap = new Map();
for (const n of names) {
  const text = readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8');
  const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module' });
  for (const b of ast.body) {
    if (b.type === 'ExportNamedDeclaration') {
      if (b.declaration) {
        const d = b.declaration;
        if (d.id) exportMap.set(d.id.name, n);
        if (d.declarations) d.declarations.forEach(dd => patternNames(dd.id, { add: x => exportMap.set(x, n) }));
      }
      b.specifiers.forEach(s => exportMap.set(s.exported.name, n));
    }
  }
}

let total = 0;
for (const n of names) {
  const text = readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8');
  const free = freeVariables(text);
  const need = new Map();
  for (const f of free) {
    const src = exportMap.get(f);
    if (src && src !== n) {
      if (!need.has(src)) need.set(src, new Set());
      need.get(src).add(f);
    }
  }
  const unknown = [...free].filter(f => !exportMap.has(f) && !GLOBALS.has(f));
  if (need.size) {
    console.log('\n[' + n + ']');
    for (const [src, syms] of need) {
      console.log('  from ' + src + ': ' + [...syms].sort().join(', '));
      total += syms.size;
    }
  }
  if (unknown.length) console.log('  !! unresolved (not global, not export): ' + unknown.sort().join(', '));
}
console.log('\nTOTAL needed import bindings:', total);
