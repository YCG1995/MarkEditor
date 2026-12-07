/* Markdown 静态检查：纯函数，返回可定位的问题列表。
   规则保持保守：只报告高置信度问题，避免把合法 Markdown 误判为错误。 */

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };

function normalize(text) {
  return String(text == null ? '' : text).replace(/\r\n?/g, '\n');
}

function splitTableRow(line) {
  const cells = [];
  let current = '';
  let escaped = false;
  for (const ch of line) {
    if (escaped) { current += ch; escaped = false; continue; }
    if (ch === '\\') { escaped = true; current += ch; continue; }
    if (ch === '|') { cells.push(current.trim()); current = ''; continue; }
    current += ch;
  }
  cells.push(current.trim());
  if (cells.length && cells[0] === '') cells.shift();
  if (cells.length && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

function stripHeading(text) {
  return String(text || '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`=]/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function add(issues, line, column, code, severity, message, hint = '') {
  issues.push({ line, column, code, severity, message, hint });
}

function scanFenceState(lines) {
  const inFence = new Array(lines.length).fill(false);
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (open) {
      inFence[i] = true;
      if (m && m[1][0] === open.char && m[1].length >= open.len && !m[2].trim()) open = null;
    } else if (m) {
      open = { char: m[1][0], len: m[1].length, line: i };
      inFence[i] = true;
    }
  }
  return { inFence, open };
}

export function lintMarkdown(text) {
  const source = normalize(text);
  const lines = source.split('\n');
  const issues = [];
  let start = 0;

  // Front Matter：只检查文件开头的 --- 是否有闭合。
  if (lines[0] && lines[0].trim() === '---') {
    let closed = -1;
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---' || lines[i].trim() === '...') { closed = i; break; }
    }
    if (closed < 0) add(issues, 1, 1, 'frontmatter-unclosed', 'error', 'Front Matter 没有闭合', '在文件开头补充一行 --- 结束 Front Matter');
    else start = closed + 1;
  }

  const { inFence, open } = scanFenceState(lines);
  if (open) add(issues, open.line + 1, 1, 'fence-unclosed', 'error', '代码围栏没有闭合', '补上与开头同类型、同长度的围栏（``` 或 ~~~）');

  const headingStack = [];
  const seenHeadings = new Map();
  let previousHeading = null;

  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    if (inFence[i]) continue;

    const heading = /^(#{1,6})(?:[ \t]+(.*))?$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const title = stripHeading((heading[2] || '').replace(/[ \t]+#+[ \t]*$/, ''));
      if (!title) add(issues, lineNo, 1, 'heading-empty', 'warning', '标题内容为空', '补充标题文字，或删除这行');
      if (previousHeading != null && level > previousHeading + 1) {
        add(issues, lineNo, 1, 'heading-jump', 'warning', `标题从 H${previousHeading} 跳到 H${level}`, `建议改为 H${previousHeading + 1}，保持层级连续`);
      }
      if (title) {
        const key = level + ':' + title.toLowerCase();
        if (seenHeadings.has(key)) {
          add(issues, lineNo, 1, 'heading-duplicate', 'warning', `重复的 H${level} 标题：${title}`, `与第 ${seenHeadings.get(key)} 行标题重复，建议改名或合并`);
        } else {
          seenHeadings.set(key, lineNo);
        }
      }
      headingStack.length = level - 1;
      headingStack.push({ level, title, line: lineNo });
      previousHeading = level;
      continue;
    }

    if (line.trim()) {
      // 空链接与空图片替代文本
      if (/\[[^\]]*\]\(\s*\)/.test(line)) {
        add(issues, lineNo, Math.max(1, line.indexOf('](') + 1), 'link-empty', 'warning', '链接地址为空', '补充 URL，或删除这对方括号');
      }
      if (/!\[\]\([^)]+\)/.test(line)) {
        add(issues, lineNo, Math.max(1, line.indexOf('![](') + 1), 'image-alt-empty', 'info', '图片缺少替代文本', '在 ![]() 的方括号中补充图片描述');
      }
      if (/(^|[^\\])\[[^\]]*\]\s+\((?:[^)]*)\)/.test(line)) {
        add(issues, lineNo, 1, 'link-space', 'warning', '链接文本与括号之间多了空格', '写成 [文本](url)，不要在中括号和圆括号之间留空格');
      }
      if (/(^|[^\\])(?:^|[^:])\/\/[^\s)]+/.test(line) && !/\]\([^)]*\)/.test(line)) {
        // 裸 URL 只做 info，不影响渲染。
        add(issues, lineNo, 1, 'link-bare', 'info', '存在裸链接', '可改为 [描述](URL)，导出时更稳定');
      }
      if (/[ \t]$/.test(line) && !/[ \t]{2,}$/.test(line)) {
        add(issues, lineNo, line.length, 'trailing-space', 'info', '行尾有 1 个多余空格', '删除行尾空格；需要换行时使用两个空格或空行');
      }
      if (/\t/.test(line) && !/^[\t ]*(?:[-*+]|\d+[.)])\s/.test(line)) {
        add(issues, lineNo, line.indexOf('\t') + 1, 'tab-indent', 'info', '正文中包含制表符', '建议统一使用空格缩进');
      }
    }
  }

  // 表格：表头与分隔行列数不一致，或数据行列数不一致。
  for (let i = 0; i < lines.length - 1; i++) {
    if (inFence[i]) continue;
    const sep = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes('|');
    if (!sep || !/\|/.test(lines[i])) continue;
    const header = splitTableRow(lines[i]);
    const divider = splitTableRow(lines[i + 1]);
    if (header.length !== divider.length) {
      add(issues, i + 2, 1, 'table-divider', 'error', `表头有 ${header.length} 列，分隔行有 ${divider.length} 列`, '让表头、分隔行和每行数据的列数一致');
    }
    for (let j = i + 2; j < lines.length; j++) {
      if (inFence[j] || !lines[j].trim() || !/\|/.test(lines[j])) break;
      const row = splitTableRow(lines[j]);
      if (row.length !== header.length) {
        add(issues, j + 1, 1, 'table-row', 'warning', `表格第 ${j - i} 行有 ${row.length} 列，表头有 ${header.length} 列`, '补齐或删除多余的单元格');
      }
    }
    i += 1;
  }

  issues.sort((a, b) => a.line - b.line || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.column - b.column);
  return issues;
}

export function lintSummary(issues) {
  const list = Array.isArray(issues) ? issues : [];
  return {
    total: list.length,
    error: list.filter(i => i.severity === 'error').length,
    warning: list.filter(i => i.severity === 'warning').length,
    info: list.filter(i => i.severity === 'info').length,
  };
}

/* ============================================================
   安全自动修复：只改“高置信度且不改变语义”的问题。
   表格列数、空链接、空标题等需要人工判断，保留在问题面板中。
   ============================================================ */
export const FIXABLE_LINT_CODES = Object.freeze([
  'trailing-space',
  'tab-indent',
  'link-space',
  'heading-jump'
]);
const FIXABLE_SET = new Set(FIXABLE_LINT_CODES);

export function isLintFixable(issueOrCode) {
  const code = typeof issueOrCode === 'string' ? issueOrCode : issueOrCode && issueOrCode.code;
  return FIXABLE_SET.has(code);
}

function headingLevel(line) {
  const m = /^(#{1,6})(?:[ \t]+|$)/.exec(line);
  return m ? m[1].length : 0;
}

function setHeadingLevel(line, level) {
  const m = /^(#{1,6})(.*)$/.exec(line);
  if (!m) return line;
  return '#'.repeat(Math.max(1, Math.min(6, level))) + m[2];
}

function removeOneTrailingSpace(line) {
  return /[ \t]$/.test(line) ? line.slice(0, -1) : line;
}

export function fixMarkdown(text, issues) {
  const source = normalize(text);
  const lines = source.split('\n');
  const allIssues = Array.isArray(issues) ? issues : lintMarkdown(source);
  const wanted = new Map();
  for (const issue of allIssues) {
    if (!isLintFixable(issue)) continue;
    if (!wanted.has(issue.line)) wanted.set(issue.line, []);
    wanted.get(issue.line).push(issue);
  }
  const { inFence } = scanFenceState(lines);
  let start = 0;
  if (lines[0] && lines[0].trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---' || lines[i].trim() === '...') { start = i + 1; break; }
    }
  }
  let previousHeading = 0;
  const fixed = [];
  for (let i = 0; i < lines.length; i++) {
    if (i < start || inFence[i]) continue;
    const lineIssues = wanted.get(i + 1) || [];
    const codes = new Set(lineIssues.map(issue => issue.code));
    const before = lines[i];
    let line = before;
    const applied = new Set();

    if (codes.has('heading-jump')) {
      const level = headingLevel(line);
      if (level && previousHeading && level > previousHeading + 1) {
        line = setHeadingLevel(line, previousHeading + 1);
        applied.add('heading-jump');
      }
    }
    if (codes.has('link-space')) {
      const next = line.replace(/(\[[^\]\n]*\])\s+\(/g, '$1(');
      if (next !== line) { line = next; applied.add('link-space'); }
    }
    if (codes.has('tab-indent')) {
      const next = line.replace(/\t/g, '  ');
      if (next !== line) { line = next; applied.add('tab-indent'); }
    }
    if (codes.has('trailing-space')) {
      const next = removeOneTrailingSpace(line);
      if (next !== line) { line = next; applied.add('trailing-space'); }
    }
    if (line !== before) {
      lines[i] = line;
      for (const issue of lineIssues) if (applied.has(issue.code)) fixed.push(issue);
    }
    const level = headingLevel(line);
    if (level) previousHeading = level;
  }
  const next = lines.join('\n');
  return {
    text: next,
    fixed,
    remaining: lintMarkdown(next),
    changed: next !== source
  };
}
