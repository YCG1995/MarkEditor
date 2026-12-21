/* commands/view.js — 视图模式、显示设置与缩放/页面宽度。 */
import { $, State, editor, paper, paperScroll, sourceArea, toast, warnLog, applyAppearance, lsSet } from '../core.js';
import { activeBlock, focusBlock, invalidateTextNodes, editableRoot, typewriterScroll, afterImmediate } from '../caret.js';
import { loadMarkdown } from '../parser.js';
import { ensureTrailingParagraph, topBlocks, serialize } from '../serialize.js';
import { updateCurrentHistoryView, restoreEditorView, anchorFromCanonicalPos } from '../history.js';
import { selectionViewportY, textareaCaretY, canonicalBlockRanges, visibleCanonicalBookmark } from '../geometry.js';
import { decodeProjection, decodeImages, encodeImages, canonicalToDisplayOffset } from './image-codec.js';
import { saveDraft } from '../io.js';
import { invalidateHeadingOffsets, updateHeadingNumbering } from './outline.js';
import { refreshMenuChecks } from './menus.js';

export function toggleSidebar(){
  const sb=$('#sidebar');sb.classList.toggle('collapsed');
  const collapsed=sb.classList.contains('collapsed');
  lsSet('me-sidebar',collapsed?'1':'0');
  const sbt=$('#st-sidebar');if(sbt)sbt.classList.toggle('on',!collapsed);
  const bd=$('#sb-backdrop');
  if(bd)bd.classList.toggle('show',!collapsed&&window.matchMedia('(max-width:820px)').matches);
  invalidateHeadingOffsets();
}
export function restoreCanonicalMarkers(canonical,start,end,oldY){
  // 光标标记是私有区字符；落在缩进代码或列表内围栏中时会破坏 Markdown 的缩进/容器判定，
  // 解析后再序列化会多出 4 空格或丢掉列表缩进。此类结构改用无标记重建，再按 canonical
  // 偏移恢复块级光标；视觉光标位置可能有少量偏差，但内容与围栏结构不被改写。
  const codeSensitive=/(^|\n)( {4}|\t)/.test(canonical)||/(^|\n)[ \t]+(`{3,}|~{3,})/.test(canonical);
  if(codeSensitive){
    loadMarkdown(canonical,true);State._serDirty=true;paper.classList.remove('source');State.sourceMode=false;ensureTrailingParagraph();
    const pos={start:Math.max(0,start),end:Math.max(0,end)};
    try{restoreEditorView({mode:'render',pos,anchor:anchorFromCanonicalPos(pos),scroll:oldY},{preserveScroll:true});}catch(err){warnLog('代码块光标恢复失败:',err);}
    return;
  }
  const A='\uE000',B='\uE001',collapsed=start===end,marked=canonical.slice(0,end)+(collapsed?'':B)+canonical.slice(end);const withStart=marked.slice(0,start)+A+marked.slice(start);
  loadMarkdown(withStart,true);State._serDirty=true;paper.classList.remove('source');State.sourceMode=false;ensureTrailingParagraph();
  requestAnimationFrame(()=>placeCanonicalMarkers(collapsed,oldY));
}
// 标记删除后若文本节点变空（光标原本落在空段落上），把它替换为 <br> 占位：
// 否则空段落没有 <br> 会失去高度（看起来"空行消失"），光标也无处安放。返回可用的落点。
export function healMarkerNode(node,offset){
  if(!node||node.nodeType!==3||node.nodeValue!=='')return {node,offset};
  const p=node.parentElement;if(!p)return {node,offset};
  const idx=Array.from(p.childNodes).indexOf(node);node.remove();
  if(!p.textContent&&!p.querySelector('br'))p.appendChild(document.createElement('br'));
  const b=p.closest('.md-block');if(b)invalidateTextNodes(editableRoot(b));
  return {node:p,offset:Math.max(0,idx)};
}
export function placeCanonicalMarkers(collapsed,oldY){
  const A='\uE000',B='\uE001';
  const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT),hits={};let n;while((n=walker.nextNode())){for(const token of [A,B]){const i=n.nodeValue.indexOf(token);if(i>=0)hits[token]={node:n,offset:i};}}
  if(hits[A]){
    const same=!collapsed&&hits[B]&&hits[A].node===hits[B].node;
    const endOf=collapsed?hits[A].offset:hits[B].offset-(same&&hits[B].offset>hits[A].offset?1:0);
    if(hits[B])hits[B].node.nodeValue=hits[B].node.nodeValue.replace(B,'');hits[A].node.nodeValue=hits[A].node.nodeValue.replace(A,'');
    const sA=healMarkerNode(hits[A].node,hits[A].offset);
    const eA=collapsed?sA:(same?(sA.node===hits[A].node?{node:sA.node,offset:endOf}:sA):healMarkerNode(hits[B].node,endOf));
    const root=(sA.node.nodeType===3?(sA.node.parentElement?sA.node.parentElement.closest('th,td'):null):sA.node.closest? sA.node.closest('th,td'):null)||editor;root.focus&&root.focus({preventScroll:true});
    const r=document.createRange();r.setStart(sA.node,sA.offset);
    if(collapsed)r.collapse(true);else r.setEnd(eA.node,eA.offset);
    const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
    State._serDirty=true;const newY=selectionViewportY();paperScroll.scrollTop+=newY-oldY;requestAnimationFrame(()=>{paperScroll.scrollTop+=selectionViewportY()-oldY;});
  }else{warnLog('源码光标标记未能映射回可视 DOM');State._serDirty=true;}
  // 兜底：无论标记是否映射成功，全局清除残留的私用区光标标记，防止泄漏到文档；变空的节点同样补 <br>
  const w2=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT),stale=[];let x;
  while((x=w2.nextNode())){if(x.nodeValue.indexOf(A)>=0||x.nodeValue.indexOf(B)>=0)stale.push(x);}
  for(const t of stale){t.nodeValue=t.nodeValue.split(A).join('').split(B).join('');healMarkerNode(t,0);}
}
export function toggleSource(){
  // 模式切换不是撤销步骤，但要先把当前帧的光标/滚动刷成切换前的状态
  updateCurrentHistoryView();
  if(State.sourceMode){
    try{
      const oldY=textareaCaretY(sourceArea,sourceArea.selectionStart),projection=decodeProjection(sourceArea.value),start=projection.map(sourceArea.selectionStart),end=projection.map(sourceArea.selectionEnd);
      restoreCanonicalMarkers(projection.text,start,end,oldY);
    }catch(err){
      warnLog('源码→渲染光标映射失败，回退到文档开头:',err);
      const md=decodeImages(sourceArea.value);loadMarkdown(md,true);paper.classList.remove('source');State.sourceMode=false;
      const first=topBlocks()[0];if(first)focusBlock(first,0);
    }
  }else{
    // canonical 用 serialize()：与块区间拼接一致，且末尾追加的 [id]: url 引用定义不会在切换时丢失（不影响前面块的偏移）
    const oldY=selectionViewportY(),ranges=canonicalBlockRanges(),canonical=serialize(),bookmark=visibleCanonicalBookmark(ranges),display=encodeImages(canonical);
    let start=canonicalToDisplayOffset(bookmark.start),end=canonicalToDisplayOffset(bookmark.end);
    // 光标映射兜底：NaN/undefined/越界时回退到合理位置
    if(!Number.isFinite(start))start=0;
    if(!Number.isFinite(end))end=start;
    start=Math.max(0,Math.min(start,display.length));
    end=Math.max(0,Math.min(end,display.length));
    sourceArea.value=display;paper.classList.add('source');State.sourceMode=true;
    requestAnimationFrame(()=>{paperScroll.scrollTop=0;sourceArea.scrollTop=0;sourceArea.focus({preventScroll:true});try{sourceArea.setSelectionRange(start,end);}catch(err){}const newY=textareaCaretY(sourceArea,start);sourceArea.scrollTop=Math.max(0,newY-oldY);requestAnimationFrame(()=>{sourceArea.scrollTop=Math.max(0,sourceArea.scrollTop+textareaCaretY(sourceArea,start)-oldY);});});
  }
  syncModeButtons();saveDraft();
}
export function toggleFocus(){State.focusMode=!State.focusMode;$('#app').classList.toggle('focus-mode',State.focusMode);syncModeButtons();}
export function toggleTypewriter(){State.typewriter=!State.typewriter;syncModeButtons();if(State.typewriter){const b=activeBlock();if(b)typewriterScroll(b);}}
export function configuredPrint(){const c=State.settings.export,style=document.createElement('style');style.id='temp-print-settings';style.textContent=`@media print{@page{size:${c.paper} ${c.orientation};margin:${c.margin}pt}#editor{font-size:${c.fontSize}pt}#editor img{max-width:${c.imageWidth}%}}`;document.head.appendChild(style);const cleanup=()=>{style.remove();window.removeEventListener('afterprint',cleanup);};window.addEventListener('afterprint',cleanup);window.print();setTimeout(cleanup,3000);}
export function toggleSpellcheck(){State.spellcheck=!State.spellcheck;editor.spellcheck=State.spellcheck;sourceArea.spellcheck=State.spellcheck;saveDraft();toast(State.spellcheck?'已开启拼写检查':'已关闭拼写检查');}
export function syncModeButtons(){
  $('#st-source').classList.toggle('on',State.sourceMode);
  $('#st-focus').classList.toggle('on',State.focusMode);
  $('#st-typewriter').classList.toggle('on',State.typewriter);
}
export function setZoom(z){
  // 非法/缺失的 zoom（草稿损坏、导出配置异常）回退到 1，避免字号变成 NaNpx
  const n=Number(z);
  State.zoom=Math.max(0.7,Math.min(1.6,Math.round((isFinite(n)?n:1)*100)/100));
  applyAppearance();
  $('#st-zoom').textContent=Math.round(State.zoom*100)+'%';saveDraft();invalidateHeadingOffsets();
}
/* 页面宽度 */
export const PAGE_WIDTHS={narrow:680,standard:860,wide:1100,full:'none'};
export function setPageWidth(k){
  // 支持预设名和 P0 宽度滑杆传入的像素值；像素值统一落到 pageWidthPx，预设名保留用于菜单勾选。
  let px=null;
  if(typeof k==='number'&&Number.isFinite(k)){
    px=Math.max(560,Math.min(1500,Math.round(k)));
    State.pageWidth='custom';
  }else{
    const v=PAGE_WIDTHS[k];
    State.pageWidth=PAGE_WIDTHS[k]===undefined?'standard':k;
    px=v==='none'?null:(typeof v==='number'?v:860);
  }
  State.pageWidthPx=px;
  document.documentElement.style.setProperty('--paper-max',px?px+'px':'none');
  saveDraft();refreshMenuChecks();invalidateHeadingOffsets();
  const range=$('#p0-width-range');if(range&&px&&+range.value!==px)range.value=String(px);
  const label=$('#p0-width-val');if(label&&px)label.textContent=px+'px';
}
/* 标题自动编号 */
export function toggleHeadingNumber(){State.hn.enabled=!State.hn.enabled;updateHeadingNumbering();saveDraft();refreshMenuChecks();toast(State.hn.enabled?'已开启标题自动编号':'已关闭标题自动编号');afterImmediate();}
export function setHeadingStartLevel(l){State.hn.startLevel=l;State.hn.enabled=true;updateHeadingNumbering();saveDraft();refreshMenuChecks();afterImmediate();}