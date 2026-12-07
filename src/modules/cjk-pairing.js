/* 中文标点配对：只负责“字符决策”，不直接操作 DOM。
   输入管线拿它判断是否要插入闭合符号，单元测试也能脱离浏览器验证。 */

export const ASCII_PAIRS = Object.freeze({
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
  '`': '`'
});

export const CJK_PAIRS = Object.freeze({
  '（': '）',
  '【': '】',
  '《': '》',
  '「': '」',
  '『': '』',
  '〈': '〉',
  '〔': '〕',
  '〖': '〗',
  '“': '”',
  '‘': '’'
});

export const PAIRS = Object.freeze({ ...ASCII_PAIRS, ...CJK_PAIRS });

/* 中文括号/书名号和中文引号一律配对；ASCII 引号仍按右侧上下文判断，
   避免英文 don't 被写成 don''t。 */
export const ALWAYS_PAIR = new Set(['(', '[', '{', '（', '【', '《', '「', '『', '〈', '〔', '〖', '“', '‘']);
export const QUOTE_CHARS = new Set(['"', "'", '`']);
export const CLOSING_CHARS = new Set(Object.values(PAIRS));

const RIGHT_CONTEXT_RE = /[\s\u0000-\u001f)\]}>，。、；：！？）】》」』〉〕〗”’]/u;

export function isPairOpen(char) {
  return Object.prototype.hasOwnProperty.call(PAIRS, char);
}

export function shouldPair(char, { selectionLength = 0, rightChar = '' } = {}) {
  if (!isPairOpen(char)) return false;
  if (selectionLength > 0) return true;
  if (ALWAYS_PAIR.has(char)) return true;
  if (QUOTE_CHARS.has(char)) return !rightChar || RIGHT_CONTEXT_RE.test(rightChar);
  return false;
}

export function shouldSkipClosing(char, rightChar = '') {
  return CLOSING_CHARS.has(char) && char === rightChar;
}
