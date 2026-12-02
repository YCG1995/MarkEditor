/* CSV 解析与 Markdown 表格生成（纯函数，便于单测）。
   RFC 4180：引号包裹、双引号转义、CRLF/LF、字段内逗号与换行、UTF-8 BOM。 */

export function detectDelimiter(text) {
  const sample = String(text || '').replace(/^\uFEFF/, '').slice(0, 8192);
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"') {
      if (inQuotes && sample[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && Object.prototype.hasOwnProperty.call(counts, ch)) {
      counts[ch]++;
    }
  }
  let best = ',', bestN = 0;
  for (const [d, n] of Object.entries(counts)) if (n > bestN) { best = d; bestN = n; }
  return bestN > 0 ? best : ',';
}

export function parseCsv(text, options = {}) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const delimiter = options.delimiter || detectDelimiter(src);
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === delimiter) { row.push(field); field = ''; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
      continue;
    }
    field += ch;
  }
  // 末尾没有换行时补最后一行；仅有换行时不要产生空行
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  return { rows, delimiter };
}

function mdCell(value) {
  return String(value == null ? '' : value)
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '<br>');
}

export function toMarkdownTable(rows, options = {}) {
  if (!rows || !rows.length) return [];
  const header = options.header !== false;
  const cols = Math.max(1, ...rows.map(r => r.length));
  const pad = r => { const a = r.slice(); while (a.length < cols) a.push(''); return a; };
  const headerRow = header ? pad(rows[0]) : Array(cols).fill('');
  const body = header ? rows.slice(1).map(pad) : rows.map(pad);
  const lines = [
    '| ' + headerRow.map(mdCell).join(' | ') + ' |',
    '| ' + Array(cols).fill('---').join(' | ') + ' |',
  ];
  for (const r of body) lines.push('| ' + r.map(mdCell).join(' | ') + ' |');
  return lines;
}

export function csvToMarkdownTable(text, options = {}) {
  const { rows, delimiter } = parseCsv(text, options);
  const cols = rows.length ? Math.max(...rows.map(r => r.length)) : 0;
  const ragged = rows.some(r => r.length !== cols);
  return { lines: toMarkdownTable(rows, options), rows: rows.length, cols, ragged, delimiter };
}
