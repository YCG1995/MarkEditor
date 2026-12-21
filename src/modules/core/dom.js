/* core/dom.js — 编辑器根节点、页面节点引用与图片预览辅助。 */
import { $, $$ } from '../ui/dom.js';
import { State } from './state.js';
import { EMPTY_IMAGE_SRC } from './constants.js';
export { $, $$ };

export const paper=$('#paper'),paperScroll=$('#paper-scroll'),sourceArea=$('#source-area');
/* 稳定宿主：每篇文档的 #editor 根节点在它内部换入换出，事件监听只绑一次。 */
const initialEditor=$('#editor');
let host=initialEditor;
if(initialEditor&&initialEditor.parentNode){
  host=document.createElement('div');host.id='editor-host';
  initialEditor.parentNode.insertBefore(host,initialEditor);host.appendChild(initialEditor);
}
export let editor=initialEditor;
export const editorHost=host;
export function setEditorRoot(el){
  editor=el;
  if(globalThis.ME)globalThis.ME.editor=el;
}
export function imagePreviewSrc(url){
  const value=String(url||'').trim();
  if((State.dirHandle||State.workspaceRoot)&&(!/^(?:https?:|data:|blob:|file:|#)/i.test(value)))return EMPTY_IMAGE_SRC;
  return value;
}
// 判断是否有图片仍需 resolveRelativeImages 处理（相对路径 -> object URL）。
// EMPTY_IMAGE_SRC 本身是 data: URL，简单的 /^data:/ 测试会误判其已解析。
export function isUnresolvedImageWrap(w){
  const im=$('img',w);if(!im)return false;
  const src=im.getAttribute('src')||'';
  if(src===EMPTY_IMAGE_SRC)return true;
  return !/^(?:blob:|data:|https?:|file:|#)/i.test(src);
}
export function hasUnresolvedImages(){return $$('.md-img').some(isUnresolvedImageWrap);}