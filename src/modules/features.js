/* features.js — 交互特性门面：保留既有导出集合与 bootstrap_features()，实现拆分到 ./features/*。 */
import { editor, editorHost, $, $$, toast } from './core.js';
import { saveDraft } from './io/drafts.js';
import { toggleMermaidEdit, toggleFenceEdit, ensureCompactEditable, expandCompactBlock, isStrippedCompact } from './block-build.js';
import { toggleFenceFullscreen, closeFenceFullscreen, exportFenceSvg, adjustFenceZoom, resetFenceView, initFenceViewport } from './fence-actions.js';
import { copyText } from './line-type.js';
import { rerenderCode } from './caret.js';
import { commitHistory } from './history.js';
import { updateTaskProgress } from './commands/outline.js';
import { on } from './events.js';
import { openInternalLink } from './features/links.js';
import { enterImageEdit, bindImageContextMenu } from './features/image.js';
import { bindLightboxEvents } from './features/lightbox.js';
import { openMathEditor } from './features/math-editor.js';

export { headingSlug, jumpToHeading, openInternalLink } from './features/links.js';
export { ctxImgWrap, getImgZoom, setImgZoom, copyImageClipboard, pasteImageClipboard, parseImageMarkdown, buildImageInlineChildren, commitImage, cancelImage, enterImageEdit } from './features/image.js';
export { Lightbox, renderLightbox, resetLightbox, openLightbox, closeLightbox } from './features/lightbox.js';
export { openMathEditor, commitMath, cancelMath } from './features/math-editor.js';

/* ============================================================
   任务复选框 · 链接 · 图片 · 代码操作 · 公式块
   ============================================================ */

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
bindImageContextMenu();
bindLightboxEvents();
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