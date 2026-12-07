/* 内置 SVG 组件的共享工具：转义、按像素截断、刻度、颜色和紧凑数字。
   这些函数不碰 DOM，便于单元测试，也避免图表/函数图各写一份近似逻辑。 */

const WIDE_CHAR = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

export function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function textWidth(text, fontSize = 12) {
  const scale = fontSize / 12;
  let width = 0;
  for (const ch of Array.from(String(text == null ? '' : text))) {
    width += (WIDE_CHAR.test(ch) ? 13 : 7.2) * scale;
  }
  return width;
}

export function truncateText(text, maxWidth, fontSize = 12) {
  const source = String(text == null ? '' : text);
  if (textWidth(source, fontSize) <= maxWidth) return source;
  const chars = Array.from(source);
  const scale = fontSize / 12;
  let out = '';
  let used = 0;
  for (const ch of chars) {
    const width = (WIDE_CHAR.test(ch) ? 13 : 7.2) * scale;
    if (used + width > maxWidth - textWidth('…', fontSize)) break;
    out += ch;
    used += width;
  }
  return (out || chars[0] || '') + '…';
}

/**
 * 生成“好看”的坐标轴刻度。
 * @param {number} min
 * @param {number} max
 * @param {number} [count=5]
 * @param {boolean} [includeZero=false]
 */
export function niceScale(min, max, count = 5, includeZero = false) {
  let low = Number(min);
  let high = Number(max);
  if (!Number.isFinite(low) || !Number.isFinite(high)) throw new Error('坐标轴范围必须是有限数字');
  if (low > high) [low, high] = [high, low];
  if (includeZero) {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  if (low === high) {
    const pad = Math.abs(low) || 1;
    low -= pad;
    high += pad;
  }
  const rawStep = (high - low) / Math.max(1, count);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const niceMin = Math.floor(low / step) * step;
  const niceMax = Math.ceil(high / step) * step;
  const ticks = [];
  const limit = Math.round((niceMax - niceMin) / step);
  for (let i = 0; i <= limit; i++) ticks.push(round(niceMin + i * step));
  return { min: round(niceMin), max: round(niceMax), step: round(step), ticks };
}

function round(value) {
  return Math.round(value * 1e10) / 1e10;
}

export function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  const abs = Math.abs(number);
  if (abs >= 1e9) return trim(number / 1e9) + 'B';
  if (abs >= 1e6) return trim(number / 1e6) + 'M';
  if (abs >= 1e4) return trim(number / 1e3) + 'k';
  if (abs >= 100) return String(Math.round(number));
  if (Number.isInteger(number)) return String(number);
  return trim(number);
}

function trim(value) {
  return String(Number(value.toFixed(2)));
}

const LIGHT_COLORS = ['#0969da', '#1a7f37', '#bc4c00', '#cf222e', '#8250df', '#0a7ea4', '#9a6700', '#57606a'];
const DARK_COLORS = ['#58a6ff', '#3fb950', '#f0883e', '#ff7b72', '#bc8cff', '#39c5cf', '#d29922', '#8b949e'];

export function seriesColor(index, theme = '') {
  const colors = String(theme || '').includes('dark') ? DARK_COLORS : LIGHT_COLORS;
  return colors[Math.abs(Number(index) || 0) % colors.length];
}

export function withAlpha(hex, alpha) {
  const value = String(hex || '');
  const match = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return value;
  const raw = match[1].length === 3
    ? match[1].split('').map(ch => ch + ch).join('')
    : match[1];
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

/**
 * 把图例项排成若干行，返回每行总宽，便于组件决定绘图区顶部位置。
 * @param {Array<{label:string,color:string}>} items
 * @param {number} maxWidth
 */
export function layoutLegend(items, maxWidth) {
  const rows = [];
  let row = [];
  let cursor = 0;
  const limit = Math.max(80, Number(maxWidth) || 80);
  for (const item of items || []) {
    const label = truncateText(item.label, Math.max(40, limit - 30), 11);
    const width = 20 + textWidth(label, 11);
    if (row.length && cursor + width > limit) {
      rows.push({ items: row, width: cursor });
      row = [];
      cursor = 0;
    }
    row.push({ label, color: item.color, width });
    cursor += width;
  }
  if (row.length) rows.push({ items: row, width: cursor });
  return { rows, height: rows.length * 18 };
}
