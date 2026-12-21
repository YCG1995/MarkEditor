/* 表格行纯函数：分列、对齐解析与 Markdown 行拼接。 */

/**
 * 拆分 Markdown 表格行。
 * 保留源码模式光标标记（\uE000/\uE001）在单元格文本中，忽略首尾外层管道；
 * 处理 \| 转义与成对反引号代码跨度屏蔽，并将单元格内的 \| 还原为 |。
 * 注意：markdown-lint 的简化分列语义不同（不屏蔽反引号、保留 \|），未合并到这里。
 */
export function splitTableRow(line) {
  let s = line.trim();
  // 源码模式的光标标记（\uE000/\uE001）可能出现在行的最前/最后；
  // 定位外层 | 时忽略它们以免产生幻影单元格，
  // 但保留在单元格文本中以便光标重映射。
  const lead = (s.match(/^[\uE000\uE001]*/) || [''])[0];
  let body = s.slice(lead.length);
  if (body.startsWith('|')) body = body.slice(1);
  s = lead + body;
  const trail = (s.match(/[\uE000\uE001]+$/) || [''])[0];
  let core = s.slice(0, s.length - trail.length);
  if (core.endsWith('|') && !core.endsWith('\\|')) core = core.slice(0, -1);
  s = core + trail;
  const cells = []; let cur = '', escaped = false, ticks = 0;
  // 未被反斜杠转义的反引号若不成对（如快捷键文本 Ctrl+Shift+`），则不启用代码跨度屏蔽：
  // 否则单个孤立反引号会让 ticks 停在非零状态，吞掉其后所有真正的列分隔符 |，
  // 造成列错位，并在每次源码/渲染往返时把分列 | 不断转义累积进单元格（表格越来越多 |）。
  let backticks = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '`') { let sl = 0; for (let j = i - 1; j >= 0 && s[j] === '\\'; j--) sl++; if (sl % 2 === 0) backticks++; }
  }
  const ticksEnabled = backticks % 2 === 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]; if (escaped) { cur += ch; escaped = false; continue; } if (ch === '\\') { cur += ch; escaped = true; continue; }
    if (ch === '`') {
      if (ticksEnabled) { let n = 1; while (s[i + n] === '`') n++; ticks = ticks === n ? 0 : (ticks ? ticks : n); cur += ch.repeat(n); i += n - 1; }
      else cur += ch;
      continue;
    }
    if (ch === '|' && (ticksEnabled ? !ticks : true)) { cells.push(cur.replace(/\\\|/g, '|').trim()); cur = ''; } else cur += ch;
  }
  cells.push(cur.replace(/\\\|/g, '|').trim()); return cells;
}

/** 解析表格分隔单元格的对齐标记：:-- -> left，:-: -> center，--: -> right。 */
export function parseTableAlign(cell) {
  const s = String(cell || '').trim();
  const l = s.startsWith(':'), r = s.endsWith(':');
  return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
}

/** 拼接 Markdown 表格行；空单元格不补额外空格。 */
export function formatTableRow(cells) {
  return '|' + cells.map(c => c ? ' ' + c + ' ' : ' ').join('|') + '|';
}