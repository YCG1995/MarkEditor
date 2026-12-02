/* 标题纯文本：从标题 DOM 提取不带 # 前缀的文本，供大纲/TOC/跳转共用。 */
import { nodeToMd } from './serialize.js';
export function headingPlainText(h){return nodeToMd(h).replace(/^#+\s/,'')||'(空标题)';}
