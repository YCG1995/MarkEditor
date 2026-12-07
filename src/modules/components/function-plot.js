/* 内置函数图围栏渲染器：安全解析常见数学表达式，纯 SVG 绘制函数曲线。
   支持多函数、x/y 定义域、网格、图例、标题和暗色主题；不使用 eval / new Function。 */

import {
  escapeXml, truncateText, niceScale, formatNumber, seriesColor, layoutLegend,
} from './svg-utils.js';

const FUNCTIONS = {
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  asin: { arity: 1, fn: Math.asin },
  acos: { arity: 1, fn: Math.acos },
  atan: { arity: 1, fn: Math.atan },
  atan2: { arity: 2, fn: Math.atan2 },
  sqrt: { arity: 1, fn: Math.sqrt },
  abs: { arity: 1, fn: Math.abs },
  log: { arity: 1, fn: Math.log },
  ln: { arity: 1, fn: Math.log },
  log10: { arity: 1, fn: Math.log10 },
  exp: { arity: 1, fn: Math.exp },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  sign: { arity: 1, fn: Math.sign },
  pow: { arity: 2, fn: Math.pow },
  min: { arity: 2, fn: Math.min },
  max: { arity: 2, fn: Math.max },
};
const CONSTANTS = { pi: Math.PI, 'π': Math.PI, e: Math.E, tau: Math.PI * 2 };
const COLOR_RE = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i;
const LIGHT = { bg: '#ffffff', fg: '#24292f', muted: '#57606a', grid: '#d0d7de', axis: '#8c959f' };
const DARK = { bg: '#0d1117', fg: '#c9d1d9', muted: '#8b949e', grid: '#30363d', axis: '#6e7681' };
let seq = 0;

function fail(message) {
  throw new Error('function_plot：' + message);
}

function tokenize(source) {
  const tokens = [];
  const text = String(source == null ? '' : source);
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '*' && text[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^', pos: i });
      i += 2;
      continue;
    }
    if (ch >= '0' && ch <= '9' || ch === '.') {
      const match = text.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i);
      if (!match) fail('数字格式错误（位置 ' + (i + 1) + '）');
      tokens.push({ type: 'number', value: Number(match[0]), pos: i });
      i += match[0].length;
      continue;
    }
    if (/[a-zπ]/i.test(ch)) {
      const start = i;
      while (i < text.length && /[a-z0-9_π]/i.test(text[i])) i++;
      tokens.push({ type: 'ident', value: text.slice(start, i).toLowerCase(), pos: start });
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ type: 'op', value: ch, pos: i });
      i++;
      continue;
    }
    fail('无法识别的字符 “' + ch + '”（位置 ' + (i + 1) + '）');
  }
  return tokens;
}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.index = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.index + offset] || null;
  }

  next() {
    const token = this.tokens[this.index];
    this.index++;
    return token || null;
  }

  error(message) {
    const token = this.peek();
    fail(message + (token ? '（位置 ' + (token.pos + 1) + '）' : ''));
  }

  parse() {
    if (!this.tokens.length) fail('表达式为空');
    const node = this.expression();
    if (this.peek()) this.error('多余的符号 “' + this.peek().value + '”');
    return node;
  }

  expression() {
    let node = this.term();
    while (this.peek() && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      node = { type: 'binary', op, left: node, right: this.term() };
    }
    return node;
  }

  term() {
    let node = this.unary();
    while (this.peek()) {
      const token = this.peek();
      if (token.value === '*' || token.value === '/') {
        this.next();
        node = { type: 'binary', op: token.value, left: node, right: this.unary() };
        continue;
      }
      if (token.type === 'number' || token.type === 'ident' || token.value === '(') {
        node = { type: 'binary', op: '*', left: node, right: this.unary() };
        continue;
      }
      break;
    }
    return node;
  }

  unary() {
    const token = this.peek();
    if (token && token.value === '+') { this.next(); return this.unary(); }
    if (token && token.value === '-') {
      this.next();
      return { type: 'unary', op: '-', value: this.unary() };
    }
    return this.power();
  }

  power() {
    let node = this.primary();
    if (this.peek() && this.peek().value === '^') {
      this.next();
      node = { type: 'binary', op: '^', left: node, right: this.unary() };
    }
    return node;
  }

  primary() {
    const token = this.next();
    if (!token) this.error('表达式不完整');
    if (token.type === 'number') return { type: 'number', value: token.value };
    if (token.type === 'ident') {
      const name = token.value;
      const spec = FUNCTIONS[name];
      if (spec && this.peek() && this.peek().value === '(') {
        this.next();
        const args = [];
        if (!this.peek() || this.peek().value !== ')') {
          args.push(this.expression());
          while (this.peek() && this.peek().value === ',') {
            this.next();
            args.push(this.expression());
          }
        }
        if (!this.peek() || this.peek().value !== ')') this.error('函数 ' + name + ' 缺少右括号');
        this.next();
        if (args.length !== spec.arity) {
          fail('函数 ' + name + ' 需要 ' + spec.arity + ' 个参数，实际 ' + args.length + ' 个');
        }
        return { type: 'call', name, args };
      }
      if (name === 'x') return { type: 'variable' };
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return { type: 'number', value: CONSTANTS[name] };
      }
      if (spec) fail('函数 ' + name + ' 需要括号参数');
      fail('未知标识符 “' + name + '”');
    }
    if (token.value === '(') {
      const node = this.expression();
      if (!this.peek() || this.peek().value !== ')') this.error('缺少右括号');
      this.next();
      return node;
    }
    this.error('意外的符号 “' + token.value + '”');
    return null;
  }
}

function evaluate(node, x) {
  if (node.type === 'number') return node.value;
  if (node.type === 'variable') return x;
  if (node.type === 'unary') return -evaluate(node.value, x);
  if (node.type === 'binary') {
    const left = evaluate(node.left, x);
    const right = evaluate(node.right, x);
    if (node.op === '+') return left + right;
    if (node.op === '-') return left - right;
    if (node.op === '*') return left * right;
    if (node.op === '/') return left / right;
    return Math.pow(left, right);
  }
  const args = node.args.map(arg => evaluate(arg, x));
  return FUNCTIONS[node.name].fn.apply(null, args);
}

/**
 * 编译数学表达式为 (x)=>number，不使用 eval。
 * @param {string} source
 */
export function compileExpression(source) {
  const ast = new Parser(tokenize(source)).parse();
  return x => evaluate(ast, x);
}

function readDomain(value, fallback, label) {
  if (value == null) return fallback;
  if (!Array.isArray(value) || value.length !== 2) fail(label + ' 必须是 [min,max]');
  const min = Number(value[0]);
  const max = Number(value[1]);
  if (!Number.isFinite(min) || !Number.isFinite(max)) fail(label + ' 必须是有限数字');
  if (min >= max) fail(label + ' 必须满足 min < max');
  return [min, max];
}

function readClamp(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

function readColor(value) {
  const text = String(value == null ? '' : value).trim();
  return COLOR_RE.test(text) ? text : '';
}

function axisLabel(axis) {
  return axis && typeof axis === 'object' && axis.label != null ? String(axis.label) : '';
}

function readTitle(value) {
  if (typeof value.title === 'string') return value.title;
  if (value.title && typeof value.title === 'object' && value.title.text != null) {
    return String(value.title.text);
  }
  return '';
}

/**
 * 解析 function-plot 风格 JSON。
 * 支持 {data:[{fn,label,color}]}，也支持直接传一个 {fn} 对象。
 * @param {string} src
 */
export function parseFunctionPlot(src) {
  let value;
  try {
    value = JSON.parse(String(src == null ? '' : src));
  } catch (error) {
    fail('JSON 解析失败：' + (error && error.message || error));
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('配置必须是对象');
  let data = value.data;
  if (!Array.isArray(data)) {
    if (typeof value.fn === 'string') data = [value];
    else fail('data 必须是数组');
  }
  if (!data.length) fail('data 必须是非空数组');
  const functions = data.map((item, index) => {
    const spec = typeof item === 'string' ? { fn: item } : item;
    if (!spec || typeof spec !== 'object' || typeof spec.fn !== 'string' || !spec.fn.trim()) {
      fail('data[' + index + '].fn 必须是非空字符串');
    }
    const fn = spec.fn.trim();
    return {
      fn,
      label: String(spec.label == null ? fn : spec.label),
      color: readColor(spec.color),
      compiled: compileExpression(fn),
    };
  });
  const xAxis = value.xAxis && typeof value.xAxis === 'object' ? value.xAxis : {};
  const yAxis = value.yAxis && typeof value.yAxis === 'object' ? value.yAxis : {};
  return {
    functions,
    xDomain: readDomain(xAxis.domain, [-5, 5], 'xAxis.domain'),
    yDomain: yAxis.domain == null ? null : readDomain(yAxis.domain, null, 'yAxis.domain'),
    samples: readClamp(value.samples, 400, 50, 2000),
    title: readTitle(value),
    xLabel: axisLabel(xAxis),
    yLabel: axisLabel(yAxis),
    grid: value.grid !== false,
    width: readClamp(value.width, 640, 320, 1000),
    height: readClamp(value.height, 360, 220, 600),
  };
}

function quantile(sorted, ratio) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)));
  return sorted[index];
}

/**
 * 采样并计算自动 y 轴范围。返回 series 中的 null 表示该点无定义。
 * @param {ReturnType<typeof parseFunctionPlot>} model
 */
export function sampleFunctionPlot(model) {
  const [xMin, xMax] = model.xDomain;
  const count = Math.max(2, model.samples);
  const series = model.functions.map(item => {
    const points = [];
    for (let i = 0; i < count; i++) {
      const x = xMin + ((xMax - xMin) * i) / (count - 1);
      let y;
      try {
        y = item.compiled(x);
      } catch (error) {
        y = NaN;
      }
      points.push(Number.isFinite(y) ? { x, y } : null);
    }
    return points;
  });
  const finite = [];
  for (const points of series) {
    for (const point of points) if (point) finite.push(point.y);
  }
  if (!finite.length) fail('没有可绘制的数值');
  let scale;
  if (model.yDomain) {
    scale = niceScale(model.yDomain[0], model.yDomain[1], 5, false);
  } else {
    finite.sort((a, b) => a - b);
    let low = quantile(finite, 0.02);
    let high = quantile(finite, 0.98);
    if (low === high) {
      const pad = Math.abs(low) || 1;
      low -= pad;
      high += pad;
    }
    const pad = (high - low) * 0.08;
    const rawLow = low;
    low -= pad;
    high += pad;
    if (rawLow >= 0 && rawLow < (high - low) * 0.15) low = 0;
    scale = niceScale(low, high, 5, false);
  }
  return { series, scale };
}

function legendMarkup(legend, startY, color) {
  return legend.rows.map((row, rowIndex) => {
    let x = 18;
    const y = startY + rowIndex * 18;
    return row.items.map(item => {
      const markup = '<g class="me-function-legend-item">' +
        '<path d="M' + x + ' ' + (y + 8) + ' L' + (x + 12) + ' ' + (y + 8) + '" stroke="' +
        escapeXml(item.color) + '" stroke-width="2.4"/>' +
        '<text x="' + (x + 17) + '" y="' + (y + 11) + '" fill="' + color.fg +
        '" font-size="11" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
        escapeXml(item.label) + '</text></g>';
      x += item.width;
      return markup;
    }).join('');
  }).join('');
}

function pathFor(points, xFor, yFor, plotH) {
  let path = '';
  let open = false;
  let previous = null;
  for (const point of points) {
    if (!point || point.y < yFor.domainMin || point.y > yFor.domainMax) {
      open = false;
      previous = null;
      continue;
    }
    const x = xFor(point.x);
    const y = yFor(point.y);
    if (previous && Math.abs(y - previous) > plotH * 1.5) {
      path += ' M' + x + ' ' + y;
      previous = y;
      open = true;
      continue;
    }
    path += (open ? ' L' : ' M') + x + ' ' + y;
    open = true;
    previous = y;
  }
  return path.trim();
}

/**
 * 生成可直接放进 .fence-output 的 HTML。
 * @param {string} src
 * @param {{theme?:string}} [options]
 */
export function functionPlotHtml(src, options = {}) {
  const model = parseFunctionPlot(src);
  const dark = String(options.theme || '').includes('dark');
  const color = dark ? DARK : LIGHT;
  const sampled = sampleFunctionPlot(model);
  const items = model.functions.map((item, index) => ({
    label: item.label,
    color: item.color || seriesColor(index, options.theme || ''),
  }));
  const legend = layoutLegend(items, model.width - 36);
  const titleH = model.title ? 24 : 0;
  const legendH = legend.height ? legend.height + 6 : 0;
  const top = 14 + titleH + legendH;
  const left = 58;
  const right = 20;
  const bottom = 48;
  const plotLeft = left;
  const plotTop = top;
  const plotW = Math.max(100, model.width - left - right);
  const plotH = Math.max(80, model.height - top - bottom);
  const height = Math.max(model.height, plotTop + plotH + bottom);
  const { scale } = sampled;
  const xMin = model.xDomain[0];
  const xMax = model.xDomain[1];
  const xFor = x => plotLeft + ((x - xMin) / (xMax - xMin)) * plotW;
  const yFor = y => plotTop + ((scale.max - y) / (scale.max - scale.min)) * plotH;
  yFor.domainMin = scale.min;
  yFor.domainMax = scale.max;
  const clipId = 'me-fp-clip-' + (++seq);

  const titleMarkup = model.title
    ? '<text x="18" y="28" fill="' + color.fg +
      '" font-size="15" font-weight="600" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
      escapeXml(truncateText(model.title, model.width - 36, 15)) + '</text>'
    : '';
  const legendSvg = legendMarkup(legend, 14 + titleH + 4, color);
  const xTicks = Array.from({ length: 6 }, (_, index) => xMin + ((xMax - xMin) * index) / 5);
  const yGrid = model.grid ? scale.ticks.map(tick => {
    const y = yFor(tick);
    return '<path d="M' + plotLeft + ' ' + y + ' L' + (plotLeft + plotW) + ' ' + y +
      '" stroke="' + color.grid + '" stroke-width="1" opacity=".7"/>';
  }).join('') : '';
  const xGrid = model.grid ? xTicks.map(tick => {
    const x = xFor(tick);
    return '<path d="M' + x + ' ' + plotTop + ' L' + x + ' ' + (plotTop + plotH) +
      '" stroke="' + color.grid + '" stroke-width="1" opacity=".45"/>';
  }).join('') : '';
  const yLabels = scale.ticks.map(tick => {
    const y = yFor(tick);
    return '<text x="' + (plotLeft - 8) + '" y="' + (y + 4) + '" fill="' + color.muted +
      '" font-size="10" text-anchor="end" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
      escapeXml(formatNumber(tick)) + '</text>';
  }).join('');
  const xLabels = xTicks.map(tick => '<text x="' + xFor(tick) + '" y="' + (plotTop + plotH + 20) +
    '" fill="' + color.muted + '" font-size="10" text-anchor="middle" ' +
    'font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
    escapeXml(formatNumber(tick)) + '</text>').join('');
  const zeroLine = scale.min < 0 && scale.max > 0
    ? '<path d="M' + plotLeft + ' ' + yFor(0) + ' L' + (plotLeft + plotW) + ' ' + yFor(0) +
      '" stroke="' + color.axis + '" stroke-width="1" opacity=".85"/>'
    : '';
  const curves = sampled.series.map((points, index) => {
    const stroke = items[index].color;
    const path = pathFor(points, xFor, yFor, plotH);
    let dots = '';
    if (model.samples <= 80) {
      for (const point of points) {
        if (!point || point.y < scale.min || point.y > scale.max) continue;
        dots += '<circle cx="' + xFor(point.x) + '" cy="' + yFor(point.y) + '" r="2" fill="' +
          escapeXml(stroke) + '"/>';
      }
    }
    return '<g class="me-function-series" data-series="' + index + '">' +
      '<path class="me-function-path" d="' + path + '" fill="none" stroke="' + escapeXml(stroke) +
      '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' + dots + '</g>';
  }).join('');
  const xTitle = model.xLabel
    ? '<text x="' + (plotLeft + plotW / 2) + '" y="' + (height - 8) + '" fill="' + color.muted +
      '" font-size="11" text-anchor="middle">' + escapeXml(model.xLabel) + '</text>'
    : '';
  const yTitle = model.yLabel
    ? '<text x="12" y="' + (plotTop + 12) + '" fill="' + color.muted +
      '" font-size="11">' + escapeXml(model.yLabel) + '</text>'
    : '';

  return '<div class="me-function-plot" data-function-count="' + model.functions.length +
    '" data-function-points="' + model.samples + '">' +
    '<svg xmlns="http://www.w3.org/2000/svg" class="me-function-plot-svg" width="' + model.width +
    '" height="' + height + '" viewBox="0 0 ' + model.width + ' ' + height +
    '" role="img" aria-label="函数图" style="background:' + color.bg + ';color:' + color.fg + '">' +
    '<defs><clipPath id="' + clipId + '"><rect x="' + plotLeft + '" y="' + plotTop +
    '" width="' + plotW + '" height="' + plotH + '"/></clipPath></defs>' +
    titleMarkup + '<g class="me-function-legend">' + legendSvg + '</g>' +
    '<g class="me-function-grid">' + yGrid + xGrid + '</g>' +
    '<g clip-path="url(#' + clipId + ')">' + curves + '</g>' +
    '<g class="me-function-axis">' + yLabels + xLabels + zeroLine +
    '<path d="M' + plotLeft + ' ' + plotTop + ' L' + plotLeft + ' ' + (plotTop + plotH) +
    ' L' + (plotLeft + plotW) + ' ' + (plotTop + plotH) + '" fill="none" stroke="' + color.axis +
    '" stroke-width="1"/>' + xTitle + yTitle + '</g></svg></div>';
}

export function renderFunctionPlot(code, block, ctx = {}) {
  const html = functionPlotHtml(code, { theme: ctx.theme || '' });
  if (ctx.message) ctx.message('');
  return html;
}
