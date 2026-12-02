#!/usr/bin/env node
/**
 * check-undeclared.mjs — 静态检查“使用了但未导入/未声明”的标识符。
 *
 * 用法：
 *   node scripts/check-undeclared.mjs [目录]
 *   默认扫描 <repo>/src
 *
 * 退出码：发现未声明标识符为 1，否则为 0。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'src'));

/** ECMAScript、DOM、Web API 与 Neutralino 运行时提供的全局符号。 */
const GLOBALS = new Set(
  (
    // ECMAScript
    'globalThis Infinity NaN undefined eval isFinite isNaN parseFloat parseInt ' +
    'decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape ' +
    'Object Function Boolean Symbol Error AggregateError EvalError RangeError ' +
    'ReferenceError SyntaxError TypeError URIError Number BigInt Math Date String ' +
    'RegExp Array Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array ' +
    'Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array ' +
    'Map Set WeakMap WeakSet ArrayBuffer SharedArrayBuffer DataView Atomics JSON ' +
    'Promise Reflect Proxy Intl WeakRef FinalizationRegistry ' +
    'setTimeout clearTimeout setInterval clearInterval queueMicrotask structuredClone console ' +
    // 浏览器 / DOM
    'window self document navigator location history screen frames parent top opener closed name ' +
    'devicePixelRatio innerWidth innerHeight outerWidth outerHeight scrollX scrollY pageXOffset pageYOffset ' +
    'customElements localStorage sessionStorage indexedDB caches crypto performance fetch ' +
    'Request Response Headers FormData Blob File FileReader FileList URL URLSearchParams ' +
    'TextEncoder TextDecoder AbortController AbortSignal ' +
    'Event CustomEvent EventTarget KeyboardEvent MouseEvent PointerEvent TouchEvent DragEvent ' +
    'ClipboardEvent InputEvent CompositionEvent WheelEvent FocusEvent UIEvent ProgressEvent ' +
    'ErrorEvent MessageEvent StorageEvent PopStateEvent HashChangeEvent BeforeUnloadEvent ' +
    'PageTransitionEvent SubmitEvent AnimationEvent TransitionEvent ' +
    'HTMLElement HTMLInputElement HTMLTextAreaElement HTMLDivElement HTMLSpanElement HTMLAnchorElement ' +
    'HTMLImageElement HTMLCanvasElement HTMLTableElement HTMLTableCellElement HTMLTableRowElement ' +
    'HTMLSelectElement HTMLOptionElement HTMLButtonElement HTMLFormElement HTMLScriptElement ' +
    'HTMLLIElement HTMLUListElement HTMLOListElement HTMLBRElement HTMLParagraphElement HTMLPreElement ' +
    'HTMLHeadingElement HTMLQuoteElement HTMLHRElement HTMLTemplateElement HTMLSlotElement ' +
    'HTMLDialogElement HTMLDetailsElement HTMLSummaryElement HTMLIFrameElement HTMLVideoElement ' +
    'HTMLAudioElement HTMLSourceElement HTMLTrackElement HTMLPictureElement HTMLMetaElement ' +
    'HTMLHeadElement HTMLBodyElement HTMLLabelElement HTMLFieldSetElement HTMLLegendElement ' +
    'HTMLDataListElement HTMLOutputElement HTMLProgressElement HTMLMeterElement HTMLTimeElement ' +
    'HTMLModElement HTMLMapElement HTMLAreaElement HTMLBaseElement HTMLLinkElement HTMLStyleElement ' +
    'HTMLTitleElement HTMLUnknownElement HTMLMarqueeElement HTMLFrameSetElement HTMLFrameElement ' +
    'HTMLObjectElement HTMLEmbedElement HTMLParamElement HTMLMenuElement HTMLMenuItemElement ' +
    'HTMLDirectoryElement HTMLFontElement HTMLAppletElement HTMLBaseFontElement HTMLDListElement ' +
    'Element Node NodeList HTMLCollection DocumentFragment Document Range Selection DOMRect DOMRectReadOnly ' +
    'DOMParser XMLSerializer XMLHttpRequest MutationObserver IntersectionObserver ResizeObserver ' +
    'PerformanceObserver CSS Highlight HighlightRegistry getComputedStyle getSelection matchMedia NodeFilter ' +
    'requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback ' +
    'scroll scrollTo scrollBy alert confirm prompt open close focus blur print postMessage ' +
    'addEventListener removeEventListener dispatchEvent atob btoa createImageBitmap Image Audio Option ' +
    'Path2D CanvasRenderingContext2D ImageData OffscreenCanvas WebAssembly Notification Clipboard ' +
    'ClipboardItem DataTransfer DataTransferItem DataTransferItemList DOMException CSSStyleSheet ' +
    'StyleSheet MediaQueryList FontFace Worker SharedWorker ServiceWorker BroadcastChannel ' +
    'MessageChannel MessagePort IDBKeyRange IDBDatabase IDBTransaction IDBObjectStore IDBRequest ' +
    'IDBCursor SVGElement SVGSVGElement Text Comment ProcessingInstruction Attr NamedNodeMap ' +
    'DOMTokenList DOMImplementation XPathResult XPathEvaluator XSLTProcessor TextMetrics ' +
    // Neutralinojs
    'NL_VERSION NL_NAME NL_OS NL_PORT NL_TOKEN NL_CWD NL_PATH NL_ARGS NL_PID NL_APPID ' +
    'NL_APPVERSION NL_MODE NL_WINDOW Neutralino'
  ).split(/\s+/)
);

const SKIP_KEYS = new Set(['type', 'start', 'end', 'loc', 'range', 'raw', 'value', 'regex', 'bigint']);

class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.names = new Set();
  }
  declare(name) {
    if (name) this.names.add(name);
  }
  has(name) {
    return this.names.has(name) || (this.parent ? this.parent.has(name) : false);
  }
}

function isNode(v) {
  return v && typeof v === 'object' && typeof v.type === 'string';
}

function walkDir(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDir(full, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function declarePattern(node, scope) {
  if (!node) return;
  switch (node.type) {
    case 'Identifier':
      scope.declare(node.name);
      break;
    case 'ObjectPattern':
      for (const prop of node.properties) {
        if (prop.type === 'RestElement') declarePattern(prop.argument, scope);
        else declarePattern(prop.value, scope);
      }
      break;
    case 'ArrayPattern':
      for (const el of node.elements) declarePattern(el, scope);
      break;
    case 'AssignmentPattern':
      declarePattern(node.left, scope);
      break;
    case 'RestElement':
      declarePattern(node.argument, scope);
      break;
    default:
      break;
  }
}

function hoistStatements(statements, scope) {
  for (const stmt of statements || []) {
    if (!stmt) continue;
    switch (stmt.type) {
      case 'ImportDeclaration':
        for (const spec of stmt.specifiers) scope.declare(spec.local.name);
        break;
      case 'FunctionDeclaration':
      case 'ClassDeclaration':
        if (stmt.id) scope.declare(stmt.id.name);
        break;
      case 'VariableDeclaration':
        for (const decl of stmt.declarations) declarePattern(decl.id, scope);
        break;
      case 'ExportNamedDeclaration':
      case 'ExportDefaultDeclaration':
        if (stmt.declaration) hoistStatements([stmt.declaration], scope);
        break;
      default:
        break;
    }
  }
}

function analyzeFile(file, errors) {
  const code = fs.readFileSync(file, 'utf8');
  let ast;
  try {
    ast = acorn.parse(code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      locations: true,
    });
  } catch (err) {
    errors.push({
      file,
      line: err.loc ? err.loc.line : 0,
      column: err.loc ? err.loc.column : 0,
      name: `[parse error] ${err.message}`,
    });
    return;
  }

  const rel = path.relative(ROOT, file).replace(/\\/g, '/');

  function report(node, name) {
    errors.push({
      file: rel,
      line: node.loc ? node.loc.start.line : 0,
      column: (node.loc ? node.loc.start.column : 0) + 1,
      name,
    });
  }

  function visitStatements(list, scope) {
    for (const stmt of list || []) visit(stmt, scope);
  }

  function visit(node, scope) {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, scope);
      return;
    }
    if (!isNode(node)) return;

    switch (node.type) {
      case 'Program': {
        const s = new Scope(null);
        hoistStatements(node.body, s);
        visitStatements(node.body, s);
        return;
      }
      case 'ImportDeclaration':
        return; // 已在 hoist 阶段声明
      case 'ImportSpecifier':
      case 'ImportDefaultSpecifier':
      case 'ImportNamespaceSpecifier':
        return;
      case 'ExportAllDeclaration':
        return;
      case 'ExportNamedDeclaration': {
        if (node.declaration) {
          visit(node.declaration, scope);
        } else if (!node.source) {
          for (const spec of node.specifiers) {
            if (spec.local.type === 'Identifier' && !scope.has(spec.local.name)) {
              report(spec.local, spec.local.name);
            }
          }
        }
        return;
      }
      case 'ExportDefaultDeclaration':
        visit(node.declaration, scope);
        return;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression': {
        const fnScope = new Scope(scope);
        if (node.type === 'FunctionExpression' && node.id) fnScope.declare(node.id.name);
        for (const param of node.params) declarePattern(param, fnScope);
        if (node.body && node.body.type === 'BlockStatement') {
          hoistStatements(node.body.body, fnScope);
          visitStatements(node.body.body, fnScope);
        } else {
          visit(node.body, fnScope);
        }
        return;
      }
      case 'BlockStatement': {
        const s = new Scope(scope);
        hoistStatements(node.body, s);
        visitStatements(node.body, s);
        return;
      }
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const s = new Scope(scope);
        if (node.init) {
          if (node.init.type === 'VariableDeclaration') {
            for (const decl of node.init.declarations) declarePattern(decl.id, s);
            for (const decl of node.init.declarations) visit(decl.init, s);
          } else {
            visit(node.init, s);
          }
        }
        if (node.left && node.type !== 'ForStatement') {
          if (node.left.type === 'VariableDeclaration') {
            for (const decl of node.left.declarations) declarePattern(decl.id, s);
          } else {
            visit(node.left, s);
          }
        }
        visit(node.test, s);
        visit(node.update, s);
        visit(node.right, s);
        visit(node.body, s);
        return;
      }
      case 'CatchClause': {
        const s = new Scope(scope);
        if (node.param) declarePattern(node.param, s);
        visit(node.body, s);
        return;
      }
      case 'SwitchStatement': {
        visit(node.discriminant, scope);
        const s = new Scope(scope);
        for (const c of node.cases) hoistStatements(c.consequent, s);
        for (const c of node.cases) {
          visit(c.test, s);
          visitStatements(c.consequent, s);
        }
        return;
      }
      case 'VariableDeclaration':
        for (const decl of node.declarations) {
          visit(decl.init, scope);
          declarePattern(decl.id, scope);
        }
        return;
      case 'MemberExpression':
        visit(node.object, scope);
        if (node.computed) visit(node.property, scope);
        return;
      case 'Property':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'MethodDefinition':
      case 'PropertyDefinition':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'LabeledStatement':
        visit(node.body, scope);
        return;
      case 'BreakStatement':
      case 'ContinueStatement':
        return;
      case 'MetaProperty':
        return;
      case 'Identifier':
        if (!scope.has(node.name) && !GLOBALS.has(node.name)) {
          report(node, node.name);
        }
        return;
      default:
        for (const key of Object.keys(node)) {
          if (SKIP_KEYS.has(key)) continue;
          const value = node[key];
          if (Array.isArray(value)) {
            for (const child of value) if (isNode(child)) visit(child, scope);
          } else if (isNode(value)) {
            visit(value, scope);
          }
        }
    }
  }

  visit(ast, null);
}

const files = walkDir(ROOT).sort();
const errors = [];
for (const file of files) analyzeFile(file, errors);

if (errors.length === 0) {
  console.log(`check:undef OK — ${files.length} files, 0 undeclared identifier`);
  process.exit(0);
}

for (const e of errors) {
  console.log(`${e.file}:${e.line}:${e.column}  ${e.name}`);
}
console.error(`\ncheck:undef FAILED — ${errors.length} undeclared identifier(s) in ${files.length} files`);
process.exit(1);
