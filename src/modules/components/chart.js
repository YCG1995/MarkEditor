/* 内置 Chart 围栏渲染器：用纯 SVG 实现 Chart.js 常用配置子集。
   支持 bar / line / pie / doughnut、多个数据集、标题、图例、负值和暗色主题；
   不引入 Chart.js 运行时，保持单文件离线包零依赖。 */

import {
  escapeXml, textWidth, truncateText, niceScale, formatNumber, seriesColor, withAlpha, layoutLegend,
} from './svg-utils.js';

const TYPES = ['bar', 'line', 'pie', 'doughnut'];
const LIGHT = { bg: '#ffffff', fg: '#24292f', muted: '#57606a', grid: '#d0d7de', axis: '#8c959f' };
const DARK = { bg: '#0d1117', fg: '#c9d1d9', muted: '#8b949e', grid: '#30363d', axis: '#6e7681' };
let seq = 0;

function fail(message) {
  throw new Error('chart：' + message);
}

function optionObject(value, key) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value[key] : undefined;
}

function chartTitle(value) {
  const plugins = optionObject(value.options, 'plugins');
  const title = optionObject(plugins, 'title') || optionObject(value.options, 'title');
  if (typeof title === 'string') return title;
  if (title && title.display !== false && title.text != null) return String(title.text);
  return '';
}

function chartLegend(value) {
  const plugins = optionObject(value.options, 'plugins');
  const legend = optionObject(plugins, 'legend') || optionObject(value.options, 'legend');
  return !(legend && legend.display === false);
}

function chartBeginAtZero(value) {
  const scales = optionObject(value.options, 'scales');
  const y = optionObject(scales, 'y');
  return !!(y && y.beginAtZero);
}

function chartWidth(value, labels, datasets) {
  const raw = optionObject(value.options, 'width');
  const requested = Number(raw);
  if (Number.isFinite(requested)) return Math.max(420, Math.min(1200, Math.round(requested)));
  return Math.max(520, Math.min(1100, 120 + labels.length * 58 + Math.max(0, datasets.length - 1) * 44));
}

function chartHeight(value) {
  const requested = Number(optionObject(value.options, 'height'));
  if (Number.isFinite(requested)) return Math.max(240, Math.min(640, Math.round(requested)));
  return 360;
}

function normalizeDataset(dataset, index, labels) {
  if (!dataset || typeof dataset !== 'object' || Array.isArray(dataset)) {
    fail('data.datasets[' + index + '] 必须是对象');
  }
  if (!Array.isArray(dataset.data)) fail('data.datasets[' + index + '].data 必须是数组');
  const values = labels.map((_, i) => {
    const raw = dataset.data[i];
    if (raw == null || raw === '') return null;
    const number = Number(raw);
    if (!Number.isFinite(number)) fail('data.datasets[' + index + '].data[' + i + '] 不是有效数字');
    return number;
  });
  if (!values.some(value => value != null)) fail('data.datasets[' + index + '] 没有有效数据');
  return {
    label: String(dataset.label == null ? '系列 ' + (index + 1) : dataset.label),
    values,
    backgroundColor: dataset.backgroundColor,
    borderColor: dataset.borderColor,
    fill: !!dataset.fill,
  };
}

/**
 * 解析 Chart.js 风格的 JSON 子集。
 * @param {string} src
 */
export function parseChart(src) {
  let value;
  try {
    value = JSON.parse(String(src == null ? '' : src));
  } catch (error) {
    fail('JSON 解析失败：' + (error && error.message || error));
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('配置必须是对象');
  const type = String(value.type == null ? 'bar' : value.type).trim().toLowerCase();
  if (!TYPES.includes(type)) fail('不支持的图表类型：' + type + '（可用 bar/line/pie/doughnut）');
  const data = value.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('缺少 data 对象');
  if (!Array.isArray(data.labels) || !data.labels.length) fail('data.labels 必须是非空数组');
  const labels = data.labels.map((label, index) => {
    const text = String(label == null ? '' : label).trim();
    return text || '标签 ' + (index + 1);
  });
  if (!Array.isArray(data.datasets) || !data.datasets.length) fail('data.datasets 必须是非空数组');
  const datasets = data.datasets.map((dataset, index) => normalizeDataset(dataset, index, labels));
  return {
    type,
    labels,
    datasets,
    title: chartTitle(value),
    showLegend: chartLegend(value),
    beginAtZero: chartBeginAtZero(value),
    width: chartWidth(value, labels, datasets),
    height: chartHeight(value),
  };
}

function datasetBaseColor(dataset, colorIndex, theme, paletteIndex = colorIndex) {
  if (Array.isArray(dataset.backgroundColor) && dataset.backgroundColor.length) {
    return String(dataset.backgroundColor[colorIndex % dataset.backgroundColor.length]);
  }
  if (typeof dataset.backgroundColor === 'string' && dataset.backgroundColor) return dataset.backgroundColor;
  return seriesColor(paletteIndex, theme);
}

function sliceColor(dataset, index, theme) {
  if (Array.isArray(dataset.backgroundColor) && dataset.backgroundColor.length) {
    return String(dataset.backgroundColor[index % dataset.backgroundColor.length]);
  }
  if (typeof dataset.backgroundColor === 'string' && dataset.backgroundColor) return dataset.backgroundColor;
  return seriesColor(index, theme);
}

function lineColor(dataset, index, theme) {
  if (typeof dataset.borderColor === 'string' && dataset.borderColor) return dataset.borderColor;
  return datasetBaseColor(dataset, index, theme);
}

function legendItems(chart, theme) {
  if (!chart.showLegend) return [];
  if (chart.type === 'pie' || chart.type === 'doughnut') {
    const dataset = chart.datasets[0];
    return chart.labels.map((label, index) => ({ label, color: sliceColor(dataset, index, theme) }));
  }
  return chart.datasets.map((dataset, index) => ({
    label: dataset.label,
    color: lineColor(dataset, index, theme),
  }));
}

function legendMarkup(legend, color, startY, dark) {
  return legend.rows.map((row, rowIndex) => {
    let x = 18;
    const y = startY + rowIndex * 18;
    const items = row.items.map(item => {
      const markup = '<g class="me-chart-legend-item">' +
        '<rect x="' + x + '" y="' + (y + 3) + '" width="10" height="10" rx="2" fill="' + escapeXml(item.color) + '"/>' +
        '<text x="' + (x + 15) + '" y="' + (y + 11) + '" fill="' + color.fg +
        '" font-size="11" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
        escapeXml(item.label) + '</text></g>';
      x += item.width;
      return markup;
    }).join('');
    return items;
  }).join('');
}

function yAxisMarkup(scale, yFor, plotLeft, plotTop, plotW, color) {
  return scale.ticks.map(tick => {
    const y = yFor(tick);
    return '<g class="me-chart-y-tick">' +
      '<path d="M' + plotLeft + ' ' + y + ' L' + (plotLeft + plotW) + ' ' + y +
      '" stroke="' + color.grid + '" stroke-width="1" opacity=".7"/>' +
      '<text x="' + (plotLeft - 8) + '" y="' + (y + 4) + '" fill="' + color.muted +
      '" font-size="10" text-anchor="end" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
      escapeXml(formatNumber(tick)) + '</text></g>';
  }).join('');
}

function xLabelsMarkup(chart, plotLeft, plotTop, plotW, plotH, color) {
  const groupW = plotW / chart.labels.length;
  return chart.labels.map((label, index) => {
    const center = plotLeft + groupW * (index + 0.5);
    const text = truncateText(label, Math.max(18, groupW - 8), 10.5);
    return '<text class="me-chart-x-label" x="' + center + '" y="' + (plotTop + plotH + 20) +
      '" fill="' + color.muted + '" font-size="10.5" text-anchor="middle" ' +
      'font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
      escapeXml(text) + '<title>' + escapeXml(label) + '</title></text>';
  }).join('');
}

function barMarkup(chart, yFor, plotLeft, plotTop, plotW, plotH, theme, color) {
  const groupW = plotW / chart.labels.length;
  const inner = Math.min(groupW * 0.72, chart.datasets.length * 32);
  const barW = Math.max(3, inner / chart.datasets.length);
  const totalW = barW * chart.datasets.length;
  const zeroY = yFor(0);
  const showValues = chart.labels.length * chart.datasets.length <= 24;
  let markup = '';
  chart.labels.forEach((_, labelIndex) => {
    const groupX = plotLeft + groupW * (labelIndex + 0.5) - totalW / 2;
    chart.datasets.forEach((dataset, datasetIndex) => {
      const value = dataset.values[labelIndex];
      if (value == null) return;
      const x = groupX + datasetIndex * barW + 1;
      const y = yFor(value);
      const top = Math.min(y, zeroY);
      const height = Math.max(1, Math.abs(zeroY - y));
      const fill = datasetBaseColor(dataset, labelIndex, theme, datasetIndex);
      markup += '<rect class="me-chart-bar" data-series="' + datasetIndex + '" x="' + x +
        '" y="' + top + '" width="' + Math.max(1, barW - 2) + '" height="' + height +
        '" rx="2" fill="' + escapeXml(fill) + '"><title>' + escapeXml(chart.labels[labelIndex]) +
        ' · ' + escapeXml(dataset.label) + '：' + escapeXml(formatNumber(value)) + '</title></rect>';
      if (showValues && barW >= 18) {
        const labelY = value >= 0 ? top - 4 : top + height + 11;
        markup += '<text class="me-chart-value" x="' + (x + (barW - 2) / 2) + '" y="' + labelY +
          '" fill="' + color.fg + '" font-size="9" text-anchor="middle" ' +
          'font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
          escapeXml(formatNumber(value)) + '</text>';
      }
    });
  });
  return markup;
}

function lineMarkup(chart, yFor, plotLeft, plotTop, plotW, theme, clipId) {
  let markup = '';
  const count = chart.labels.length;
  chart.datasets.forEach((dataset, datasetIndex) => {
    const stroke = lineColor(dataset, datasetIndex, theme);
    const xFor = index => count > 1 ? plotLeft + (plotW * index) / (count - 1) : plotLeft + plotW / 2;
    const segments = [];
    let current = [];
    for (let i = 0; i < count; i++) {
      const value = dataset.values[i];
      if (value == null) {
        if (current.length) segments.push(current);
        current = [];
        continue;
      }
      current.push({ x: xFor(i), y: yFor(value), value, index: i });
    }
    if (current.length) segments.push(current);
    for (const segment of segments) {
      if (segment.length > 1) {
        const points = segment.map(point => point.x + ' ' + point.y).join(' L');
        markup += '<path class="me-chart-line" data-series="' + datasetIndex +
          '" d="M' + points + '" fill="none" stroke="' + escapeXml(stroke) +
          '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
        if (dataset.fill) {
          const baseline = yFor(0);
          const area = 'M' + segment[0].x + ' ' + baseline + ' L' + points +
            ' L' + segment[segment.length - 1].x + ' ' + baseline + ' Z';
          markup += '<path class="me-chart-area" d="' + area + '" fill="' +
            escapeXml(withAlpha(stroke, 0.16)) + '" stroke="none"/>';
        }
      }
      if (segment.length === 1 || count <= 80) {
        for (const point of segment) {
          markup += '<circle class="me-chart-dot" data-series="' + datasetIndex + '" cx="' + point.x +
            '" cy="' + point.y + '" r="2.6" fill="' + escapeXml(stroke) + '"><title>' +
            escapeXml(chart.labels[point.index]) + '：' + escapeXml(formatNumber(point.value)) +
            '</title></circle>';
        }
      }
    }
  });
  return '<g clip-path="url(#' + clipId + ')">' + markup + '</g>';
}

function pieMarkup(chart, plotLeft, plotTop, plotW, plotH, theme) {
  const dataset = chart.datasets[0];
  const values = dataset.values.map(value => value == null ? 0 : value);
  if (values.some(value => value < 0)) fail('饼图数据不能为负数');
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) fail('饼图数据之和必须大于 0');
  const cx = plotLeft + plotW / 2;
  const cy = plotTop + plotH / 2;
  const outer = Math.max(20, Math.min(plotW, plotH) / 2 - 14);
  const inner = chart.type === 'doughnut' ? outer * 0.56 : 0;
  let angle = -Math.PI / 2;
  let markup = '';
  const slices = [];
  values.forEach((value, index) => {
    if (value <= 0) return;
    slices.push({ value, index, start: angle, end: angle + (value / total) * Math.PI * 2, color: sliceColor(dataset, index, theme) });
    angle += (value / total) * Math.PI * 2;
  });
  slices.forEach(slice => {
    const color = escapeXml(slice.color);
    const title = '<title>' + escapeXml(chart.labels[slice.index]) + '：' +
      escapeXml(formatNumber(slice.value)) + '（' +
      escapeXml(formatNumber((slice.value / total) * 100)) + '%）</title>';
    if (slices.length === 1) {
      markup += inner > 0
        ? '<path class="me-chart-slice" data-series="' + slice.index + '" d="M' + (cx - outer) + ' ' + cy +
          ' A' + outer + ' ' + outer + ' 0 1 1 ' + (cx + outer) + ' ' + cy +
          ' A' + outer + ' ' + outer + ' 0 1 1 ' + (cx - outer) + ' ' + cy +
          ' M' + (cx - inner) + ' ' + cy + ' A' + inner + ' ' + inner + ' 0 1 0 ' + (cx + inner) + ' ' + cy +
          ' A' + inner + ' ' + inner + ' 0 1 0 ' + (cx - inner) + ' ' + cy + ' Z" fill="' + color + '">' + title + '</path>'
        : '<circle class="me-chart-slice" data-series="' + slice.index + '" cx="' + cx + '" cy="' + cy +
          '" r="' + outer + '" fill="' + color + '">' + title + '</circle>';
      return;
    }
    const x1 = cx + outer * Math.cos(slice.start);
    const y1 = cy + outer * Math.sin(slice.start);
    const x2 = cx + outer * Math.cos(slice.end);
    const y2 = cy + outer * Math.sin(slice.end);
    const large = slice.end - slice.start > Math.PI ? 1 : 0;
    if (inner > 0) {
      const ix1 = cx + inner * Math.cos(slice.end);
      const iy1 = cy + inner * Math.sin(slice.end);
      const ix2 = cx + inner * Math.cos(slice.start);
      const iy2 = cy + inner * Math.sin(slice.start);
      markup += '<path class="me-chart-slice" data-series="' + slice.index + '" d="M' + x1 + ' ' + y1 +
        ' A' + outer + ' ' + outer + ' 0 ' + large + ' 1 ' + x2 + ' ' + y2 +
        ' L' + ix1 + ' ' + iy1 + ' A' + inner + ' ' + inner + ' 0 ' + large + ' 0 ' + ix2 + ' ' + iy2 +
        ' Z" fill="' + color + '">' + title + '</path>';
    } else {
      markup += '<path class="me-chart-slice" data-series="' + slice.index + '" d="M' + cx + ' ' + cy +
        ' L' + x1 + ' ' + y1 + ' A' + outer + ' ' + outer + ' 0 ' + large + ' 1 ' + x2 + ' ' + y2 +
        ' Z" fill="' + color + '">' + title + '</path>';
    }
  });
  if (inner > 0) {
    markup += '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" fill="' +
      (String(theme || '').includes('dark') ? DARK.fg : LIGHT.fg) + '" font-size="15" font-weight="600">' +
      escapeXml(formatNumber(total)) + '</text>';
  }
  return markup;
}

/**
 * 生成可直接放进 .fence-output 的 HTML。
 * @param {string} src
 * @param {{theme?:string}} [options]
 */
export function chartHtml(src, options = {}) {
  const chart = parseChart(src);
  const dark = String(options.theme || '').includes('dark');
  const color = dark ? DARK : LIGHT;
  const titleH = chart.title ? 24 : 0;
  const items = legendItems(chart, options.theme || '');
  const legend = layoutLegend(items, chart.width - 36);
  const legendH = legend.height ? legend.height + 6 : 0;
  const top = 14 + titleH + legendH;
  const bottom = 44;
  const left = chart.type === 'pie' || chart.type === 'doughnut' ? 24 : 64;
  const right = 20;
  const plotLeft = left;
  const plotTop = top;
  const plotW = Math.max(100, chart.width - left - right);
  const plotH = Math.max(100, chart.height - top - bottom);
  const height = Math.max(chart.height, plotTop + plotH + bottom);
  const titleMarkup = chart.title
    ? '<text x="18" y="' + (14 + 14) + '" fill="' + color.fg +
      '" font-size="15" font-weight="600" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">' +
      escapeXml(truncateText(chart.title, chart.width - 36, 15)) + '</text>'
    : '';
  const legendSvg = legendMarkup(legend, color, 14 + titleH + 4, dark);
  let plot = '';
  let axes = '';
  if (chart.type === 'pie' || chart.type === 'doughnut') {
    plot = pieMarkup(chart, plotLeft, plotTop, plotW, plotH, options.theme || '');
  } else {
    const allValues = [];
    chart.datasets.forEach(dataset => dataset.values.forEach(value => {
      if (value != null) allValues.push(value);
    }));
    const min = Math.min(...allValues);
    const max = Math.max(...allValues);
    const scale = niceScale(min, max, 5, chart.type === 'bar' || chart.beginAtZero);
    const yFor = value => plotTop + ((scale.max - value) / (scale.max - scale.min)) * plotH;
    const clipId = 'me-chart-clip-' + (++seq);
    axes = '<g class="me-chart-y-axis">' + yAxisMarkup(scale, yFor, plotLeft, plotTop, plotW, color) + '</g>' +
      '<g class="me-chart-x-axis">' + xLabelsMarkup(chart, plotLeft, plotTop, plotW, plotH, color) + '</g>' +
      '<path d="M' + plotLeft + ' ' + plotTop + ' L' + plotLeft + ' ' + (plotTop + plotH) +
      ' L' + (plotLeft + plotW) + ' ' + (plotTop + plotH) + '" fill="none" stroke="' + color.axis +
      '" stroke-width="1"/>';
    if (scale.min < 0 && scale.max > 0) {
      axes += '<path d="M' + plotLeft + ' ' + yFor(0) + ' L' + (plotLeft + plotW) + ' ' + yFor(0) +
        '" stroke="' + color.axis + '" stroke-width="1" opacity=".8"/>';
    }
    plot = '<defs><clipPath id="' + clipId + '"><rect x="' + plotLeft + '" y="' + plotTop +
      '" width="' + plotW + '" height="' + plotH + '"/></clipPath></defs>' +
      (chart.type === 'bar'
        ? barMarkup(chart, yFor, plotLeft, plotTop, plotW, plotH, options.theme || '', color)
        : lineMarkup(chart, yFor, plotLeft, plotTop, plotW, options.theme || '', clipId));
  }
  return '<div class="me-chart" data-chart-type="' + chart.type + '" data-chart-series="' +
    chart.datasets.length + '" data-chart-points="' + chart.labels.length + '">' +
    '<svg xmlns="http://www.w3.org/2000/svg" class="me-chart-svg" width="' + chart.width +
    '" height="' + height + '" viewBox="0 0 ' + chart.width + ' ' + height +
    '" role="img" aria-label="Chart 图表" style="background:' + color.bg + ';color:' + color.fg + '">' +
    titleMarkup + '<g class="me-chart-legend">' + legendSvg + '</g>' + axes + plot + '</svg></div>';
}

export function renderChart(code, block, ctx = {}) {
  const html = chartHtml(code, { theme: ctx.theme || '' });
  if (ctx.message) ctx.message('');
  return html;
}
