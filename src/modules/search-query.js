/* 多关键词搜索的纯函数层：解析引号短语、AND 匹配、命中高亮与预览。
   不依赖 DOM，便于单元测试；工作区搜索和后续多文件搜索共用。 */

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseSearchTerms(query) {
  const source = String(query == null ? '' : query).trim();
  if (!source) return [];
  const terms = [];
  let i = 0;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) i++;
    if (i >= source.length) break;
    const quote = source[i];
    if (quote === '"' || quote === "'") {
      i++;
      let buffer = '';
      while (i < source.length) {
        if (source[i] === '\\' && i + 1 < source.length) {
          buffer += source[i + 1];
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i++;
          break;
        }
        buffer += source[i++];
      }
      if (buffer.trim()) terms.push(buffer.trim());
    } else {
      const start = i;
      while (i < source.length && !/\s/.test(source[i])) i++;
      const token = source.slice(start, i).trim();
      if (token) terms.push(token);
    }
  }
  const seen = new Set();
  return terms.filter((term) => {
    const key = term.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function matchAllTerms(text, terms, caseSensitive = false) {
  if (!terms || !terms.length) return true;
  const haystack = caseSensitive ? String(text == null ? '' : text) : String(text == null ? '' : text).toLowerCase();
  return terms.every((term) => {
    const needle = caseSensitive ? term : term.toLowerCase();
    return haystack.includes(needle);
  });
}

export function findFirstTermIndex(text, terms, caseSensitive = false) {
  if (!terms || !terms.length) return -1;
  const raw = String(text == null ? '' : text);
  const haystack = caseSensitive ? raw : raw.toLowerCase();
  let best = -1;
  for (const term of terms) {
    const needle = caseSensitive ? term : term.toLowerCase();
    const at = haystack.indexOf(needle);
    if (at >= 0 && (best < 0 || at < best)) best = at;
  }
  return best;
}

function matchRanges(text, terms, caseSensitive) {
  const raw = String(text == null ? '' : text);
  const haystack = caseSensitive ? raw : raw.toLowerCase();
  const ranges = [];
  for (const term of terms || []) {
    const needle = caseSensitive ? term : term.toLowerCase();
    if (!needle) continue;
    let at = haystack.indexOf(needle);
    while (at >= 0) {
      ranges.push([at, at + needle.length]);
      at = haystack.indexOf(needle, at + Math.max(1, needle.length));
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return { raw, ranges: merged };
}

export function highlightSearchTerms(text, terms, caseSensitive = false) {
  const { raw, ranges } = matchRanges(text, terms, caseSensitive);
  if (!ranges.length) return escapeHtml(raw);
  let out = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    out += escapeHtml(raw.slice(cursor, start));
    out += '<mark>' + escapeHtml(raw.slice(start, end)) + '</mark>';
    cursor = end;
  }
  out += escapeHtml(raw.slice(cursor));
  return out;
}

export function previewSearchText(text, terms, caseSensitive = false, before = 45, after = 90) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ');
  const index = findFirstTermIndex(raw, terms, caseSensitive);
  if (index < 0) {
    const plain = raw.slice(0, before + after);
    return { text: plain, html: escapeHtml(plain), index: -1 };
  }
  const start = Math.max(0, index - before);
  const end = Math.min(raw.length, index + after);
  const slice = raw.slice(start, end);
  return {
    text: (start > 0 ? '…' : '') + slice + (end < raw.length ? '…' : ''),
    html: (start > 0 ? '…' : '') + highlightSearchTerms(slice, terms, caseSensitive) + (end < raw.length ? '…' : ''),
    index,
  };
}
