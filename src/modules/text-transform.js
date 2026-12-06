/* 文本转换纯函数：只改可见文本，保护 Markdown 语法、链接目标、行内代码、URL 与 HTML 标签。
   供 text_stylize 命令与单元测试复用，不直接操作 DOM。 */

const PROTECT_OPEN = '\uE100';
const PROTECT_CLOSE = '\uE101';
const PROTECT_BASE = 0xE200;
const PROTECT_LIMIT = 0x1000;

const SYNTAX_CHARS = new Set('*_~=#|[]\\`'.split(''));

function protectStore() {
  const items = [];
  return {
    add(value) {
      if (items.length >= PROTECT_LIMIT) return value;
      const index = items.length;
      items.push(value);
      return PROTECT_OPEN + String.fromCharCode(PROTECT_BASE + index) + PROTECT_CLOSE;
    },
    restore(text) {
      return String(text).replace(/\uE100([\uE200-\uF0FF])\uE101/g, (m, ch) => {
        const index = ch.charCodeAt(0) - PROTECT_BASE;
        return items[index] === undefined ? m : items[index];
      });
    },
  };
}

function isFenceStart(line) {
  return /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
}

function protectLine(line, store, whole) {
  if (!line) return line;
  if (whole) return store.add(line);
  if (/^\s*(`{3,}|~{3,})\s*$/.test(line)) return store.add(line);
  if (/^\s*(---|\.\.\.)\s*$/.test(line)) return store.add(line);
  // 表格分隔行整行保护，避免把 | --- | 改成全角。
  if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)) return store.add(line);

  let prefix = '';
  const pre = /^(\s*(?:#{1,6}\s|>\s?|[-*+]\s(?:\[[ xX]\]\s)?|\d+[.)]\s))/.exec(line);
  if (pre) {
    prefix = store.add(pre[1]);
    line = line.slice(pre[1].length);
  }

  let out = '';
  for (let i = 0; i < line.length; ) {
    const ch = line[i];
    if (ch === '`') {
      let run = 1;
      while (line[i + run] === '`') run++;
      const marker = '`'.repeat(run);
      const end = line.indexOf(marker, i + run);
      if (end >= 0) {
        out += store.add(line.slice(i, end + run));
        i = end + run;
        continue;
      }
      out += store.add(marker);
      i += run;
      continue;
    }
    if (ch === '<') {
      const end = line.indexOf('>', i + 1);
      if (end >= 0) {
        const value = line.slice(i, end + 1);
        // 只保护 HTML 标签/注释/autolink；普通小于号保留给全角转换。
        if (/^<\/?[A-Za-z!\/]/.test(value) || /^<https?:\/\//i.test(value)) {
          out += store.add(value);
          i = end + 1;
          continue;
        }
      }
    }
    if (ch === ']' && line[i + 1] === '(') {
      let depth = 0;
      let j = i + 1;
      for (; j < line.length; j++) {
        const c = line[j];
        if (c === '\\') { j++; continue; }
        if (c === '(') depth++;
        else if (c === ')') { depth--; if (depth === 0) { j++; break; } }
      }
      out += store.add(line.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '&') {
      const m = /^&(?:[A-Za-z][A-Za-z0-9]{1,31}|#\d{1,7}|#x[0-9A-Fa-f]{1,6});/.exec(line.slice(i));
      if (m) { out += store.add(m[0]); i += m[0].length; continue; }
    }
    if (/^https?:\/\//i.test(line.slice(i)) || /^www\./i.test(line.slice(i))) {
      let j = i;
      while (j < line.length && !/[\s<>"'）】]/.test(line[j])) j++;
      out += store.add(line.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '!' && line[i + 1] === '[') {
      out += store.add('!');
      i++;
      continue;
    }
    if (ch === '\\' && i + 1 < line.length) {
      out += store.add(line.slice(i, i + 2));
      i += 2;
      continue;
    }
    if (SYNTAX_CHARS.has(ch)) {
      out += store.add(ch);
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return prefix + out;
}

function mapVisible(text, fn) {
  const source = String(text == null ? '' : text);
  if (!source) return source;
  const store = protectStore();
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  const mapped = lines.map(line => {
    const fence = isFenceStart(line);
    if (fence) {
      const marker = fence[1];
      const closing = inFence && marker[0] === fenceChar && marker.length >= fenceLen && !fence[2].trim();
      if (!inFence) {
        inFence = true; fenceChar = marker[0]; fenceLen = marker.length;
      } else if (closing) {
        inFence = false; fenceChar = ''; fenceLen = 0;
      }
      return protectLine(line, store, true);
    }
    if (inFence) return protectLine(line, store, true);
    return protectLine(line, store, false);
  });
  return store.restore(fn(mapped.join('\n')));
}

export function toUpperText(text) {
  return mapVisible(text, value => value.toUpperCase());
}

export function toLowerText(text) {
  return mapVisible(text, value => value.toLowerCase());
}

export function toTitleText(text) {
  return mapVisible(text, value => value.replace(/(^|[\s\-_/])(\p{L})/gu, (m, lead, ch) => lead + ch.toUpperCase()));
}

// 只由 `[!-~ ]` 映射调用，输入必为可打印 ASCII。
function fullWidthChar(ch) {
  const code = ch.charCodeAt(0);
  if (code === 32) return '\u3000';
  if (code === 0x2E) return '。';
  return String.fromCharCode(code + 0xFEE0);
}

export function toFullWidthText(text) {
  return mapVisible(text, value => value.replace(/[!-~ ]/g, fullWidthChar).replace(/,/g, '，').replace(/\./g, '。').replace(/:/g, '：').replace(/;/g, '；').replace(/\?/g, '？'));
}

function halfWidthChar(ch) {
  const code = ch.charCodeAt(0);
  if (code === 0x3000) return ' ';
  if (code >= 0xFF01 && code <= 0xFF5E) return String.fromCharCode(code - 0xFEE0);
  const punctuation = { '，': ',', '。': '.', '：': ':', '；': ';', '？': '?', '！': '!', '（': '(', '）': ')', '【': '[', '】': ']', '“': '"', '”': '"', '‘': "'", '’': "'", '、': ',', '《': '<', '》': '>' };
  return punctuation[ch] || ch;
}

export function toHalfWidthText(text) {
  return mapVisible(text, value => value.replace(/[\u3000\uFF01-\uFF5E，。：；？！（）【】“”‘’、》]/g, halfWidthChar));
}

export function sortLines(text) {
  const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const trailing = source.endsWith('\n');
  const lines = source.split('\n');
  if (trailing) lines.pop();
  lines.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' }));
  return lines.join('\n') + (trailing ? '\n' : '');
}

export function uniqueLines(text) {
  const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const seen = new Set();
  const out = [];
  for (const line of source.split('\n')) {
    if (!line.trim()) { out.push(line); continue; }
    if (seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  return out.join('\n');
}

export function trimLineEnds(text) {
  return String(text == null ? '' : text).replace(/[ \t]+(?=\n|$)/g, '');
}

export const TEXT_TRANSFORMS = {
  upper: { label: '转为大写', run: toUpperText },
  lower: { label: '转为小写', run: toLowerText },
  title: { label: '单词首字母大写', run: toTitleText },
  fullWidth: { label: '转为全角', run: toFullWidthText },
  halfWidth: { label: '转为半角', run: toHalfWidthText },
  sortLines: { label: '按行排序', run: sortLines },
  uniqueLines: { label: '按行去重', run: uniqueLines },
  trimLineEnds: { label: '去除行尾空格', run: trimLineEnds },
};

export function transformText(text, mode) {
  const item = TEXT_TRANSFORMS[mode];
  if (!item) return String(text == null ? '' : text);
  return item.run(text);
}
