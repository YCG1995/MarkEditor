/* features/image.js — 图片缩放/剪贴板/源码编辑/右键菜单与 Markdown 解析。 */
import { editorHost, $, State, toast, markDirty, warnLog, unescapeHtml, escapeHtml, escapeAttr, imagePreviewSrc } from '../core.js';
import { saveDraft } from '../io/drafts.js';
import { resolveRelativeImages } from '../io/images.js';
import { commitHistory, updateCurrentHistoryView } from '../history.js';
import { copyText, filterStyle } from '../line-type.js';
import { scheduleMutate, editSource } from '../caret.js';
import { readImageInsert } from '../paste.js';
import { CurrentParseContext } from '../inline-render.js';
import { parseImageSizeToken, imageSizeStyle } from '../image-size.js';
import { openLightbox } from './lightbox.js';

/* 图片右键菜单：查看 / 复制 / 缩放 / 编辑 / 删除 */
export let ctxImgWrap=null;
export function getImgZoom(wrap){
  const im=$('img',wrap);if(!im)return 1;
  if(im.style.zoom){const raw=im.style.zoom,z=parseFloat(raw)/(raw.includes('%')?100:1);return isNaN(z)?1:z;}
  return 1;
}
export function setImgZoom(wrap,z,opts={}){
  const im=$('img',wrap);if(!im)return;
  if(z>=0.99&&z<=1.01)im.style.zoom='';
  else im.style.zoom=Math.round(z*100)+'%';
  if(opts.silent)return;
  markDirty();scheduleMutate();commitHistory('struct');
  toast('图片缩放：'+Math.round(z*100)+'%');
}
export async function copyImageClipboard(wrap){
  const im=$('img',wrap),md=wrap&&wrap.dataset.md||'';State.imageClipboard=md;if(!im)return false;
  try{
    const r=await fetch(im.src);if(!r.ok)throw new Error('读取图片失败');let blob=await r.blob();
    if(blob.type!=='image/png'){
      const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
      blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('图片转换失败')),'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);return true;
  }catch(err){try{await navigator.clipboard.writeText(md);}catch(e){}warnLog('系统图片剪贴板不可用，已保留内部图片剪贴板:',err);return !!md;}
}
export async function pasteImageClipboard(){
  try{if(navigator.clipboard.read){for(const item of await navigator.clipboard.read()){const type=item.types.find(t=>t.startsWith('image/'));if(type){await readImageInsert(await item.getType(type));return true;}}}}
  catch(err){warnLog('读取系统图片剪贴板失败，尝试内部剪贴板:',err);}
  if(State.imageClipboard){editSource(State.imageClipboard);toast('已粘贴图片');return true;}toast('剪贴板中没有图片');return false;
}
/* 图片 Markdown 解析：支持 ![alt](url "title") / ![alt][id] / <img ...> */
export function parseImageMarkdown(md){
  const s=String(md||'').trim();
  if(!s)return null;
  // 1) 原始 HTML <img ...>
  if(/^<img\b/i.test(s)){
    const src=(s.match(/\ssrc=["']([^"']*)["']/i)||[])[1]||'';
    const alt=(s.match(/\salt=["']([^"']*)["']/i)||[])[1]||'';
    const style=(s.match(/\sstyle=["']([^"']*)["']/i)||[])[1]||'';
    return {md:s,alt,src,style:filterStyle(style)};
  }
  // 2) 引用式 ![alt][id]
  const ref=s.match(/^!\[([^\]]*)\]\[([^\]]*)\]$/);
  if(ref){
    const id=(ref[2]||ref[1]||'').trim();
    const r=CurrentParseContext&&CurrentParseContext.references[id.toLowerCase()];
    const src=r&&r.url?r.url:'';
    return {md:s,alt:unescapeHtml(ref[1])||'',src,style:''};
  }
  // 3) 行内 ![alt](url "title" =300x200)
  const m=s.match(/^!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?([\s\S]*)\)$/);
  if(m){
    const tail=m[3]||'';
    const sizeMatch=tail.match(/(?:^|\s)(=[0-9]*[xX][0-9]*)(?=\s|$)/);
    const size=parseImageSizeToken(sizeMatch?sizeMatch[1]:'');
    return {md:s,alt:unescapeHtml(m[1])||'',src:m[2]||'',style:imageSizeStyle(size),size:size?size.raw:''};
  }
  return null;
}
/* 生成 .md-img 内部子元素 */
export function buildImageInlineChildren(parsed){
  if(!parsed)return '';
  return '<span class="md-src md-hidden" contenteditable="false">'+escapeHtml(parsed.md)+'</span><img src="'+escapeAttr(imagePreviewSrc(parsed.src))+'" alt="'+escapeAttr(parsed.alt)+'" style="'+escapeAttr(parsed.style)+'" loading="lazy">';
}
/* 提交图片编辑 */
export function commitImage(wrap){
  if(!wrap||!wrap.classList.contains('img-editing'))return;State.editingImg=null;
  const newMd=wrap.textContent.trim();
  wrap.classList.remove('img-editing');
  wrap.contentEditable='false';wrap.onkeydown=null;wrap.onblur=null;
  if(newMd===''){
    wrap.remove();
    markDirty();scheduleMutate();commitHistory('struct');return;
  }
  const parsed=parseImageMarkdown(newMd);
  if(parsed){
    wrap.dataset.md=parsed.md;
    wrap.dataset.mdSize=parsed.size||'';
    wrap.innerHTML=buildImageInlineChildren(parsed);
  }else{
    const old=parseImageMarkdown(wrap.dataset.md)||{md:wrap.dataset.md||'',alt:'',src:'',style:'',size:''};
    wrap.dataset.mdSize=old.size||'';
    wrap.innerHTML=buildImageInlineChildren(old);
  }
  if(State.dirHandle||State.workspaceRoot)resolveRelativeImages();
  markDirty();scheduleMutate();commitHistory('struct');saveDraft();
}
/* 取消图片编辑 */
export function cancelImage(wrap){
  if(!wrap||!wrap.classList.contains('img-editing'))return;State.editingImg=null;
  wrap.classList.remove('img-editing');
  wrap.contentEditable='false';wrap.onkeydown=null;wrap.onblur=null;
  const old=parseImageMarkdown(wrap.dataset.md)||{md:wrap.dataset.md||'',alt:'',src:'',style:'',size:''};
  wrap.dataset.mdSize=old.size||'';
  wrap.innerHTML=buildImageInlineChildren(old);
}
/* 图片源码编辑：点击图片 -> 就地显示并编辑 Markdown 源码；失焦/Enter 时提交 */
export function enterImageEdit(wrap){
  if(State.sourceMode)return;
  if(State.editingImg&&State.editingImg!==wrap)commitImage(State.editingImg);
  if(wrap.classList.contains('img-editing'))return;
  State.editingImg=wrap;
  wrap.classList.add('img-editing');
  wrap.contentEditable='true';
  wrap.textContent=wrap.dataset.md||'';
  wrap.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commitImage(wrap);}else if(e.key==='Escape'){e.preventDefault();cancelImage(wrap);}e.stopPropagation();};
  wrap.onblur=()=>commitImage(wrap);
  setTimeout(()=>{
    if(!wrap.isConnected)return;
    wrap.focus();
    const r=document.createRange();r.selectNodeContents(wrap);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
  },0);
}

export function bindImageContextMenu(){
  editorHost.addEventListener('contextmenu',e=>{
    const wrap=e.target.closest('.md-img');
    if(!wrap){$('#img-ctx-menu').classList.remove('show');return;}
    e.preventDefault();e.stopImmediatePropagation();
    ctxImgWrap=wrap;
    const menu=$('#img-ctx-menu');
    $('#ctx-zoom-parent').classList.remove('sub-open');
    menu.classList.add('show');
    menu.style.left='0px';menu.style.top='0px';
    const r=menu.getBoundingClientRect();
    const ml=Math.max(8,Math.min(e.clientX,window.innerWidth-r.width-8));
    // 下方空间不足时整体上移，保证菜单和子菜单都在视口内。
    const mt=Math.max(8,Math.min(e.clientY,window.innerHeight-r.height-8));
    // 右侧空间不足时子菜单向左展开
    $('#ctx-zoom-parent').classList.toggle('sub-left',ml+r.width+135>window.innerWidth);
    menu.style.left=ml+'px';
    menu.style.top=mt+'px';
  });
  $('#img-ctx-menu').addEventListener('mousedown',e=>e.preventDefault());
  $('#img-ctx-menu').addEventListener('click',async e=>{
    updateCurrentHistoryView();
    const subItem=e.target.closest('.ctx-submenu .ctx-item');
    if(subItem){
      // 点击了子菜单内的缩放级别
      e.stopPropagation();
      if(!ctxImgWrap)return;
      const act=subItem.dataset.act;
      $('#img-ctx-menu').classList.remove('show');
      $('#ctx-zoom-parent').classList.remove('sub-open');
      if(act==='zoom')setImgZoom(ctxImgWrap,parseFloat(subItem.dataset.val||'1'));
      return;
    }
    const item=e.target.closest('.ctx-item');
    if(!item||!ctxImgWrap)return;
    // 父级"缩放"无 data-act：切换子菜单（触摸设备）
    if(item.classList.contains('has-sub')){
      e.stopPropagation();
      item.classList.toggle('sub-open');
      return;
    }
    const act=item.dataset.act;
    const im=$('img',ctxImgWrap);
    const menu=$('#img-ctx-menu');
    menu.classList.remove('show');
    switch(act){
      case 'view': if(im)openLightbox(im.src);break;
      case 'cut':{
        const wrap=ctxImgWrap;if(await copyImageClipboard(wrap)){wrap.remove();ctxImgWrap=null;markDirty();scheduleMutate();commitHistory('struct');toast('已剪切图片');}else toast('剪切失败');break;
      }
      case 'copy': if(await copyImageClipboard(ctxImgWrap))toast('已复制图片');else toast('复制失败');break;
      case 'copy-md':
        State.imageClipboard=ctxImgWrap.dataset.md||'';copyText(State.imageClipboard).catch(()=>{});toast('已复制 Markdown');break;
      case 'paste':await pasteImageClipboard();break;
      case 'edit': enterImageEdit(ctxImgWrap);break;
      case 'delete':
        ctxImgWrap.remove();ctxImgWrap=null;
        markDirty();scheduleMutate();commitHistory('struct');toast('已删除图片');break;
    }
  });
}