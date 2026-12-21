/* 共享 SVG 纯函数：XML 转义、字符宽度、文本宽度与按宽度截断。
   宽度规则默认包含全角字符区间；既有组件可通过 widePattern 保留自身历史规则。 */

export const WIDE_CHAR = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;
export const BASIC_WIDE_CHAR = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/;

export function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function charWidth(ch, fontSize = 12, widePattern = WIDE_CHAR) {
  return (widePattern.test(ch) ? 13 : 7.2) * (fontSize / 12);
}

export function textWidth(text, fontSize = 12, widePattern = WIDE_CHAR) {
  let width = 0;
  for (const ch of Array.from(String(text == null ? '' : text))) {
    width += charWidth(ch, fontSize, widePattern);
  }
  return width;
}

/**
 * 按最大像素宽度截断并追加省略号。
 * reserveEllipsis 为 true 时（svg-utils 历史行为）先扣除省略号宽度，保证结果不超过 maxWidth；
 * 为 false 时（markmap/wavedrom 历史行为）按 maxWidth 逐字符截断，超出后追加省略号。
 */
export function truncateText(text, maxWidth, fontSize = 12, options = {}) {
  const widePattern = options.widePattern || WIDE_CHAR;
  const reserveEllipsis = options.reserveEllipsis !== false;
  const source = String(text == null ? '' : text);
  if (reserveEllipsis && textWidth(source, fontSize, widePattern) <= maxWidth) return source;
  const chars = Array.from(source);
  const budget = reserveEllipsis ? maxWidth - textWidth('…', fontSize, widePattern) : maxWidth;
  let out = '';
  let used = 0;
  let cut = false;
  for (const ch of chars) {
    const width = charWidth(ch, fontSize, widePattern);
    if (used + width > budget) {
      cut = true;
      break;
    }
    out += ch;
    used += width;
  }
  if (!cut && !reserveEllipsis) return out;
  return (out || chars[0] || '') + '…';
}