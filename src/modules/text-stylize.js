/* 文字样式：只生成受限的行内 span，不引入任意 CSS。
   支持的属性固定为 vertical-align / font-size / letter-spacing / color /
   background-color / font-family，值必须命中白名单格式；其余属性在解析旧 span 时丢弃。 */

const STYLE_ORDER = ['vertical-align', 'font-size', 'letter-spacing', 'color', 'background-color', 'font-family'];
const COLOR_RE = /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\)|[a-z]{3,20})$/i;
const FONT_FAMILY_RE = /^[A-Za-z0-9\u4e00-\u9fff _.,'"-]+$/;

function decodeStyleEntities(value) {
  return String(value || '')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/gi, '&');
}

function escapeStyleAttr(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

const VALIDATORS = {
  'vertical-align': v => /^(super|sub|baseline)$/i.test(v),
  'font-size': v => /^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i.test(v),
  'letter-spacing': v => /^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i.test(v),
  color: v => COLOR_RE.test(v),
  'background-color': v => COLOR_RE.test(v),
  'font-family': v => FONT_FAMILY_RE.test(v) && !/url\s*\(/i.test(v),
};

export const TEXT_STYLE_OPS = Object.freeze({
  superscript: 'superscript',
  subscript: 'subscript',
  'font-up': 'font-up',
  'font-down': 'font-down',
  'spacing-up': 'spacing-up',
  'spacing-down': 'spacing-down',
  color: 'color',
  background: 'background',
  'font-family': 'font-family',
  clear: 'clear',
});

export function parseTextStyle(style) {
  const out = {};
  decodeStyleEntities(style).split(';').forEach(part => {
    const i = part.indexOf(':');
    if (i < 0) return;
    let name = part.slice(0, i).trim().toLowerCase();
    if (name === 'background') name = 'background-color';
    const value = part.slice(i + 1).trim();
    if (!name || !value || !VALIDATORS[name] || !VALIDATORS[name](value)) return;
    out[name] = value;
  });
  return out;
}

export function formatTextStyle(style) {
  const parsed = typeof style === 'string' ? parseTextStyle(style) : style || {};
  return STYLE_ORDER
    .filter(name => parsed[name])
    .map(name => name + ':' + parsed[name])
    .join(';');
}

export function sanitizeTextStyle(style) {
  return formatTextStyle(style);
}

export function normalizeStyleValue(property, value) {
  const prop = String(property || '').toLowerCase();
  const raw = String(value == null ? '' : value).trim();
  if (!raw || !VALIDATORS[prop] || !VALIDATORS[prop](raw)) return '';
  return raw;
}

function fontDefaults(unit) {
  if (unit === '%') return { base: 100, step: 10, min: 50, max: 400, neutral: 100, digits: 0 };
  if (unit === 'px') return { base: 16, step: 1, min: 8, max: 96, neutral: 16, digits: 0 };
  if (unit === 'pt') return { base: 12, step: 1, min: 6, max: 72, neutral: 12, digits: 0 };
  return { base: 1, step: 0.1, min: 0.5, max: 4, neutral: 1, digits: 1 };
}

function adjustSize(current, op) {
  const prop = op.startsWith('font') ? 'font-size' : 'letter-spacing';
  const m = /^(-?\d+(?:\.\d+)?)(px|pt|em|rem|%)?$/i.exec(current || '');
  let unit = m && m[2] ? m[2].toLowerCase() : prop === 'font-size' ? 'em' : 'pt';
  if (prop === 'letter-spacing' && unit === '%') unit = 'pt';
  if (prop === 'font-size') {
    const cfg = fontDefaults(unit);
    let value = m ? Number(m[1]) : cfg.base;
    value += op === 'font-up' ? cfg.step : -cfg.step;
    value = Math.max(cfg.min, Math.min(cfg.max, Number(value.toFixed(cfg.digits))));
    if (value === cfg.neutral) return '';
    return value + unit;
  }
  let value = m ? Number(m[1]) : 0;
  value += op === 'spacing-up' ? 1 : -1;
  value = Math.max(-5, Math.min(20, Math.round(value)));
  if (value === 0) return '';
  return value + unit;
}

export function applyTextStyle(style, op, value) {
  const parsed = parseTextStyle(style);
  if (!op || op === 'clear') return '';
  if (op === 'superscript' || op === 'subscript') {
    const next = op === 'superscript' ? 'super' : 'sub';
    if (String(parsed['vertical-align']).toLowerCase() === next) delete parsed['vertical-align'];
    else parsed['vertical-align'] = next;
    return formatTextStyle(parsed);
  }
  if (op === 'font-up' || op === 'font-down') {
    const next = adjustSize(parsed['font-size'], op);
    if (next) parsed['font-size'] = next;
    else delete parsed['font-size'];
    return formatTextStyle(parsed);
  }
  if (op === 'spacing-up' || op === 'spacing-down') {
    const next = adjustSize(parsed['letter-spacing'], op);
    if (next) parsed['letter-spacing'] = next;
    else delete parsed['letter-spacing'];
    return formatTextStyle(parsed);
  }
  if (op === 'color' || op === 'background' || op === 'font-family') {
    const prop = op === 'background' ? 'background-color' : op;
    const next = normalizeStyleValue(prop, value);
    if (!next) return formatTextStyle(parsed);
    if (String(parsed[prop] || '').toLowerCase() === next.toLowerCase()) delete parsed[prop];
    else parsed[prop] = next;
    return formatTextStyle(parsed);
  }
  return formatTextStyle(parsed);
}

export function clearStyledMarkdown(text) {
  return String(text || '').replace(/<span\s+style="[^"]*"\s*>([\s\S]*?)<\/span>/gi, '$1');
}

/**
 * 在 Markdown 源码的 [start,end) 上应用文字样式。
 * 完整选中一个生成出来的 span 时改为更新/移除该 span，避免重复嵌套。
 */
export function stylizeInlineMarkdown(markdown, start, end, op, value) {
  const src = String(markdown || '');
  const s = Math.max(0, Math.min(src.length, Number(start) || 0));
  const e = Math.max(s, Math.min(src.length, Number(end) || 0));
  if (s === e) return { text: src, start: s, end: e, changed: false };
  const selected = src.slice(s, e);
  if (op === 'clear') {
    const cleared = clearStyledMarkdown(selected);
    if (cleared === selected) return { text: src, start: s, end: e, changed: false };
    return { text: src.slice(0, s) + cleared + src.slice(e), start: s, end: s + cleared.length, changed: true };
  }
  const span = /^<span\s+style="([^"]*)"\s*>([\s\S]*)<\/span>$/i.exec(selected);
  if (span) {
    const style = applyTextStyle(span[1], op, value);
    const inner = span[2];
    const next = style ? '<span style="' + escapeStyleAttr(style) + '">' + inner + '</span>' : inner;
    if (next === selected) return { text: src, start: s, end: e, changed: false };
    return { text: src.slice(0, s) + next + src.slice(e), start: s, end: s + next.length, changed: true };
  }
  const style = applyTextStyle('', op, value);
  if (!style) return { text: src, start: s, end: e, changed: false };
  const prefix = '<span style="' + escapeStyleAttr(style) + '">';
  const suffix = '</span>';
  const next = prefix + selected + suffix;
  return { text: src.slice(0, s) + next + src.slice(e), start: s, end: s + next.length, changed: true };
}

export function textStyleLabel(op) {
  return {
    superscript: '上标',
    subscript: '下标',
    'font-up': '增大字号',
    'font-down': '减小字号',
    'spacing-up': '增大字距',
    'spacing-down': '减小字距',
    color: '文字颜色',
    background: '背景色',
    'font-family': '字体族',
    clear: '清除文字样式',
  }[op] || '文字样式';
}
