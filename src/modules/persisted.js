/* 持久化文本投影：把 DOM/源码视图统一成可保存的 Markdown。
   这是唯一需要同时依赖 core、serialize 和 image-codec 的薄层；
   core 通过 bindPersistedMd 接收实现，从而保持纯底层模块。 */
import { State, sourceArea, bindPersistedMd } from './core.js';
import { serialize } from './serialize.js';
import { decodeImages } from './commands/image-codec.js';
import { convertLineEndings } from './easy-modify.js';

function persistedMd(){
  const md=State.sourceMode?decodeImages(sourceArea.value):serialize();
  const fallback=State.settings&&State.settings.markdown&&State.settings.markdown.eol;
  const eol=State.eol||fallback;
  return eol==='crlf'||eol==='lf'?convertLineEndings(md,eol):md;
}
bindPersistedMd(persistedMd);
