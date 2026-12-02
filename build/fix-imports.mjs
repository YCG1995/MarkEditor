// 依据正确的 scope 分析，把缺失的 import 绑定合并进每个模块现有的 import 行（已存在则去重补充，否则新建）。
import { readFileSync, writeFileSync } from 'node:fs';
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
  'DocumentFragment', 'Node', 'NodeFilter', 'NodeList', 'Element', 'HTMLElement', 'HTMLInputElement',
  'HTMLTextAreaElement', 'HTMLAnchorElement', 'HTMLImageElement', 'Range', 'Selection',
  'getComputedStyle', 'structuredClone', 'queueMicrotask', 'window', 'document', 'self', 'top',
  'parent', 'frames', 'navigator', 'location', 'console', 'localStorage', 'sessionStorage',
  'indexedDB', 'fetch', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
  'cancelIdleCallback', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'alert', 'confirm', 'prompt', 'performance', 'crypto', 'atob', 'btoa', 'history', 'screen',
  'scrollTo', 'scroll', 'getSelection', 'matchMedia', 'open', 'close', 'postMessage',
  'ClipboardItem', 'DataTransfer', 'DataTransferItem', 'ShadowRoot', 'createImageBitmap',
  'Neutralino', 'katex', 'mermaid', 'hljs', 'Prism',
]);

function patternNames(pat, fn) {
  if (!pat) return;
  if (pat.type === 'Identifier') return fn(pat.name);
  if (pat.type === 'AssignmentPattern') return patternNames(pat.left, fn);
  if (pat.type === 'RestElement') return patternNames(pat.argument, fn);
  if (pat.type === 'ArrayPattern') return pat.elements.forEach(e => e && patternNames(e, fn));
  if (pat.type === 'ObjectPattern') return pat.properties.forEach(pr => {
    if (pr.type === 'Property') patternNames(pr.value, fn);
    else if (pr.type === 'RestElement') patternNames(pr.argument, fn);
  });
}

function freeVariables(text) {
  const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });
  const root = { parent: null, names: new Map() };
  const free = new Set();
  const declare = (s, n) => s.names.set(n, 1);
  const resolve = (s, n) => { for (; s; s = s.parent) if (s.names.has(n)) return true; return false; };
  const ref = (id, s) => { if (!resolve(s, id.name) && !GLOBALS.has(id.name)) free.add(id.name); };

  function visitFunction(fn, scope) {
    const c = { parent: scope, names: new Map() };
    if (fn.type === 'FunctionExpression' && fn.id) declare(c, fn.id.name);
    fn.params.forEach(p => patternNames(p, n => declare(c, n)));
    if (fn.body.type === 'BlockStatement') fn.body.body.forEach(st => visit(st, c));
    else visit(fn.body, c);
  }
  function visit(node, scope) {
    if (!node || typeof node.type !== 'string') return;
    switch (node.type) {
      case 'ImportDeclaration': node.specifiers.forEach(s => declare(scope, s.local.name)); return;
      case 'FunctionDeclaration': if (node.id) declare(scope, node.id.name); visitFunction(node, scope); return;
      case 'ClassDeclaration': if (node.id) declare(scope, node.id.name); break;
      case 'VariableDeclaration':
        for (const d of node.declarations) { patternNames(d.id, n => declare(scope, n)); visit(d.init, scope); }
        return;
      case 'BlockStatement': case 'StaticBlock': { const c = { parent: scope, names: new Map() }; node.body.forEach(st => visit(st, c)); return; }
      case 'ForStatement': { const c = { parent: scope, names: new Map() }; visit(node.init, c); visit(node.test, c); visit(node.update, c); visit(node.body, c); return; }
      case 'ForInStatement': case 'ForOfStatement': {
        const c = { parent: scope, names: new Map() };
        if (node.left.type === 'VariableDeclaration') node.left.declarations.forEach(d => patternNames(d.id, n => declare(c, n)));
        else visit(node.left, c);
        visit(node.right, c); visit(node.body, c); return;
      }
      case 'CatchClause': { const c = { parent: scope, names: new Map() }; if (node.param) patternNames(node.param, n => declare(c, n)); visit(node.body, c); return; }
      case 'FunctionExpression': case 'ArrowFunctionExpression': visitFunction(node, scope); return;
      case 'Property':
        if (node.computed) visit(node.key, scope); else if (node.shorthand) ref(node.key, scope);
        visit(node.value, scope); return;
      case 'MemberExpression': visit(node.object, scope); if (node.computed) visit(node.property, scope); return;
      case 'Identifier': ref(node, scope); return;
    }
    for (const k in node) { if (k === 'type') continue; const v = node[k];
      if (Array.isArray(v)) v.forEach(c => visit(c, scope)); else if (v && typeof v.type === 'string') visit(v, scope); }
  }
  ast.body.forEach(b => visit(b, root));
  return free;
}

// export 符号来源
const exportMap = new Map();
for (const n of names) {
  const ast = parse(readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  for (const b of ast.body) if (b.type === 'ExportNamedDeclaration') {
    if (b.declaration) { const d = b.declaration; if (d.id) exportMap.set(d.id.name, n); if (d.declarations) d.declarations.forEach(dd => patternNames(dd.id, x => exportMap.set(x, n))); }
    b.specifiers.forEach(s => exportMap.set(s.exported.name, n));
  }
}

let added = 0;
for (const n of names) {
  const path = new URL('../src/modules/' + n + '.js', import.meta.url);
  let text = readFileSync(path, 'utf8');
  const need = new Map();
  for (const f of freeVariables(text)) {
    const src = exportMap.get(f);
    if (src && src !== n) { if (!need.has(src)) need.set(src, new Set()); need.get(src).add(f); }
  }
  if (!need.size) continue;

  const lines = text.split('\n');
  for (const [src, syms] of need) {
    const marker = "from './" + src + ".js'";
    const idx = lines.findIndex(l => l.includes(marker) && l.trimStart().startsWith('import'));
    if (idx >= 0) {
      const existing = lines[idx].match(/\{([^}]*)\}/)[1].split(',').map(s => s.trim()).filter(Boolean);
      const merged = [...new Set([...existing, ...syms])];
      lines[idx] = "import { " + merged.join(', ') + " } " + marker + ";";
    } else {
      lines.unshift("import { " + [...syms].join(', ') + " } " + marker + ";");
    }
    added += syms.size;
  }
  writeFileSync(path, lines.join('\n'));
  console.log('[' + n + '] added/merged: ' + [...need.values()].map(s => [...s].join(',')).join(' | '));
}
console.log('total import bindings added:', added);
