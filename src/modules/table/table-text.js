/* 表格文本纯函数：单元格源文本转义与纯值转字符串。
   注意：serialize 的 DOM cellText(cell) 依赖 nodeToMd 与 WeakMap 缓存，语义不同，保留在 serialize.js。 */

/** 将单元格文本转义为可写入 Markdown 表格的源文本。 */
export function escapeCellSource(s) {
  return String(s).replace(/\n/g, '<br>').replace(/\|/g, '\\|');
}

/** 将任意纯值单元格规范为字符串，null/undefined 转为空串。 */
export function cellTextValue(value) {
  return String(value == null ? '' : value);
}