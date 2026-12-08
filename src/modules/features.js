import { editor, editorHost, $, $$, State, toast, markDirty, warnLog, unescapeHtml, escapeHtml, escapeAttr, imagePreviewSrc } from './core.js';
import { saveDraft } from './io/drafts.js';
import { relativePathParts, resolveRelativeFile, resolveRelativeImages } from './io/images.js';
import { openMdFile } from './io/workspace.js';
import { commitHistory, updateCurrentHistoryView } from './history.js';
import { headingPlainText } from './heading-text.js';
import { toggleMermaidEdit, toggleFenceEdit, buildMathInlineChildren, buildTextBlock, ensureCompactEditable, expandCompactBlock, isStrippedCompact } from './block-build.js';
import { toggleFenceFullscreen, closeFenceFullscreen, exportFenceSvg, adjustFenceZoom, resetFenceView, initFenceViewport } from './fence-actions.js';
import { copyText, filterStyle } from './line-type.js';
import { rerenderCode, scheduleMutate, editSource, focusBlock } from './caret.js';
import { readImageInsert } from './paste.js';
import { CurrentParseContext } from './inline-render.js';
import { on } from './events.js';
import { renderMath } from './tex.js';
import { parseImageSizeToken, imageSizeStyle } from './image-size.js';
import { updateTaskProgress } from './commands/outline.js';

/* ============================================================
   任务复选框 · 链接 · 图片 · 代码操作 · 公式块
   ============================================================ */
export function headingSlug(text){return String(text||'').trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu,'').replace(/\s+/g,'-').replace(/-+/g,'-');}
export function jumpToHeading(hash){const key=headingSlug(decodeURIComponent(String(hash||'').replace(/^#/,''))),target=$$('.heading',editor).find(h=>headingSlug(headingPlainText(h))===key);if(target){target.scrollIntoView({behavior:'smooth',block:'start'});return true;}return false;}
export async function openInternalLink(href){
  const [path,hash='']=String(href||'').split('#');if(!path)return jumpToHeading(hash);
  if(!/\.(md|markdown|txt)$/i.test(path)||(!State.workspaceRoot&&!State.dirHandle))return false;
  try{const parts=relativePathParts(path),fh=await resolveRelativeFile(path);if(await openMdFile(fh,parts.join('/'))&&hash)setTimeout(()=>jumpToHeading(hash),80);return true;}catch(e){toast('无法打开链接文件: '+(e.message||e));return true;}
}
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
/* 灯箱 */
export const Lightbox={scale:1,x:0,y:0,drag:false,px:0,py:0};
export function renderLightbox(){const img=$('#lightbox-img');img.style.transform='translate('+Lightbox.x+'px,'+Lightbox.y+'px) scale('+Lightbox.scale+')';$('#lightbox-zoom').textContent=Math.round(Lightbox.scale*100)+'%';}
export function resetLightbox(){Lightbox.scale=1;Lightbox.x=0;Lightbox.y=0;renderLightbox();}
export function openLightbox(src){$('#lightbox-img').src=src;resetLightbox();$('#lightbox').classList.add('show');}
export function closeLightbox(){$('#lightbox').classList.remove('show');Lightbox.drag=false;}

/* 公式编辑器 */
export function openMathEditor(mb){
  if(State.sourceMode)return;
  if(State.editingMath&&State.editingMath!==mb)commitMath(State.editingMath);
  State.editingMath=mb;
  const ta=$('.math-src-edit',mb);
  if(ta){
    mb.classList.add('editing');
    const out=$('.math-out',mb);if(out)out.style.display='none';
    ta.value=mb.dataset.tex||'';ta.hidden=false;ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);
    ta.onkeydown=ev=>{if(ev.key==='Enter'&&ev.shiftKey){ev.preventDefault();commitMath(mb);}else if(ev.key==='Escape'){ev.preventDefault();cancelMath(mb);}ev.stopPropagation();};
    ta.onblur=()=>commitMath(mb);
  }else{
    mb.classList.add('editing');mb.contentEditable='true';
    mb.textContent='$'+(mb.dataset.tex||'')+'$';
    mb.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();commitMath(mb);}else if(ev.key==='Escape'){ev.preventDefault();cancelMath(mb);}ev.stopPropagation();};
    mb.onblur=()=>commitMath(mb);
    setTimeout(()=>{
      if(!mb.isConnected)return;
      mb.focus();
      const r=document.createRange();r.selectNodeContents(mb);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
    },0);
  }
}
export function commitMath(mb){
  if(!mb||!mb.classList.contains('editing'))return;State.editingMath=null;
  const ta=$('.math-src-edit',mb);
  let raw='';
  if(ta&&!ta.hidden)raw=ta.value;
  else raw=mb.textContent;
  raw=raw.replace(/^\s*\$+|\$+\s*$/g,'').trim(); // 去除首尾空白和误输入的 $
  // 清空公式并提交 = 删除该公式节点；块公式删除后若文档已空则补一个可编辑段落。
  if(raw===''){
    const wasBlock=mb.classList.contains('math-block');
    mb.classList.remove('editing');
    if(ta){ta.hidden=true;ta.onkeydown=null;ta.onblur=null;}
    else{mb.contentEditable='false';mb.onkeydown=null;mb.onblur=null;}
    if(mb.parentNode)mb.remove();
    if(wasBlock){
      const top=Array.from(editor.children).filter(c=>c.classList&&c.classList.contains('md-block'));
      if(!top.length){const p=buildTextBlock('');editor.appendChild(p);focusBlock(p,0);}
    }
    markDirty();scheduleMutate();commitHistory('struct');saveDraft();return;
  }
  mb.dataset.tex=raw;mb.classList.remove('editing');
  if(ta){ta.hidden=true;ta.onkeydown=null;ta.onblur=null;}
  else{
    mb.contentEditable='false';
    mb.innerHTML=buildMathInlineChildren(raw,mb.classList.contains('math-block-inline'));
  }
  const out=$('.math-out',mb);if(out)out.innerHTML=renderMath(raw,mb.classList.contains('math-block')||mb.classList.contains('math-block-inline'));
  // 强制立即重绘
  if(out){out.style.display='none';void out.offsetHeight;out.style.display='';}
  commitHistory('struct');scheduleMutate();saveDraft();
}
export function cancelMath(mb){
  if(!mb||!mb.classList.contains('editing'))return;State.editingMath=null;
  const ta=$('.math-src-edit',mb),out=$('.math-out',mb);
  mb.classList.remove('editing');
  if(ta){ta.hidden=true;ta.onkeydown=null;ta.onblur=null;}
  else{
    mb.contentEditable='false';
    mb.innerHTML=buildMathInlineChildren(mb.dataset.tex||'',mb.classList.contains('math-block-inline'));
  }
  if(out)out.style.display='';
}

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_features() {
initFenceViewport();
editorHost.addEventListener('focusin',e=>{
  const b=e.target.closest&&e.target.closest('.md-block');
  if(b){expandCompactBlock(b);ensureCompactEditable(b);}
});
// 静息态复杂行内块只有渲染壳；鼠标落下前先恢复完整 marker，避免点击后选区落在错误节点。
editorHost.addEventListener('mousedown',e=>{
  const b=e.target.closest&&e.target.closest('.md-block');
  if(!b||!isStrippedCompact(b))return;
  if(e.target.closest&&e.target.closest('a,.md-img,.task-box,.math-inline,.math-block-inline,.footnote-ref'))return;
  expandCompactBlock(b);ensureCompactEditable(b);
},true);
editorHost.addEventListener('mousedown',e=>{
  const box=e.target.closest('.task-box');
  if(box){e.preventDefault();
    const li=box.closest('.list-item');const on=li.classList.toggle('checked');
    li.dataset.checked=on?'1':'';
    const marker=$('.block-prefix',li);
    if(marker)marker.textContent=marker.textContent.replace(/\[[ xX]\]/,on?'[x]':'[ ]');
    else if(li.dataset.prefix!==undefined)li.dataset.prefix=li.dataset.prefix.replace(/\[[ xX]\]/,on?'[x]':'[ ]');
    saveDraft();commitHistory('struct');updateTaskProgress();
  }
});
editorHost.addEventListener('click',e=>{
  const a=e.target.closest('a');
  if(a&&editor.contains(a)){
    if(a.dataset.target){e.preventDefault();const target=editor.querySelector('[id="'+a.dataset.target+'"]');if(target)target.scrollIntoView({behavior:'smooth',block:'start'});}
    else if(a.dataset.footnote){e.preventDefault();const target=document.getElementById('fn-'+a.dataset.footnote);if(target)target.scrollIntoView({behavior:'smooth',block:'center'});}
    else if(e.ctrlKey||e.metaKey){e.preventDefault();const href=a.getAttribute('href')||'';openInternalLink(href).then(done=>{if(!done)window.open(href,'_blank','noopener');});}
    else e.preventDefault();
    return;
  }
  const img=e.target.closest('.md-img img');
  if(img){
    e.preventDefault();
    const wrap=img.closest('.md-img')||img;
    if(!wrap.classList.contains('img-editing'))enterImageEdit(wrap);
    return;
  }
  const mt=e.target.closest('.mermaid-toggle');
  if(mt){e.preventDefault();toggleMermaidEdit(mt.closest('.mermaid-block'));return;}
  const ft=e.target.closest('.fence-toggle');
  if(ft){e.preventDefault();const fb=ft.closest('.fence-block');if(fb)toggleFenceEdit(fb);return;}
  const zoomOut=e.target.closest('.fence-zoom-out');
  if(zoomOut){e.preventDefault();adjustFenceZoom(zoomOut.closest('.fence-block'),-0.25);return;}
  const zoomIn=e.target.closest('.fence-zoom-in');
  if(zoomIn){e.preventDefault();adjustFenceZoom(zoomIn.closest('.fence-block'),0.25);return;}
  const zoomReset=e.target.closest('.fence-zoom-label');
  if(zoomReset){e.preventDefault();resetFenceView(zoomReset.closest('.fence-block'));return;}
  const full=e.target.closest('button.fence-full');
  if(full){e.preventDefault();toggleFenceFullscreen(full.closest('.fence-block'));return;}
  const svgExport=e.target.closest('.fence-export');
  if(svgExport){e.preventDefault();exportFenceSvg(svgExport.closest('.fence-block'));return;}
  const copy=e.target.closest('.code-copy');
  if(copy){e.preventDefault();
    const cb=copy.closest('.codeblock,.mermaid-block,.fence-block');
    if(!cb)return;
    const text=(cb.classList.contains('mermaid-block')||cb.classList.contains('fence-block'))?cb.dataset.code:$('code',cb).textContent;
    copyText(text).then(()=>toast('代码已复制')).catch(()=>toast('复制失败'));
    return;
  }
  const lang=e.target.closest('.code-lang');
  if(lang){e.preventDefault();
    const cb=lang.closest('.codeblock');if(!cb)return;const v=prompt('代码语言（如 javascript / python / go）',cb.dataset.lang||'');
    if(v!==null){cb.dataset.lang=v.trim();lang.textContent=v.trim()||'plain text';rerenderCode(cb,$('code',cb).textContent);commitHistory('struct');saveDraft();}
    return;
  }
  const mb=e.target.closest('.math-block,.math-inline');
  if(mb&&!e.target.closest('.math-inline.editing,.math-src-edit')){openMathEditor(mb);}
  const tocA=e.target.closest('.toc-block a');
  if(tocA){e.preventDefault();const idx=Number(tocA.dataset.target);const t=$$('.heading',editor)[idx];if(t)t.scrollIntoView({behavior:'smooth',block:'start'});}
});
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
$('#lightbox').addEventListener('click',e=>{if(e.target.id==='lightbox')closeLightbox();});
$('#lightbox').addEventListener('dblclick',e=>{if(e.target.id==='lightbox-img'){e.preventDefault();resetLightbox();}});
$('#lightbox').addEventListener('wheel',e=>{
  e.preventDefault();const old=Lightbox.scale,next=Math.max(.1,Math.min(8,old*Math.exp(-e.deltaY*.0015)));if(next===old)return;
  const cx=window.innerWidth/2,cy=window.innerHeight/2,rx=e.clientX-cx,ry=e.clientY-cy;
  Lightbox.x=rx-(rx-Lightbox.x)*(next/old);Lightbox.y=ry-(ry-Lightbox.y)*(next/old);Lightbox.scale=next;renderLightbox();
},{passive:false});
$('#lightbox-img').addEventListener('pointerdown',e=>{e.preventDefault();Lightbox.drag=true;Lightbox.px=e.clientX;Lightbox.py=e.clientY;$('#lightbox').classList.add('dragging');e.target.setPointerCapture(e.pointerId);});
$('#lightbox-img').addEventListener('pointermove',e=>{if(!Lightbox.drag)return;Lightbox.x+=e.clientX-Lightbox.px;Lightbox.y+=e.clientY-Lightbox.py;Lightbox.px=e.clientX;Lightbox.py=e.clientY;renderLightbox();});
$('#lightbox-img').addEventListener('pointerup',e=>{Lightbox.drag=false;$('#lightbox').classList.remove('dragging');try{e.target.releasePointerCapture(e.pointerId);}catch(err){}});
document.addEventListener('keydown',e=>{
  const block=$('.fence-block.fence-full');
  if(!block)return;
  if(e.key==='Escape'){e.preventDefault();closeFenceFullscreen();return;}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='+'||e.key==='='){e.preventDefault();adjustFenceZoom(block,0.25);}
  else if(e.key==='-'||e.key==='_'){e.preventDefault();adjustFenceZoom(block,-0.25);}
  else if(e.key==='0'){e.preventDefault();resetFenceView(block);}
},true);
}
on('load:after-structure',()=>closeFenceFullscreen());
on('math:open',mb=>openMathEditor(mb));
