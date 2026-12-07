/* 内置 Wavedrom 围栏渲染器：解析 Wavedrom 常用 JSON 子集并画 SVG 数字时序图。
   支持 signal[].name / wave / data，以及 head/foot；不引入 wavedrom 运行时。 */

const CELL = 36;
const LANE_H = 36;
const TOP = 10;
const LEFT_MIN = 74;

const LIGHT = {
  bg: '#ffffff', fg: '#24292f', line: '#0969da', grid: '#d0d7de',
  dataFill: '#ddf4ff', dataStroke: '#0969da', unknown: '#cf222e', muted: '#57606a',
};
const DARK = {
  bg: '#0d1117', fg: '#c9d1d9', line: '#58a6ff', grid: '#30363d',
  dataFill: '#0c2d6b', dataStroke: '#58a6ff', unknown: '#ff7b72', muted: '#8b949e',
};

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function textWidth(text) {
  let width = 0;
  for (const ch of Array.from(String(text || ''))) {
    width += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(ch) ? 13 : 7.2;
  }
  return width;
}

function truncate(text, maxWidth, fontSize = 12) {
  const chars = Array.from(String(text || ''));
  const scale = fontSize / 12;
  let out = '';
  let used = 0;
  for (const ch of chars) {
    const w = (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(ch) ? 13 : 7.2) * scale;
    if (used + w > maxWidth) return (out || chars[0]) + '…';
    out += ch;
    used += w;
  }
  return out;
}

/**
 * 解析 Wavedrom JSON。允许 `{signal:[...]}` 或直接传 signal 数组。
 * @param {string} src
 * @returns {{signals:Array, head:string, foot:string}}
 */
export function parseWavedrom(src) {
  let value;
  try {
    value = JSON.parse(String(src == null ? '' : src));
  } catch (error) {
    throw new Error('wavedrom：JSON 解析失败：' + (error && error.message || error));
  }
  const signals = Array.isArray(value) ? value : value && value.signal;
  if (!Array.isArray(signals) || !signals.length) throw new Error('wavedrom：signal 必须是非空数组');
  const normalized = signals.map((signal, index) => {
    if (!signal || typeof signal !== 'object') throw new Error('wavedrom：signal[' + index + '] 必须是对象');
    const wave = String(signal.wave == null ? '' : signal.wave).replace(/\s+/g, '');
    if (!wave) throw new Error('wavedrom：signal[' + index + '] 缺少 wave');
    return {
      name: String(signal.name == null ? 'signal ' + (index + 1) : signal.name),
      wave,
      data: Array.isArray(signal.data) ? signal.data.map(item => String(item)) : [],
    };
  });
  const head = value && !Array.isArray(value) && value.head && value.head.text != null ? String(value.head.text) : '';
  const foot = value && !Array.isArray(value) && value.foot && value.foot.text != null ? String(value.foot.text) : '';
  return { signals: normalized, head, foot };
}

function levelFor(char) {
  if (char === '0' || char === 'l' || char === 'L') return 'low';
  if (char === '1' || char === 'h' || char === 'H' || char === 'u' || char === 'U') return 'high';
  return 'mid';
}

function labelWidth(signals) {
  const max = signals.reduce((width, signal) => Math.max(width, textWidth(signal.name)), 0);
  return Math.max(LEFT_MIN, Math.min(156, Math.ceil(max) + 18));
}

/**
 * 生成可直接放进 .fence-output 的 HTML。
 * @param {string} src
 * @param {{theme?:string}} [options]
 */
export function wavedromHtml(src, options = {}) {
  const { signals, head, foot } = parseWavedrom(src);
  const dark = String(options.theme || '').includes('dark');
  const color = dark ? DARK : LIGHT;
  const maxCells = signals.reduce((max, signal) => Math.max(max, signal.wave.length), 0);
  const labelW = labelWidth(signals);
  const x0 = labelW + 8;
  const top = TOP + (head ? 22 : 0);
  const width = Math.ceil(x0 + maxCells * CELL + 18);
  const lanes = signals.length;
  const height = Math.ceil(top + lanes * LANE_H + (foot ? 22 : 8));

  const lanesMarkup = signals.map((signal, index) => {
    const y = top + index * LANE_H + LANE_H / 2;
    const high = y - 10;
    const low = y + 10;
    const mid = y;
    const name = escapeXml(truncate(signal.name, labelW - 16, 12));
    let previous = null;
    let dataIndex = 0;
    const parts = [];
    const overlays = [];

    for (let i = 0; i < signal.wave.length; i++) {
      const ch = signal.wave[i];
      const x = x0 + i * CELL;
      if (ch === 'p' || ch === 'P') {
        if (previous === 'low') parts.push('M' + x + ' ' + high);
        parts.push('M' + x + ' ' + high + ' L' + (x + CELL / 2) + ' ' + high +
          ' L' + (x + CELL / 2) + ' ' + low + ' L' + (x + CELL) + ' ' + low);
        previous = 'low';
        continue;
      }
      if (ch === 'n' || ch === 'N') {
        if (previous === 'high') parts.push('M' + x + ' ' + low);
        parts.push('M' + x + ' ' + low + ' L' + (x + CELL / 2) + ' ' + low +
          ' L' + (x + CELL / 2) + ' ' + high + ' L' + (x + CELL) + ' ' + high);
        previous = 'high';
        continue;
      }
      if (ch === 'x' || ch === 'X' || ch === 'z' || ch === 'Z' || ch === '=' || /[2-9]/.test(ch)) {
        if (ch === 'x' || ch === 'X') {
          overlays.push('<rect x="' + (x + 2) + '" y="' + (high + 1) + '" width="' + (CELL - 4) +
            '" height="' + (low - high - 2) + '" fill="none" stroke="' + color.unknown +
            '" stroke-width="1" stroke-dasharray="3 2"/>' +
            '<path d="M' + (x + 5) + ' ' + (high + 3) + ' L' + (x + CELL - 5) + ' ' + (low - 3) +
            ' M' + (x + CELL - 5) + ' ' + (high + 3) + ' L' + (x + 5) + ' ' + (low - 3) +
            '" stroke="' + color.unknown + '" stroke-width="1"/>');
        } else if (ch === 'z' || ch === 'Z') {
          overlays.push('<path d="M' + x + ' ' + mid + ' L' + (x + CELL) + ' ' + mid +
            '" stroke="' + color.muted + '" stroke-width="1.2" stroke-dasharray="4 3"/>');
        } else {
          const value = ch === '=' ? (signal.data[dataIndex++] || '') : ch;
          overlays.push('<rect x="' + (x + 2) + '" y="' + (high + 1) + '" width="' + (CELL - 4) +
            '" height="' + (low - high - 2) + '" rx="2" fill="' + color.dataFill +
            '" stroke="' + color.dataStroke + '" stroke-width="1"/>' +
            '<text x="' + (x + CELL / 2) + '" y="' + mid + '" fill="' + color.fg +
            '" font-size="10" text-anchor="middle" dominant-baseline="middle">' +
            escapeXml(truncate(value, CELL - 8, 10)) + '</text>');
        }
        previous = null;
        continue;
      }
      const level = ch === '.' ? (previous || 'low') : levelFor(ch);
      const yy = level === 'high' ? high : low;
      if (previous && previous !== level) parts.push('M' + x + ' ' + (previous === 'high' ? high : low) + ' L' + x + ' ' + yy);
      parts.push('M' + x + ' ' + yy + ' L' + (x + CELL) + ' ' + yy);
      previous = level;
    }

    return '<g class="wd-lane" data-index="' + index + '">' +
      '<text x="8" y="' + (y + 1) + '" fill="' + color.fg +
      '" font-size="12" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" dominant-baseline="middle">' +
      name + '</text>' +
      '<path d="' + parts.join(' ') + '" fill="none" stroke="' + color.line +
      '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>' +
      overlays.join('') + '</g>';
  }).join('');

  const headMarkup = head
    ? '<text x="' + (x0 + 2) + '" y="' + (TOP + 12) + '" fill="' + color.fg +
      '" font-size="13" font-weight="600">' + escapeXml(truncate(head, Math.max(80, width - x0 - 16), 13)) + '</text>'
    : '';
  const footMarkup = foot
    ? '<text x="8" y="' + (height - 8) + '" fill="' + color.muted +
      '" font-size="11">' + escapeXml(truncate(foot, Math.max(80, width - 16), 11)) + '</text>'
    : '';
  const grid = signals.map((_, index) => {
    const y = top + index * LANE_H + LANE_H;
    return '<path d="M0 ' + y + ' L' + width + ' ' + y + '" stroke="' + color.grid + '" stroke-width=".6" opacity=".5"/>';
  }).join('');

  return '<div class="me-wavedrom" data-wavedrom-lanes="' + lanes + '">' +
    '<svg xmlns="http://www.w3.org/2000/svg" class="me-wavedrom-svg" width="' + width +
    '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height +
    '" role="img" aria-label="Wavedrom 数字时序图" style="background:' + color.bg + '">' +
    grid + headMarkup + '<g class="wd-lanes">' + lanesMarkup + '</g>' + footMarkup + '</svg></div>';
}

export function renderWavedrom(code, block, ctx = {}) {
  const html = wavedromHtml(code, { theme: ctx.theme || '' });
  if (ctx.message) ctx.message('');
  return html;
}
