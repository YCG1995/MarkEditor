// 全量校验：找出每个模块中"被引用但既未在本模块任何层级声明、也未 import、也非浏览器/语言全局"的符号。
// 这些就是 gen-imports 遗漏的 import。
import { readFileSync } from 'node:fs';
import { parse } from 'acorn';

const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];

const GLOBALS = new Set([
  // 语言内置
  'undefined', 'NaN', 'Infinity', 'globalThis', 'this', 'arguments', 'super',
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Math', 'JSON', 'Date',
  'RegExp', 'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'Promise',
  'Map', 'Set', 'WeakMap', 'WeakSet', 'ArrayBuffer', 'DataView', 'Float64Array', 'Uint8Array',
  'Intl', 'Reflect', 'Proxy', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
  'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI',
  'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader', 'FormData', 'TextEncoder', 'TextDecoder',
  'AbortController', 'AbortSignal', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent',
  'PointerEvent', 'DragEvent', 'InputEvent', 'ClipboardEvent', 'FocusEvent', 'WheelEvent',
  'MutationEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'DOMParser',
  'XMLSerializer', 'DocumentFragment', 'Node', 'NodeList', 'Element', 'HTMLElement',
  'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLAnchorElement', 'HTMLImageElement',
  'Range', 'Selection', 'getComputedStyle', 'structuredClone', 'queueMicrotask',
  // 浏览器全局
  'window', 'document', 'self', 'top', 'parent', 'frames', 'navigator', 'location', 'console',
  'localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'requestAnimationFrame',
  'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'alert', 'confirm', 'prompt', 'performance', 'crypto', 'atob', 'btoa', 'history',
  'screen', 'scrollTo', 'scroll', 'getSelection', 'matchMedia', 'open', 'close', 'postMessage',
  'ClipboardItem', 'DataTransfer', 'DataTransferItem', 'ShadowRoot', 'CustomElementRegistry',
  // 第三方/运行时
  'Neutralino', 'katex', 'mermaid', 'hljs', 'Prism',
]);

function walk(node, cb) {
  if (!node || typeof node.type !== 'string') return;
  cb(node);
  for (const k in node) {
    if (k === 'type') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, cb));
    else if (v && typeof v.type === 'string') walk(v, cb);
  }
}

for (const n of names) {
  const text = readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8');
  const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });

  const declared = new Set();   // 本模块所有层级声明 + import
  const referenced = new Set(); // 所有标识符引用

  for (const b of ast.body) {
    if (b.type === 'ImportDeclaration') b.specifiers.forEach(s => declared.add(s.local.name));
  }
  walk(ast, (node) => {
    switch (node.type) {
      case 'FunctionDeclaration': if (node.id) declared.add(node.id.name); break;
      case 'VariableDeclarator': if (node.id.type === 'Identifier') declared.add(node.id.name); break;
      case 'FunctionExpression': case 'ArrowFunctionExpression':
        for (const p of node.params) collectPattern(p, declared);
        if (node.type === 'FunctionExpression' && node.id) declared.add(node.id.name);
        break;
      case 'CatchClause': if (node.param && node.param.type === 'Identifier') declared.add(node.param.name); break;
      case 'Identifier':
        // 跳过属性访问中的 key（obj.prop 里的 prop）与声明位置
        referenced.add(node.name);
        break;
    }
  });

  const missing = [...referenced].filter(x => !declared.has(x) && !GLOBALS.has(x));
  if (missing.length) {
    console.log('[' + n + '] possibly missing import: ' + missing.sort().join(', '));
  }
}

function collectPattern(pat, out) {
  if (!pat) return;
  if (pat.type === 'Identifier') out.add(pat.name);
  else if (pat.type === 'AssignmentPattern') collectPattern(pat.left, out);
  else if (pat.type === 'RestElement') collectPattern(pat.argument, out);
  else if (pat.type === 'ArrayPattern') pat.elements.forEach(e => collectPattern(e, out));
  else if (pat.type === 'ObjectPattern') pat.properties.forEach(pr => {
    if (pr.type === 'Property') collectPattern(pr.value, out);
    else if (pr.type === 'RestElement') collectPattern(pr.argument, out);
  });
}
