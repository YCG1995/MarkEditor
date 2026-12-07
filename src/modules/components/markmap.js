/* 内置 Markmap 围栏渲染器：把 Markdown 标题/列表转成轻量 SVG 思维导图。
   这里不引入 markmap 运行时，只实现 markmap 常用语法的可读子集：
   # 标题层级、- 列表缩进、行内 Markdown 去标记、YAML frontmatter 跳过。 */

const NODE_H = 28;
const GAP_Y = 12;
const GAP_X = 48;
const PAD = 16;
const MAX_NODE_W = 220;

const LIGHT_COLORS = [
  ['#1f6feb', '#ffffff'],
  ['#ddf4ff', '#0969da'],
  ['#dafbe1', '#1a7f37'],
  ['#fff8c5', '#9a6700'],
  ['#ffebe9', '#cf222e'],
  ['#f6f8fa', '#57606a'],
];
const DARK_COLORS = [
  ['#58a6ff', '#0d1117'],
  ['#0c2d6b', '#79c0ff'],
  ['#0f5323', '#7ee787'],
  ['#4b3b00', '#f2cc60'],
  ['#5a1e1e', '#ffa198'],
  ['#21262d', '#c9d1d9'],
];

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanInline(value) {
  return String(value || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeNode(text) {
  return { text: cleanInline(text), children: [] };
}

/**
 * 解析 markmap 源码为树。
 * 标题按 `#` 层级挂载；列表按缩进挂到最近标题或上层列表项；没有标题时用列表作为根。
 * @param {string} src
 * @returns {{text:string, children:Array}|null}
 */
export function parseMarkmap(src) {
  const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
  const virtual = makeNode('Markmap');
  let hasContent = false;
  let inFence = false;
  let inFrontMatter = false;
  let frontMatterStarted = false;
  const headingStack = [];
  const listStack = [];
  let currentHeading = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.replace(/\s+$/, '');
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (!frontMatterStarted && i === 0 && /^---\s*$/.test(line)) {
      inFrontMatter = true;
      frontMatterStarted = true;
      continue;
    }
    if (inFrontMatter) {
      if (/^---\s*$/.test(line)) inFrontMatter = false;
      continue;
    }
    if (!line.trim()) continue;

    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const text = cleanInline(heading[2]);
      if (!text) continue;
      while (headingStack.length && headingStack[headingStack.length - 1].level >= level) headingStack.pop();
      const parent = headingStack.length ? headingStack[headingStack.length - 1].node : virtual;
      const node = makeNode(text);
      parent.children.push(node);
      headingStack.push({ level, node });
      currentHeading = node;
      listStack.length = 0;
      hasContent = true;
      continue;
    }

    const list = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (list) {
      const indent = list[1].replace(/\t/g, '  ').length;
      const text = cleanInline(list[2].replace(/^\[[ xX]\]\s*/, ''));
      if (!text) continue;
      while (listStack.length && listStack[listStack.length - 1].indent >= indent) listStack.pop();
      const parent = listStack.length
        ? listStack[listStack.length - 1].node
        : (currentHeading || virtual);
      const node = makeNode(text);
      parent.children.push(node);
      listStack.push({ indent, node });
      hasContent = true;
      continue;
    }

    // markmap 也允许普通段落，挂到最近标题下作为一个叶子，避免内容无故丢失。
    const paragraph = cleanInline(line);
    if (paragraph && currentHeading) {
      currentHeading.children.push(makeNode(paragraph));
      hasContent = true;
    }
  }

  if (!hasContent) return null;
  if (virtual.children.length === 1) return virtual.children[0];
  return virtual;
}

function textWidth(text) {
  let width = 0;
  for (const ch of Array.from(String(text || ''))) {
    width += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(ch) ? 13 : 7.2;
  }
  return width;
}

function nodeWidth(text) {
  return Math.max(52, Math.min(MAX_NODE_W, Math.ceil(textWidth(text)) + 22));
}

function truncate(text, width) {
  const chars = Array.from(String(text || ''));
  const limit = Math.max(10, width - 18);
  let out = '';
  let used = 0;
  for (const ch of chars) {
    const w = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(ch) ? 13 : 7.2;
    if (used + w > limit) return (out || chars[0]) + '…';
    out += ch;
    used += w;
  }
  return out;
}

/**
 * 计算节点坐标、列宽与边。返回扁平 nodes 和 edges，便于测试与 SVG 序列化。
 * @param {{text:string, children:Array}} root
 */
export function layoutMarkmap(root) {
  if (!root || typeof root !== 'object') throw new Error('markmap: 根节点为空');
  const nodes = [];
  const edges = [];
  const columnWidths = [];
  let leafCount = 0;

  const assign = (node, depth) => {
    node.depth = depth;
    node.w = nodeWidth(node.text);
    nodes.push(node);
    columnWidths[depth] = Math.max(columnWidths[depth] || 0, node.w);
    if (!node.children || !node.children.length) {
      node.y = PAD + NODE_H / 2 + leafCount * (NODE_H + GAP_Y);
      leafCount += 1;
      return;
    }
    node.children.forEach(child => assign(child, depth + 1));
    node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2;
  };
  assign(root, 0);

  const xByDepth = [];
  let cursor = PAD;
  for (let depth = 0; depth < columnWidths.length; depth++) {
    xByDepth[depth] = cursor;
    cursor += (columnWidths[depth] || 0) + GAP_X;
  }
  for (const node of nodes) node.x = xByDepth[node.depth];

  for (const node of nodes) {
    for (const child of node.children || []) {
      edges.push({
        x1: node.x + node.w,
        y1: node.y,
        x2: child.x,
        y2: child.y,
        depth: child.depth,
      });
    }
  }

  const maxX = nodes.reduce((max, node) => Math.max(max, node.x + node.w), PAD);
  const maxLeaves = Math.max(1, leafCount);
  const height = PAD * 2 + (maxLeaves - 1) * (NODE_H + GAP_Y) + NODE_H;
  return {
    nodes,
    edges,
    width: Math.ceil(maxX + PAD),
    height: Math.ceil(height),
    nodeHeight: NODE_H,
    leafCount,
  };
}

function paletteFor(theme) {
  return String(theme || '').includes('dark') ? DARK_COLORS : LIGHT_COLORS;
}

function edgeColor(theme) {
  return String(theme || '').includes('dark') ? '#484f58' : '#afb8c1';
}

/**
 * 生成可直接放进 .fence-output 的 HTML。
 * @param {string} src
 * @param {{theme?:string}} [options]
 */
export function markmapHtml(src, options = {}) {
  const root = parseMarkmap(src);
  if (!root) throw new Error('markmap：没有可渲染的标题或列表');
  const layout = layoutMarkmap(root);
  const colors = paletteFor(options.theme);
  const edge = edgeColor(options.theme);
  const bg = String(options.theme || '').includes('dark') ? '#0d1117' : '#ffffff';
  const fg = String(options.theme || '').includes('dark') ? '#c9d1d9' : '#24292f';

  const edgePaths = layout.edges.map(item => {
    const mid = Math.max(28, (item.x2 - item.x1) / 2);
    return '<path d="M' + item.x1 + ' ' + item.y1 + ' C' + (item.x1 + mid) + ' ' + item.y1 +
      ', ' + (item.x2 - mid) + ' ' + item.y2 + ', ' + item.x2 + ' ' + item.y2 + '" fill="none" stroke="' +
      edge + '" stroke-width="1.6" opacity=".8"/>';
  }).join('');

  const nodeMarkup = layout.nodes.map(node => {
    const pair = colors[node.depth % colors.length];
    const x = node.x;
    const y = node.y - NODE_H / 2;
    const label = truncate(node.text, node.w);
    return '<g class="mm-node" data-depth="' + node.depth + '">' +
      '<title>' + escapeXml(node.text) + '</title>' +
      '<rect x="' + x + '" y="' + y + '" width="' + node.w + '" height="' + NODE_H +
      '" rx="7" fill="' + pair[0] + '" stroke="' + edge + '" stroke-width="1"/>' +
      '<text x="' + (x + 10) + '" y="' + node.y + '" fill="' + pair[1] +
      '" font-size="12.5" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" ' +
      'dominant-baseline="middle">' + escapeXml(label) + '</text></g>';
  }).join('');

  return '<div class="me-markmap" data-markmap-nodes="' + layout.nodes.length + '">' +
    '<svg xmlns="http://www.w3.org/2000/svg" class="me-markmap-svg" width="' + layout.width +
    '" height="' + layout.height + '" viewBox="0 0 ' + layout.width + ' ' + layout.height +
    '" role="img" aria-label="Markmap 思维导图" style="background:' + bg + ';color:' + fg + '">' +
    '<g class="mm-edges">' + edgePaths + '</g><g class="mm-nodes">' + nodeMarkup + '</g></svg></div>';
}

/**
 * 注册表使用的渲染入口。返回 HTML 字符串，由 fence-block 统一写入。
 */
export function renderMarkmap(code, block, ctx = {}) {
  const html = markmapHtml(code, { theme: ctx.theme || '' });
  if (ctx.message) ctx.message('');
  return html;
}
