import { State, $$, editor, markDirty, persistedMd, updateFileStatus, hasUnresolvedImages, log, $, sourceArea, paperScroll } from './core.js';
import { convertLineEndings } from './easy-modify.js';
import { activeDoc } from './doc-model.js';
import { visibleCanonicalBookmark, textareaCaretY, canonicalBlockRanges } from './geometry.js';
import { decodeImages, decodeProjection, encodeImages, canonicalToDisplayOffset } from './commands/image-codec.js';
import { serialize, topBlocks, ensureTrailingParagraph, flushBlockMutations, blockToMd, blockToMdUncached } from './serialize.js';
import { activeBlock, getCaret, editableRoot, textNodes, setCaret, focusBlock } from './caret.js';
import { activeCell } from './table-dom.js';
import { parseMarkdown, rerenderAsyncBlocks, ensureMathEngine } from './parser.js';
import { saveDraft } from './io/drafts.js';
import { resolveRelativeImages } from './io/images.js';
import { renderMermaidBlock, loadMermaid } from './block-build.js';
import { MathEngine, renderMath } from './tex.js';
import { on, emit } from './events.js';

/* 大文档切标签时读取 scrollTop 会强制整篇布局；滚动事件里缓存即可。 */
let cachedScrollTop=0;
paperScroll.addEventListener('scroll',()=>{cachedScrollTop=paperScroll.scrollTop;},{passive:true});

/* ============================================================
   撤销 / 重做历史 — 模式无关的 canonical 全文快照 + 块级 diff 恢复
   ============================================================ */
// 每一帧都是同构的整篇 canonical Markdown 快照（源码模式下已解码图片占位符），并附带捕获时的模式、
// 渲染模式光标（anchor）、canonical 文本偏移（pos，用于跨模式恢复）与滚动位置。
// 撤销/重做只是移动 idx 并把目标帧应用到"当前所在模式"；渲染模式下按块 diff 只替换变化区间。
// maxBytes：栈内所有快照 md 字符总长上限（大文档下不加钳制会累积数十 MB）；mergeMs：连续打字合并窗口。
const FALLBACK_HISTORY={stack:[],idx:-1,locked:false,undoKeyHandled:false};
function historyOfActiveDoc(){const doc=activeDoc();return (doc&&doc.history)||FALLBACK_HISTORY;}
// 兼容既有调用点：History.stack / idx / locked 仍按原方式读写，但底层指向当前文档的独立历史栈。
export const History={
  maxSize:200,maxBytes:16*1024*1024,mergeMs:1000,
  get stack(){return historyOfActiveDoc().stack;},
  set stack(v){historyOfActiveDoc().stack=v;},
  get idx(){return historyOfActiveDoc().idx;},
  set idx(v){historyOfActiveDoc().idx=v;},
  get locked(){return historyOfActiveDoc().locked;},
  set locked(v){historyOfActiveDoc().locked=v;},
  get undoKeyHandled(){return historyOfActiveDoc().undoKeyHandled;},
  set undoKeyHandled(v){historyOfActiveDoc().undoKeyHandled=v;},
};
export function currentMd(){
  const md=State.sourceMode?decodeImages(sourceArea.value):serialize();
  const fallback=State.settings&&State.settings.markdown&&State.settings.markdown.eol;
  const eol=State.eol||fallback;
  return eol==='crlf'||eol==='lf'?convertLineEndings(md,eol):md;
}
// 渲染模式光标：顶层块号 + 块内文本偏移（表格额外记录行列）；源码模式返回 null
export function captureAnchor(){
  if(State.sourceMode)return null;
  const b=activeBlock();if(!b)return null;
  const all=topBlocks();const i=all.indexOf(b);
  if(i<0)return null;
  if(b.dataset.type==='table'){
    const cell=activeCell();if(cell){const rows=$$('tr',b),c=getCaret(cell);return {i,table:true,row:rows.indexOf(cell.parentElement),col:cell.cellIndex,off:c?c.s:0,end:c?c.e:0};}
  }
  let off=0,end=0;try{const c=getCaret(editableRoot(b));off=c?c.s:0;end=c?c.e:off;}catch(e){}
  return {i,off,end};
}
// canonical 文本偏移（两种模式通用）
export function captureCanonicalPos(){
  try{
    if(State.sourceMode){const p=decodeProjection(sourceArea.value);return {start:p.map(sourceArea.selectionStart),end:p.map(sourceArea.selectionEnd)};}
    return visibleCanonicalBookmark();
  }catch(e){return null;}
}
export function currentViewSnapshot(light=false){return {mode:State.sourceMode?'source':'render',anchor:light?null:captureAnchor(),pos:light?null:captureCanonicalPos(),scroll:light?cachedScrollTop:paperScroll.scrollTop,sourceScroll:light?0:sourceArea.scrollTop};}
// 打字合并键：活动块所在的顶层块号（callout 内的嵌套块归属其顶层 callout）；源码模式为 -1
export function typingBlockIdx(){
  if(State.sourceMode)return -1;
  let b=activeBlock();while(b&&b.parentElement&&b.parentElement!==editor)b=b.parentElement;
  return topBlocks().indexOf(b);
}
export function captureFrame(kind){return Object.assign({md:currentMd(),kind,blockIdx:typingBlockIdx(),time:Date.now()},currentViewSnapshot());}
// 在即将修改文档之前刷新当前帧的视图信息，使撤销回到"改动前"的光标/滚动位置
export function updateCurrentHistoryView(){
  if(History.locked||History.idx<0||!History.stack[History.idx])return;
  Object.assign(History.stack[History.idx],currentViewSnapshot());
}
export function historyReset(){
  History.stack=[];History.idx=-1;History.undoKeyHandled=false;
  historyPush(captureFrame('load'));
}
export function historyPush(f){
  History.stack=History.stack.slice(0,History.idx+1);
  History.stack.push(f);
  // 容量钳制为 >=1，避免异常配置下 shift 截断到空栈导致 idx 越界
  const cap=Math.max(1,History.maxSize|0||200);
  while(History.stack.length>cap)History.stack.shift();
  // 字节钳制：至少保留最新 2 帧（当前 + 可撤销一步）
  let bytes=0;for(const f of History.stack)bytes+=(f.md||'').length;
  while(History.stack.length>2&&bytes>History.maxBytes)bytes-=(History.stack.shift().md||'').length;
  History.idx=History.stack.length-1;
}
export function commitHistory(kind){
  if(History.locked)return;
  markDirty();
  const f=captureFrame(kind==='typing'?'typing':'struct');
  const top=History.stack[History.idx];
  // 内容未变：只刷新视图信息，不产生新步
  if(top&&top.md===f.md){Object.assign(top,{mode:f.mode,anchor:f.anchor,pos:f.pos,scroll:f.scroll,sourceScroll:f.sourceScroll});return;}
  // 同一块内的连续输入/删除在 mergeMs 内合并为一步（停顿、切块、结构操作、模式切换均开新步）
  if(f.kind==='typing'&&top&&top.kind==='typing'&&History.idx===History.stack.length-1&&top.mode===f.mode&&top.blockIdx===f.blockIdx&&(f.time-top.time)<History.mergeMs){
    Object.assign(top,f);return;
  }
  historyPush(f);
}
export function applyFrame(f){
  if(!f)return;
  History.locked=true;
  try{
    if(State.sourceMode)applyFrameSource(f);else applyFrameRender(f);
  }catch(err){
    console.error('[MarkEditor] 应用历史帧失败，回退整篇重建:',err);
    if(!State.sourceMode){editor.innerHTML='';editor.appendChild(parseMarkdown(f.md));ensureTrailingParagraph();flushBlockMutations();State._serCache=f.md;State._serDirty=false;emit('view:refresh');rerenderAsyncBlocks();}
  }finally{History.locked=false;}
  State.dirty=State.lastSavedMd!==persistedMd();updateFileStatus();saveDraft();
  if((State.dirHandle||State.workspaceRoot||State.fileHandle)&&hasUnresolvedImages())resolveRelativeImages();
}
export function applyFrameSource(f,opts={}){
  const preserveScroll=!!(opts&&opts.preserveScroll);
  sourceArea.value=encodeImages(f.md);
  const L=sourceArea.value.length;
  let p=0,q=0;
  if(f.pos){p=canonicalToDisplayOffset(f.pos.start);q=canonicalToDisplayOffset(f.pos.end);}
  if(!Number.isFinite(p))p=0;if(!Number.isFinite(q))q=p;
  p=Math.max(0,Math.min(p,L));q=Math.max(p,Math.min(q,L));
  const sameMode=f.mode==='source';
  requestAnimationFrame(()=>{
    sourceArea.focus({preventScroll:true});try{sourceArea.setSelectionRange(p,q);}catch(e){}
    if(sameMode){sourceArea.scrollTop=f.sourceScroll||0;paperScroll.scrollTop=f.scroll||0;}
    if(!preserveScroll)ensureTextareaCaretVisible(p);
  });
}
export function ensureTextareaCaretVisible(pos){
  try{
    const y=textareaCaretY(sourceArea,pos),r=sourceArea.getBoundingClientRect();
    if(y<r.top+8)sourceArea.scrollTop-=(r.top+8-y);
    else if(y>r.bottom-40)sourceArea.scrollTop+=(y-(r.bottom-40));
  }catch(e){}
}
// 收集 nodes 中自身匹配或后代匹配 selector 的元素
export function collectIn(nodes,selector){const out=[];nodes.forEach(n=>{if(n.matches&&n.matches(selector))out.push(n);out.push(...$$(selector,n));});return out;}
export function applyFrameRender(f){
  const frag=parseMarkdown(f.md);
  const fresh=Array.from(frag.children).filter(c=>c.classList&&c.classList.contains('md-block'));
  const old=topBlocks();
  const oldMd=old.map(blockToMd),newMd=fresh.map(blockToMdUncached);
  const n=old.length,m=fresh.length;
  let p=0;while(p<n&&p<m&&oldMd[p]===newMd[p])p++;
  let q=0;while(q<n-p&&q<m-p&&oldMd[n-1-q]===newMd[m-1-q])q++;
  const removed=old.slice(p,n-q),inserted=fresh.slice(p,m-q);
  if(removed.length||inserted.length){
    const ref=old[n-q]||null;
    removed.forEach(b=>b.remove());
    const df=document.createDocumentFragment();inserted.forEach(b=>df.appendChild(b));
    if(ref)editor.insertBefore(df,ref);else editor.appendChild(df);
  }
  ensureTrailingParagraph();
  flushBlockMutations();
  State._serCache=f.md;State._serDirty=false;
  log('应用历史帧: 移除',removed.length,'块, 插入',inserted.length,'块');
  // 异步块（Mermaid/KaTeX）只对新插入区间渲染，未变化的块不重绘
  const mer=collectIn(inserted,'.mermaid-block');
  if(mer.length){const go=()=>mer.forEach(b=>renderMermaidBlock(b));if(window.mermaid)go();else loadMermaid().then(go).catch(()=>{});}
  const maths=collectIn(inserted,'.math-inline,.math-block');
  if(maths.length)ensureMathEngine().then(()=>{if(MathEngine.katex)maths.forEach(mb=>{const tex=mb.dataset.tex;const out=$('.math-out',mb);if(tex&&out)out.innerHTML=renderMath(tex,mb.classList.contains('math-block')||mb.classList.contains('math-block-inline'));});}).catch(()=>{});
  emit('view:refresh');
  restoreEditorView(f);
}
// 把 canonical 文本偏移映射为渲染模式光标（块号 + 块内偏移）
export function anchorFromCanonicalPos(pos){
  if(!pos)return null;
  const ranges=canonicalBlockRanges();if(!ranges.length)return null;
  const locate=off=>{
    // 区间有序：取首个 end>=off 的块，落在块间分隔符内时归属下一块起点
    const r=ranges.find(x=>off<=x.end)||ranges[ranges.length-1];
    const b=r.block,t=b.dataset.type;
    if(t==='table')return {i:r.index,off:0};
    let prefix=0;if(['codeblock','math','frontmatter'].includes(t))prefix=r.text.indexOf('\n')+1;
    const len=textNodes(editableRoot(b)).reduce((a,tn)=>a+tn.nodeValue.length,0);
    return {i:r.index,off:Math.max(0,Math.min(off-r.start-prefix,len))};
  };
  const s=locate(pos.start),e=locate(pos.end);
  return {i:s.i,off:s.off,end:s.i===e.i?Math.max(s.off,e.off):s.off};
}
export function ensureCaretVisible(){
  try{
    const sel=getSelection();if(!sel||!sel.rangeCount)return;
    const r=sel.getRangeAt(0).cloneRange();r.collapse(true);
    let rect=r.getBoundingClientRect();
    if(!rect||(!rect.height&&!rect.width)){const b=activeBlock();if(!b)return;rect=b.getBoundingClientRect();}
    const vp=paperScroll.getBoundingClientRect();
    if(rect.top<vp.top+16)paperScroll.scrollTop-=(vp.top+16-rect.top);
    else if(rect.bottom>vp.bottom-16)paperScroll.scrollTop+=(rect.bottom-(vp.bottom-16));
  }catch(e){}
}
export function restoreEditorView(f,opts={}){
  const fast=!!(opts&&opts.fast);
  const preserveScroll=!!(opts&&opts.preserveScroll);
  const sameMode=f.mode==='render';
  const savedScroll=sameMode&&Number.isFinite(f.scroll);
  const anchor=(sameMode&&f.anchor)||(fast?null:anchorFromCanonicalPos(f.pos))||f.anchor||{i:0,off:0};
  const apply=()=>{
    const all=topBlocks();if(!all.length)return false;
    const raw=anchor&&Number.isFinite(anchor.i)?anchor.i:0,index=Math.max(0,Math.min(raw,all.length-1)),block=all[index];
    const start=Math.max(0,anchor&&Number.isFinite(anchor.off)?anchor.off:0),end=Math.max(start,anchor&&Number.isFinite(anchor.end)?anchor.end:start);
    if(fast){State.activeBlock=block;return true;}
    try{
      let focusRoot=editableRoot(block);
      if(anchor&&anchor.table&&block.dataset.type==='table'){
        const row=$$('tr',block)[Math.max(0,anchor.row||0)],cell=row&&row.children[Math.max(0,anchor.col||0)];
        if(cell){editor.focus({preventScroll:true});cell.focus({preventScroll:true});focusRoot=cell;setCaret(cell,start,end);cell.classList.add('cell-active');cell.style.caretColor='transparent';void cell.offsetHeight;cell.style.caretColor='var(--text)';}
        else{focusBlock(block,start);setCaret(focusRoot,start,end);}
      }else{
        focusBlock(block,start);setCaret(focusRoot,start,end);
        try{
          const _sel=getSelection();
          if(!_sel||!_sel.rangeCount||!block.contains(_sel.anchorNode)){
            editor.focus({preventScroll:true});
            const _r=document.createRange();_r.selectNodeContents(block);_r.collapse(true);
            _sel.removeAllRanges();_sel.addRange(_r);
          }
        }catch(_e){}
      }
      State.activeBlock=block;
      const sel=getSelection(),ok=!!(sel&&sel.rangeCount&&focusRoot.contains(sel.anchorNode));log('恢复撤销光标:',{index,start,end,table:!!(anchor&&anchor.table),ok});return ok;
    }catch(e){console.error('[MarkEditor] 恢复撤销光标失败:',e);return false;}
  };
  if(!fast&&savedScroll)paperScroll.scrollTop=f.scroll;
  if(fast){
    // 大文档切换只恢复滚动；不查 topBlocks、不设 Selection，避免首屏强制排版。
    State.activeBlock=null;
    if(sameMode&&Number.isFinite(f.scroll))requestAnimationFrame(()=>{paperScroll.scrollTop=f.scroll;});
    return;
  }
  apply();
  if(savedScroll)paperScroll.scrollTop=f.scroll;
  requestAnimationFrame(()=>{
    if(savedScroll)paperScroll.scrollTop=f.scroll;
    if(preserveScroll&&savedScroll)return;
    apply();ensureCaretVisible();
  });
}
export function undo(){
  if(History.idx<=0)return;
  History.idx--;log('撤销到历史帧: idx=',History.idx);
  applyFrame(History.stack[History.idx]);
}
export function redo(){
  if(History.idx>=History.stack.length-1)return;
  History.idx++;log('重做到历史帧: idx=',History.idx);
  applyFrame(History.stack[History.idx]);
}
on('history:commit',kind=>commitHistory(kind));
on('history:update-view',()=>updateCurrentHistoryView());
on('load:before',()=>{History.locked=true;});
on('load:after',d=>{History.locked=false;if(!(d&&d.silent))historyReset();});
