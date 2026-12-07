/* 快速修改：对 Markdown 源码做可预测的批量/块级变换。
   这里只处理结构，不碰渲染 DOM；调用方决定写回源码还是重载文档。 */

function splitSource(md) {
  const src = String(md == null ? '' : md);
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const trailing = src.endsWith('\n');
  const lines = src.split(/\r?\n/);
  if (trailing) lines.pop();
  return { lines, eol, trailing };
}
function joinSource(parts) {
  return parts.lines.join(parts.eol) + (parts.trailing && parts.lines.length ? parts.eol : '');
}
function fenceInfo(line, state) {
  const m = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
  if (!state) {
    if (!m) return null;
    return { char: m[2][0], len: m[2].length, info: m[3].trim(), rest: m[3].trim() };
  }
  if (!m) return null;
  if (m[2][0] !== state.char || m[2].length < state.len) return null;
  if (m[3].trim() !== '') return null;
  return { close: true };
}
function validLang(lang) {
  return !lang || /^[A-Za-z0-9_+.#-]+$/.test(lang);
}
function firstToken(info) {
  return String(info || '').trim().split(/\s+/)[0] || '';
}

export function lineIndexAt(md, offset) {
  const src = String(md || '');
  const pos = Math.max(0, Math.min(src.length, Number(offset) || 0));
  let line = 0;
  for (let i = 0; i < pos; i++) if (src.charCodeAt(i) === 10) line++;
  return line;
}
export function lineRangeAt(md, start, end) {
  return [lineIndexAt(md, start), lineIndexAt(md, end)];
}

/** delta<0 提升标题（H2→H1），delta>0 降低标题；H6 再降低变为正文。 */
export function changeHeadingLevels(md, delta, range) {
  if (!delta) return String(md || '');
  const parts = splitSource(md);
  let fence = null;
  let changed = false;
  const [from, to] = Array.isArray(range) ? range : [0, parts.lines.length - 1];
  parts.lines = parts.lines.map((line, index) => {
    const f = fenceInfo(line, fence);
    if (f && !fence) { fence = f; return line; }
    if (f && f.close) { fence = null; return line; }
    if (fence || index < from || index > to) return line;
    const m = /^(#{1,6})([ \t]+)(.*)$/.exec(line);
    if (!m) return line;
    const level = m[1].length;
    const next = Math.max(1, Math.min(6, level + delta));
    let out;
    if (delta > 0 && level === 6) out = m[3];
    else out = '#'.repeat(next) + ' ' + m[3];
    if (out !== line) changed = true;
    return out;
  });
  return changed ? joinSource(parts) : String(md || '');
}

/** 仅给没有语言标记的围栏补语言。 */
export function addFenceLanguage(md, target) {
  if (!target || !validLang(target)) return String(md || '');
  const parts = splitSource(md);
  let fence = null;
  let changed = false;
  parts.lines = parts.lines.map(line => {
    if (fence) {
      const f = fenceInfo(line, fence);
      if (f && f.close) fence = null;
      return line;
    }
    const m = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) return line;
    const info = m[3].trim();
    fence = { char: m[2][0], len: m[2].length, info };
    if (info) return line;
    changed = true;
    return m[1] + m[2] + ' ' + target;
  });
  return changed ? joinSource(parts) : String(md || '');
}

/** 把指定语言的围栏替换为目标语言；source 为空时等同补全空语言。 */
export function replaceFenceLanguage(md, source, target) {
  if (!target || !validLang(target)) return String(md || '');
  const srcLang = String(source || '').trim();
  if (!srcLang) return addFenceLanguage(md, target);
  const parts = splitSource(md);
  let fence = null;
  let changed = false;
  parts.lines = parts.lines.map(line => {
    if (fence) {
      const f = fenceInfo(line, fence);
      if (f && f.close) fence = null;
      return line;
    }
    const m = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) return line;
    const raw = m[3];
    const info = raw.trim();
    fence = { char: m[2][0], len: m[2].length, info };
    if (firstToken(info) !== srcLang) return line;
    const lead = /^\s*/.exec(raw)[0];
    const rest = info.slice(firstToken(info).length);
    changed = true;
    return m[1] + m[2] + lead + target + rest;
  });
  return changed ? joinSource(parts) : String(md || '');
}

/** 只解包当前块最外层：引用、列表/任务列表、标题。 */
export function unwrapBlockMarkdown(src) {
  const parts = splitSource(src);
  const nonEmpty = parts.lines.filter(line => line.trim());
  if (!nonEmpty.length) return String(src || '');
  if (nonEmpty.every(line => /^\s*>/.test(line))) {
    parts.lines = parts.lines.map(line => line.replace(/^(\s*)>\s?/, '$1'));
    return joinSource(parts);
  }
  const first = parts.lines.findIndex(line => line.trim());
  const line = parts.lines[first];
  const heading = /^(#{1,6})[ \t]+(.*)$/.exec(line);
  if (heading) {
    parts.lines[first] = heading[2];
    return joinSource(parts);
  }
  const list = /^(\s*)(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?(.*)$/.exec(line);
  if (list) {
    parts.lines[first] = list[2];
    for (let i = first + 1; i < parts.lines.length; i++) {
      if (!parts.lines[i].trim()) continue;
      parts.lines[i] = parts.lines[i].replace(/^\s{2}/, '');
    }
    return joinSource(parts);
  }
  return String(src || '');
}

function cleanHeading(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

export function headingPathAt(md, offset, filename = 'untitled.md') {
  const parts = splitSource(md);
  const current = lineIndexAt(md, offset);
  const stack = [];
  let fence = null;
  for (let i = 0; i <= current && i < parts.lines.length; i++) {
    const line = parts.lines[i];
    const f = fenceInfo(line, fence);
    if (f && !fence) { fence = f; continue; }
    if (f && f.close) { fence = null; continue; }
    if (fence) continue;
    const m = /^(#{1,6})[ \t]+(.*)$/.exec(line);
    if (!m) continue;
    const level = m[1].length;
    stack.length = Math.min(stack.length, level - 1);
    stack[level - 1] = cleanHeading(m[2]);
  }
  const base = String(filename || 'untitled.md').split('/').pop();
  const headings = stack.filter(Boolean);
  return [base].concat(headings).join(' > ');
}

export function headingCount(md) {
  const parts = splitSource(md);
  let fence = null;
  let count = 0;
  parts.lines.forEach(line => {
    const f = fenceInfo(line, fence);
    if (f && !fence) { fence = f; return; }
    if (f && f.close) { fence = null; return; }
    if (!fence && /^(#{1,6})[ \t]+/.test(line)) count++;
  });
  return count;
}

/** 统一换行符：mode 为 'lf' 或 'crlf'，保留末尾换行语义。 */
export function convertLineEndings(md, mode = 'lf') {
  const src = String(md == null ? '' : md);
  const target = String(mode).toLowerCase() === 'crlf' ? '\r\n' : '\n';
  return src.replace(/\r\n|\r|\n/g, target);
}

export function lineEndingName(md) {
  const src = String(md || '');
  if (src.includes('\r\n')) return 'CRLF';
  if (src.includes('\n')) return 'LF';
  return 'NONE';
}

/** 跳过行内代码与转义括号，逐个返回 [^id] 引用。 */
function eachFootnoteRef(line, cb) {
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let n = 0;
      while (line[i + n] === '`') n++;
      const marker = '`'.repeat(n);
      const end = line.indexOf(marker, i + n);
      if (end < 0) return;
      i = end + n;
      continue;
    }
    if (line[i] === '[' && line[i + 1] === '^' && line[i - 1] !== '\\') {
      const close = line.indexOf(']', i + 2);
      const id = close > i + 2 ? line.slice(i + 2, close) : '';
      if (id && !/\s/.test(id)) {
        cb(id, i, close + 1);
        i = close + 1;
        continue;
      }
    }
    i++;
  }
}

function replaceFootnoteRefs(line, mapping) {
  let out = '';
  let last = 0;
  eachFootnoteRef(line, (id, start, end) => {
    const next = mapping.get(id);
    if (!next) return;
    out += line.slice(last, start) + '[^' + next + ']';
    last = end;
  });
  return out + line.slice(last);
}

/**
 * 按首次引用顺序给脚注重编号；未被引用的定义排在已引用定义之后。
 * 定义块按新编号重排到最后一个定义位置（通常位于文末），正文中的引用同步替换。
 */
export function renumberFootnotes(md) {
  const src = String(md == null ? '' : md);
  const parts = splitSource(src);
  let fence = null;
  const defs = [];
  const refs = [];
  parts.lines.forEach((line, index) => {
    const f = fenceInfo(line, fence);
    if (f && !fence) { fence = f; return; }
    if (f && f.close) { fence = null; return; }
    if (fence) return;
    const def = /^(\s*)\[\^([^\]\s]+)\]:[ \t]?(.*)$/.exec(line);
    if (def) {
      defs.push({ index, indent: def[1], id: def[2], body: def[3] });
      return;
    }
    eachFootnoteRef(line, id => refs.push(id));
  });
  if (!defs.length && !refs.length) return src;
  const mapping = new Map();
  refs.forEach(id => { if (!mapping.has(id)) mapping.set(id, String(mapping.size + 1)); });
  defs.forEach(def => { if (!mapping.has(def.id)) mapping.set(def.id, String(mapping.size + 1)); });

  const orderedDefs = defs.slice().sort((a, b) => Number(mapping.get(a.id)) - Number(mapping.get(b.id)));
  const defIndexes = new Set(defs.map(def => def.index));
  const insertDefIndex = defs.length ? Math.max(...defIndexes) : -1;
  const labelChanged = defs.some(def => mapping.get(def.id) !== def.id);
  const orderChanged = orderedDefs.some((def, i) => def.index !== defs[i].index);
  let changed = labelChanged || orderChanged;
  let replaceFence = null;
  const lines = [];
  const pushLine = line => {
    // 定义块搬走后可能留下连续空行；折叠为单个空行，避免把正文切成多段。
    if (defs.length && line === '' && lines[lines.length - 1] === '') return;
    lines.push(line);
  };
  parts.lines.forEach((line, index) => {
    if (index === insertDefIndex) {
      orderedDefs.forEach(def => {
        lines.push(def.indent + '[^' + (mapping.get(def.id) || def.id) + ']: ' + def.body);
      });
    }
    if (defIndexes.has(index)) return;
    const f = fenceInfo(line, replaceFence);
    if (f && !replaceFence) { replaceFence = f; pushLine(line); return; }
    if (f && f.close) { replaceFence = null; pushLine(line); return; }
    if (replaceFence) { pushLine(line); return; }
    const next = replaceFootnoteRefs(line, mapping);
    if (next !== line) changed = true;
    pushLine(next);
  });
  return changed ? joinSource(Object.assign({}, parts, { lines })) : src;
}