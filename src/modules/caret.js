import { $, editor, State, markDirty, toast, debounce, hasUnresolvedImages, sourceArea, paperScroll } from './core.js';
import { nodeToMd, cellText, topBlocks, ensureTrailingParagraph, serialize } from './serialize.js';
import { detectLine, makePrefix } from './line-type.js';
import { buildTextBlock, buildMermaidBlock, buildFenceBlock, buildCodeblock, toggleMermaidEdit, toggleFenceEdit, buildMathBlock, buildHr, ensureCompactEditable, expandCompactBlock, copyCompactState, getBlockBlank, prefixOf } from './block-build.js';
import { hasFenceRenderer } from './plugins/fence-registry.js';
import { highlightCode } from './highlight.js';
import { inlineRender } from './inline-render.js';
import { activeCell, tableInsertRowBelow } from './table-dom.js';
import { emit } from './events.js';
import { saveDraft } from './io/drafts.js';
import { resolveRelativeImages } from './io/images.js';

/* ============================================================
   第 2 部分 — 光标映射 · IR 编辑管线 · 块操作
   ============================================================ */
export function editableRoot(b){return b&&b.dataset.type==='codeblock'?$('code',b):b;}
export function typewriterScroll(block){
  const vr=paperScroll.getBoundingClientRect(),br=block.getBoundingClientRect();
  const target=vr.top+vr.height*0.42,delta=br.top+br.height/2-target;
  if(Math.abs(delta)>24)paperScroll.scrollTop+=delta;
}
export function blockSource(b){
  if(!b)return '';
  if(b.dataset.type==='codeblock')return $('code',b).textContent.replace(/ /g,' ');
  return nodeToMd(b).replace(/ /g,' ');
}
export function isTextBlock(b){return b&&['paragraph','heading','quote','list','html-p'].includes(b.dataset.type);}

/* ---- 文本节点遍历器（跳过纯渲染子树） ---- */
// 同一可编辑根的文本节点列表在一次渲染周期内不变，缓存以避免每次按键都全量 TreeWalker。
// innerHTML 重渲染的位置（rerenderBlock/rerenderCode/rerenderCell/查找替换）必须显式失效。
export const _textNodeCache=new WeakMap();
export function invalidateTextNodes(root){if(root)_textNodeCache.delete(root);}
export function textNodes(root){
  const cached=_textNodeCache.get(root);
  if(cached)return cached;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{
    acceptNode(n){
      const p=n.parentElement;
      if(!p||!root.contains(p))return NodeFilter.FILTER_REJECT;
      if(p.closest('.math-out,.code-actions,.table-tools,.math-hint'))return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }});
  const arr=[];let n;while((n=w.nextNode()))arr.push(n);
  _textNodeCache.set(root,arr);
  return arr;
}
function compactPrefixLen(root){
  if(!root||!root.closest||!root.closest('#editor.compact-projection'))return 0;
  const pref=root.dataset&&root.dataset.prefix!==undefined?root.dataset.prefix:prefixOf(root);
  return String(pref||'').length;
}
export function offsetFromCaret(root,node,off){
  let total=0;
  for(const tn of textNodes(root)){
    if(tn===node)return total+off+compactPrefixLen(root);
    total+=tn.nodeValue.length;
  }
  if(node&&node.nodeType===1&&root.contains(node)){ // 光标锚定在元素上：偏移量是子节点索引
    let acc=0;const boundary=node.childNodes[off]||null;
    for(const tn of textNodes(root)){
      let before;
      if(node.contains(tn))before=boundary?!!(boundary.compareDocumentPosition(tn)&Node.DOCUMENT_POSITION_PRECEDING):true;
      else before=!!(node.compareDocumentPosition(tn)&Node.DOCUMENT_POSITION_PRECEDING);
      if(before)acc+=tn.nodeValue.length;else break;
    }
    return acc+compactPrefixLen(root);
  }
  return total+compactPrefixLen(root);
}
export function caretFromOffset(root,target){
  target=Math.max(0,target-compactPrefixLen(root));
  const nodes=textNodes(root);let acc=0;
  for(const tn of nodes){
    const L=tn.nodeValue.length;
    if(target<=acc+L)return [tn,Math.max(0,target-acc)];
    acc+=L;
  }
  const last=nodes[nodes.length-1];
  if(last)return [last,last.nodeValue.length];
  // 空块：锚定在内容包裹元素内（稳定的可编辑位置）
  const c=root.querySelector&&root.querySelector('.block-content,.li-body');
  return [c||root,0];
}
export function getCaret(root){
  const sel=getSelection();if(!sel||!sel.rangeCount)return null;
  const r=sel.getRangeAt(0);
  if(!root.contains(r.startContainer)||!root.contains(r.endContainer))return null;
  return {s:offsetFromCaret(root,r.startContainer,r.startOffset),
          e:offsetFromCaret(root,r.endContainer,r.endOffset),
          collapsed:r.collapsed};
}
export function setRangePoint(r,method,node,off){
  if(node&&node.nodeType===3){
    const par=node.parentElement;
    if(par&&par.isContentEditable===false&&par.parentElement){
      const host=par.parentElement,idx=Array.from(host.childNodes).indexOf(par);
      if(off>=node.nodeValue.length){
        const nxt=par.nextElementSibling;if(nxt&&nxt.isContentEditable!==false){r[method](nxt,0);return;}
        r[method](host,idx+1);return;
      }else{
        const prv=par.previousElementSibling;if(prv&&prv.isContentEditable!==false){r[method](prv,prv.childNodes.length);return;}
        r[method](host,idx);return;
      }
    }
    const hiddenMarker=par&&par.classList&&(par.classList.contains('md-marker')||par.classList.contains('md-hidden')||par.classList.contains('math-src')||par.classList.contains('md-back'));
    if(hiddenMarker&&par.parentElement){
      const host=par.parentElement,idx=Array.from(host.childNodes).indexOf(par);
      if(off>=node.nodeValue.length){r[method](host,idx+1);return;}
      if(off===0){r[method](host,idx);return;}
    }
  }
  r[method](node,off);
}
export function setCaret(root,s,e){
  if(e===undefined)e=s;
  const a=caretFromOffset(root,s),b=caretFromOffset(root,e);
  if(!a[0])return;
  const r=document.createRange();
  setRangePoint(r,'setStart',a[0],a[1]);setRangePoint(r,'setEnd',b[0],b[1]);
  const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
}
export function focusBlock(block,offset){
  const root=editableRoot(block);
  expandCompactBlock(block);
  ensureCompactEditable(block);
  block.scrollIntoView&&block.scrollIntoView({block:'nearest'});
  editor.focus();
  if(offset===undefined){
    // 放置到末尾
    const nodes=textNodes(root);
    setCaret(root,nodes.reduce((a,n)=>a+n.nodeValue.length,0));
  }else setCaret(root,offset);
}
export function hiddenMarkerParent(p){return p&&p.classList&&(p.classList.contains('md-marker')||p.classList.contains('md-hidden')||p.classList.contains('math-src')||p.classList.contains('md-back'));}
export function snapCaretOutOfMarkers(root,c){
  if(!c)return null;
  let s=c.s,e=c.e;let pos=0;
  for(const tn of textNodes(root)){
    const end=pos+tn.nodeValue.length;
    if(hiddenMarkerParent(tn.parentElement)){
      if(s>pos&&s<end)s=end;
      if(e>pos&&e<end)e=end;
    }
    pos=end;
  }
  return {s,e,collapsed:c.collapsed};
}
export function activeBlock(){
  const sel=getSelection();
  if(sel&&sel.rangeCount){
    const n=sel.anchorNode;
    const el=n&&n.nodeType===3?n.parentElement:n;
    const b=el&&el.closest&&el.closest('.md-block');
    if(b)return b;
  }
  return State.activeBlock||null;
}

/* ---- 根据源码重渲染单个文本块 ---- */
export function blockSig(info){return [info.type,info.level||'',info.depth||'',info.indent||'',info.ordered?'ol':'',info.task?'task':''].join('/');}
// 旧块签名直接从 dataset/class 推导，避免每次输入都 blockSource()+detectLine() 重解析一次
export function blockSigFromDom(b){
  const t=b.dataset.type||'';
  return [t,b.dataset.level||'',b.dataset.depth||'',b.dataset.indent||'',t==='list'&&b.classList.contains('ordered')?'ol':'',t==='list'&&b.classList.contains('task')?'task':''].join('/');
}
export function rerenderBlock(block,src,cStart,cEnd){
  const oldSig=blockSigFromDom(block),oldType=block.dataset.type;
  const wasActive=block.classList.contains('active')||State.activeBlock===block;
  let info=detectLine(src);
  // 有序列表自动编号（组首项保留用户书写的起始编号，仅在紧邻同缩进有序项后续号）
  if(info.type==='list'&&info.ordered){
    const prev=block.previousElementSibling;let exp=info.order||1;
    if(isTextBlock(prev)){const pi=detectLine(blockSource(prev));
      if(pi.type==='list'&&pi.ordered&&pi.indent===info.indent)exp=(pi.order||1)+1;}
    if(exp!==info.order){src=src.replace(/^(\s*)\d+([.)]\s)/,'$1'+exp+'$2');info=detectLine(src);}
  }
  const fresh=buildTextBlock(src);
  // 活动块保持完整行内投影（marker 齐全）；静息块用轻量投影，源码放 WeakMap。
  if(wasActive)expandCompactBlock(fresh);
  if(oldSig===blockSig(info)&&oldType!=='paragraph'){
    invalidateTextNodes(block);
    block.innerHTML=fresh.innerHTML;
    block.className=fresh.className;
    block.dataset.type=fresh.dataset.type;
    syncBlockData(block,info);
  }else if(oldType==='paragraph'&&info.type==='paragraph'){
    invalidateTextNodes(block);
    block.innerHTML=fresh.innerHTML;
  }else{
    block.replaceWith(fresh);block=fresh;
  }
  // 紧凑块重建后同步前缀与“是否已剥离行内 marker”的状态。
  copyCompactState(block,fresh);
  if(wasActive){
    block.classList.add('active');
    ensureCompactEditable(block);
  }
  if(cStart!==undefined){const root=editableRoot(block);setCaret(root,cStart,cEnd===undefined?cStart:cEnd);}
  scheduleMutate();markDirty();
  return block;
}
export function syncBlockData(b,info){
  if(info.type==='heading')b.dataset.level=info.level;
  if(info.type==='quote'){b.dataset.depth=info.depth;b.style.setProperty('--d',info.depth);b.style.paddingLeft=(14+Math.max(0,info.depth-1)*20)+'px';}
  if(info.type==='list'){
    if(info.indent){b.dataset.indent=info.indent;b.style.setProperty('--indent',info.indent);}
    else{delete b.dataset.indent;b.style.removeProperty('--indent');}
    if(info.ordered)b.dataset.order=info.order;
  }
}
export function rerenderCode(block,code,cStart,cEnd){
  const pre=$('pre',block);
  pre.innerHTML=highlightCode(code,String(block.dataset.lang||'text').trim().split(/\s+/)[0]||'text');
  invalidateTextNodes($('code',block));
  if(cStart!==undefined)setCaret($('code',block),cStart,cEnd===undefined?cStart:cEnd);
  try{block.dispatchEvent(new CustomEvent('me:code-rerendered',{bubbles:true}));}catch(e){}
  scheduleMutate();markDirty();
}
// 渲染表格单元格：空单元格保持为空（不插入占位 <br>）
export function cellRender(t){return t?inlineRender(t):'';}
export function ensureColResizer(cell){
  if(cell.tagName==='TH'&&!$('.col-resizer',cell)){
    const h=document.createElement('span');h.className='col-resizer';h.contentEditable='false';cell.appendChild(h);
  }
}
export function rerenderCell(cell){
  const c=getCaret(cell);if(!c)return;
  const html=cellRender(cellText(cell));
  // 纯文本输入时渲染结果与当前 DOM 完全一致：跳过 innerHTML 重建（省去大表格一次额外的重排与光标重置）
  const rz=$('.col-resizer',cell),cur=rz?cell.innerHTML.replace(rz.outerHTML,''):cell.innerHTML;
  invalidateTextNodes(cell); // 浏览器可能新建了文本节点（如向空单元格首次输入），缓存必须失效
  if(cur!==html){
    cell.innerHTML=html;
    ensureColResizer(cell);
    setCaret(cell,c.s,c.e);
  }
  markDirty();
}

/* ---- 源码级编辑辅助 ---- */
export function editSource(insText,selectLen){
  const block=activeBlock();if(!block)return;
  const t=block.dataset.type;
  if(t==='table'){const cell=activeCell();if(!cell)return;
    const c=snapCaretOutOfMarkers(cell,getCaret(cell));if(!c)return;
    const src=nodeToMd(cell);
    const ns=src.slice(0,c.s)+insText+src.slice(c.e);
    cell.innerHTML=cellRender(ns);
    invalidateTextNodes(cell);ensureColResizer(cell);
    const pos=c.s+insText.length;setCaret(cell,selectLen?pos-selectLen:pos,pos);
    emit('history:commit','struct');return block;
  }
  if(t==='codeblock'){const root=$('code',block);const c=snapCaretOutOfMarkers(root,getCaret(root));if(!c)return;
    const src=root.textContent;const ns=src.slice(0,c.s)+insText+src.slice(c.e);
    rerenderCode(block,ns,c.s+insText.length);emit('history:commit','struct');return block;}
  if(!isTextBlock(block))return;
  const c=snapCaretOutOfMarkers(block,getCaret(block));if(!c)return;
  const src=nodeToMd(block);
  const ns=src.slice(0,c.s)+insText+src.slice(c.e);
  const pos=c.s+insText.length;
  const nb=rerenderBlock(block,ns,selectLen?pos-selectLen:pos,pos);
  emit('history:commit','struct');return nb;
}
export function wrapBlockRange(block,s,e,l,r,src){
  src=src||nodeToMd(block);
  let piece=src.slice(s,e);
  // 切换：若已用相同标记包裹则移除标记
  if(piece.length>=l.length+r.length&&piece.startsWith(l)&&piece.endsWith(r)){
    piece=piece.slice(l.length,piece.length-r.length);
    const ns=src.slice(0,s)+piece+src.slice(e);
    rerenderBlock(block,ns,s,s+piece.length);return;
  }
  // 选区位于已有标记内部：再次应用同一格式时移除外层标记
  // 单字符标记（* / _ / `）只有在独立成对时才视为同一格式；落在 ** / *** 运行段内时应当嵌套而不是拆掉加粗。
  let exactRun=true;
  if(l&&r&&l.length===1&&l===r){const ch=l[0];exactRun=(s<l.length||src[s-l.length-1]!==ch)&&src[e+r.length]!==ch;}
  if(l&&r&&exactRun&&s>=l.length&&e+r.length<=src.length&&src.slice(s-l.length,s)===l&&src.slice(e,e+r.length)===r){
    const ns=src.slice(0,s-l.length)+src.slice(s,e)+src.slice(e+r.length);
    rerenderBlock(block,ns,s-l.length,e-l.length);return;
  }
  // 先去除已有行内标记以避免嵌套渲染故障，再重新应用
  const clean=stripText(piece);
  const ns=src.slice(0,s)+l+clean+r+src.slice(e);
  const a=s+l.length,b=a+clean.length;
  rerenderBlock(block,ns,a,clean?b:a);
}
export function wrapSelection(l,r){
  if(State.sourceMode){return;}
  const sel=getSelection();
  // 跨块选区：对范围内的每个文本块都应用包裹
  if(sel&&sel.rangeCount&&!sel.getRangeAt(0).collapsed){
    const range=sel.getRangeAt(0);
    const nodeToBlock=n=>{const el=n&&n.nodeType===3?n.parentElement:n;return el&&el.closest?el.closest('.md-block'):null;};
    const sb=nodeToBlock(range.startContainer),eb=nodeToBlock(range.endContainer);
    if(sb&&eb&&sb!==eb&&isTextBlock(sb)&&isTextBlock(eb)){
      const blocks=[];let cur=sb;
      while(cur&&cur!==eb){if(isTextBlock(cur))blocks.push(cur);cur=cur.nextElementSibling;}
      if(isTextBlock(eb))blocks.push(eb);
      const sOff=sb.contains(range.startContainer)?offsetFromCaret(sb,range.startContainer,range.startOffset):0;
      const eOff=eb.contains(range.endContainer)?offsetFromCaret(eb,range.endContainer,range.endOffset):nodeToMd(eb).length;
      blocks.forEach(b=>{
        // 跨块选区会包含段间空占位块；空块不应被包成空标记
        if(!nodeToMd(b).trim())return;
        const src=nodeToMd(b);let s,e;
        if(b===sb){s=sOff;e=src.length;}
        else if(b===eb){s=0;e=eOff;}
        else{s=0;e=src.length;}
        wrapBlockRange(b,s,e,l,r,src);
      });
      markDirty();
      return;
    }
  }
  const cell=activeCell();
  if(cell){
    const c=getCaret(cell);if(!c)return;
    const src=nodeToMd(cell);
    let piece=src.slice(c.s,c.e);
    let ns;
    if(piece.length>=l.length+r.length&&piece.startsWith(l)&&piece.endsWith(r)){
      piece=piece.slice(l.length,piece.length-r.length);
      ns=src.slice(0,c.s)+piece+src.slice(c.e);
    }else{
      const clean=stripText(piece);
      ns=src.slice(0,c.s)+l+clean+r+src.slice(c.e);
      piece=clean;
    }
    cell.innerHTML=cellRender(ns);
    invalidateTextNodes(cell);ensureColResizer(cell);
    const a=c.s+l.length,b=a+piece.length;
    setCaret(cell,piece?b:a,piece?b:a);
    markDirty();scheduleMutate();emit('history:commit','struct');return;
  }
  const block=activeBlock();if(!block||!isTextBlock(block)){
    // 源码文本域回退由其他地方处理
    return;
  }
  const c=getCaret(block);if(!c)return;
  wrapBlockRange(block,c.s,c.e,l,r,nodeToMd(block));
  markDirty();
}
export function stripText(src){
  let s=String(src);
  // 图片 -> alt 文本（或空）
  s=s.replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1');
  // 链接 -> 文本
  s=s.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1');
  // 行内公式 -> tex
  s=s.replace(/\$([^$\n]+?)\$/g,'$1');
  // 行内代码 -> 内容
  s=s.replace(/`+([\s\S]+?)`+/g,'$1');
  // 强调标记
  s=s.replace(/\*\*\*|__|\*\*|~~|==/g,'');
  s=s.replace(/(^|[\s([{，。、；：])_([^_\n]+?)_(?=[\s)\]}.!,?:;，。！？、；：]|$)/g,'$1$2');
  s=s.replace(/(^|[^*\\])\*([^*\n]+?)\*(?!\*)/g,'$1$2');
  // 原始 HTML 标签（保留内部文本）
  s=s.replace(/<\/?(?:p|div|span|font|u|b|i|strong|em|del|mark|kbd|sub|sup|small|abbr|br)[^>]*>/gi,'');
  return s;
}
/* 清除块级格式：引用、列表、标题、任务列表 → 纯文本 */
export function stripBlockFormat(src){
  let s=String(src);
  // 引用标记 >
  s=s.replace(/^\s*>\s?/gm,'');
  // 任务列表标记 - [ ] / - [x]
  s=s.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm,'');
  // 列表标记 - * + 1. 1)
  s=s.replace(/^\s*([-*+]|\d+[.)])\s+/gm,'');
  // 标题标记 # ## ###
  s=s.replace(/^\s*#{1,6}\s+/gm,'');
  return s;
}
export function stripInline(){
  const sel=getSelection();
  // 跨块选区：对范围内的每个文本块都清除行内标记
  if(sel&&sel.rangeCount&&!sel.getRangeAt(0).collapsed){
    const range=sel.getRangeAt(0);
    const nodeToBlock=n=>{const el=n&&n.nodeType===3?n.parentElement:n;return el&&el.closest?el.closest('.md-block'):null;};
    let sb=nodeToBlock(range.startContainer),eb=nodeToBlock(range.endContainer);
    // 全选（startContainer/endContainer 落在 editor 本身或非 block 容器）：覆盖所有文本 block
    const allTextBlocks=()=>topBlocks().filter(isTextBlock);
    if((!sb||!eb)&&editor.contains(range.startContainer)&&editor.contains(range.endContainer)){
      const tb=allTextBlocks();if(tb.length){sb=sb||tb[0];eb=eb||tb[tb.length-1];}
    }
    if(sb&&eb&&isTextBlock(sb)&&isTextBlock(eb)){
      const blocks=[];let cur=sb;
      if(sb===eb){blocks.push(sb);}
      else{while(cur&&cur!==eb){if(isTextBlock(cur))blocks.push(cur);cur=cur.nextElementSibling;}
        if(isTextBlock(eb))blocks.push(eb);}
      const sOff=sb.contains(range.startContainer)?offsetFromCaret(sb,range.startContainer,range.startOffset):0;
      const eOff=eb.contains(range.endContainer)?offsetFromCaret(eb,range.endContainer,range.endOffset):nodeToMd(eb).length;
      blocks.forEach(b=>{
        const src=nodeToMd(b);let s,e;
        if(b===sb){s=sOff;e=src.length;}else if(b===eb){s=0;e=eOff;}else{s=0;e=src.length;}
        const clean=stripText(stripBlockFormat(src.slice(s,e)));
        rerenderBlock(b,src.slice(0,s)+clean+src.slice(e),s,s+clean.length);
      });
      markDirty();scheduleMutate();emit('history:commit','struct');return;
    }
  }
  const cell=activeCell();
  if(cell){
    const c=getCaret(cell);if(!c)return;
    const src=nodeToMd(cell);
    const clean=stripText(src.slice(c.s,c.e));
    const ns=src.slice(0,c.s)+clean+src.slice(c.e);
    cell.innerHTML=cellRender(ns);
    invalidateTextNodes(cell);ensureColResizer(cell);
    setCaret(cell,c.s,c.s+clean.length);
    markDirty();scheduleMutate();emit('history:commit','struct');return;
  }
  const block=activeBlock();if(!block||!isTextBlock(block))return;
  const c=getCaret(block);if(!c)return;
  let src=nodeToMd(block);
  // 光标未选中时，清除整个 block 的格式（块级+行内）
  let s=c.s,e=c.e;
  if(s===e){s=0;e=src.length;}
  const before=src.slice(0,s),piece=src.slice(s,e),after=src.slice(e);
  const clean=stripText(stripBlockFormat(piece));
  rerenderBlock(block,before+clean+after,s,s+clean.length);
  markDirty();
}
/* 移除空行：渲染模式删除空段落并保留标准块间 1 个空行；源码模式把 3+ 连续换行压成 2 个。
   两种模式对“多余空行”的结果一致；1 个标准空行不会被当成可移除项。 */
export function removeBlankLines(){
  const cleanMd=md=>{
    let c=md.replace(/\n{3,}/g,'\n\n');
    return c.replace(/^\n+/,'').replace(/\n+$/,'\n');
  };
  if(State.sourceMode){
    const md=sourceArea.value;
    const cleaned=cleanMd(md);
    if(cleaned===md){toast('没有空行可移除');return;}
    const pos=sourceArea.selectionStart;
    sourceArea.value=cleaned;
    sourceArea.selectionStart=sourceArea.selectionEnd=Math.min(pos,cleaned.length);
    State._serCache=cleaned;State._serDirty=false;
    emit('history:commit','struct');
    toast('已移除多余空行');
    return;
  }
  const before=serialize();
  const blocks=topBlocks();
  const emptyParas=[];
  let activeIdx=-1;
  blocks.forEach((b,i)=>{
    if(b.dataset.type==='paragraph'&&nodeToMd(b).trim()===''){
      emptyParas.push(b);
      if(b.classList.contains('active')||b===State.activeBlock)activeIdx=i;
    }
  });
  if(emptyParas.length===0){toast('没有空行可移除');return;}
  const scrollTop=paperScroll?paperScroll.scrollTop:0;
  emptyParas.forEach(b=>b.remove());
  // 删除多余空行后，块间保留标准 1 个空行；文首/文末不留空行
  topBlocks().forEach((b,i)=>{b.dataset.blank=i===0?'0':'1';});
  ensureTrailingParagraph();
  // 光标原来在某个空段落里时，该段落本身也被删除了；删除后再按旧索引找最近的
  // 剩余块，不能先 focus 再删除（否则 focus 的目标仍可能是空段落，最终脱离 DOM）。
  if(activeIdx>=0){
    const remaining=topBlocks();
    const candidates=remaining.filter(b=>nodeToMd(b).trim()!=='');
    const target=candidates[Math.min(activeIdx,candidates.length-1)]||remaining[remaining.length-1]||editor.lastElementChild;
    if(target){focusBlock(target,0);State.activeBlock=target;}
  }
  if(paperScroll)paperScroll.scrollTop=scrollTop;
  markDirty();
  emit('history:commit','struct');
  const after=serialize();
  toast(after===before?'没有空行可移除':'已移除 '+emptyParas.length+' 个空行');
}

/* ---- Enter / Tab / Backspace 处理 ---- */
export function handleEnter(shift){
  let block=activeBlock();if(!block)return;
  const t=block.dataset.type;
  if(t==='hr'||t==='toc'){const p=buildTextBlock('');p.dataset.blank='0';block.after(p);focusBlock(p,0);return;}
  if(t==='math'){emit('math:open',block);return;}
  if(t==='table'){const ins=tableInsertRowBelow();if(ins&&ins.target){ins.target.focus();setCaret(ins.target,0);}scheduleMutate();return;}
  if(t==='codeblock'){
    if(shift){/* Shift+Enter 在代码块内同样换行 */}
    const root=$('code',block),c=getCaret(root);
    const src=root.textContent;const ns=src.slice(0,c.s)+'\n'+src.slice(c.e);
    rerenderCode(block,ns,c.s+1);return;
  }
  const root=block,c=getCaret(root);if(!c)return;
  const src=nodeToMd(block),left=src.slice(0,c.s),right=src.slice(c.e);

  // 开启围栏代码块
  let fm=left.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
  if(fm&&right===''){
    const lang=fm[3].trim();
    const cleanLang=lang.split(/\s+/)[0];
    const cb=/^mermaid$/i.test(cleanLang)?buildMermaidBlock(''):(cleanLang&&hasFenceRenderer(cleanLang)?buildFenceBlock(cleanLang,''):buildCodeblock(lang,''));
    block.replaceWith(cb);
    const p=buildTextBlock('');p.dataset.blank='0';cb.after(p);
    if(cb.dataset.type==='mermaid')toggleMermaidEdit(cb);
    else if(cb.dataset.type==='fence')toggleFenceEdit(cb);
    else focusBlock(cb,0);
    reorderLists();scheduleMutate();emit('history:commit','struct');return;
  }
  // 公式块
  if(/^\s*\$\$\s*$/.test(left)&&right===''){
    const mb=buildMathBlock('');block.replaceWith(mb);
    const p=buildTextBlock('');p.dataset.blank='0';mb.after(p);emit('math:open',mb);reorderLists();scheduleMutate();return;
  }
  // 水平分割线
  if(/^\s*([-*_])(\s*\1){2,}\s*$/.test(left)&&right===''){
    const hr=buildHr(left.trim());block.replaceWith(hr);
    const p=buildTextBlock('');p.dataset.blank='0';hr.after(p);focusBlock(p,0);scheduleMutate();return;
  }
  const info=detectLine(src);
  if(info.type==='list'){
    if(info.content.trim()===''&&right.trim()===''){ // 空列表项 -> 退出列表
      const nb=buildTextBlock('');nb.dataset.blank='0';block.replaceWith(nb);focusBlock(nb,0);reorderLists();scheduleMutate();return;
    }
    block=rerenderBlock(block,left,c.s,c.s);
    const ni={type:'list',indent:info.indent,ordered:info.ordered,bullet:info.bullet,dot:info.dot,task:!!info.task,
      order:info.ordered?(info.order||1)+1:1,checked:false};
    const prefix=makePrefix(ni);
    const nb=buildTextBlock(prefix+right);nb.dataset.blank='0';
    block.after(nb);reorderLists();focusBlock(nb,prefix.length);scheduleMutate();return;
  }
  if(info.type==='quote'){
    if(info.content.trim()===''&&right.trim()===''){
      const nb=buildTextBlock('');nb.dataset.blank='0';block.replaceWith(nb);focusBlock(nb,0);scheduleMutate();return;
    }
    block=rerenderBlock(block,left,c.s,c.s);
    const prefix='>'.repeat(info.depth)+' ';
    const nb=buildTextBlock(prefix+right);nb.dataset.blank='0';block.after(nb);focusBlock(nb,prefix.length);scheduleMutate();return;
  }
  // 标题 / 段落：拆分。空段落上 Enter 产生连续空行（0），普通段落拆分产生 1 个标准空行。
  block=rerenderBlock(block,left,c.s,c.s);
  const nb=buildTextBlock(right);nb.dataset.blank=src.trim()===''?'0':'1';block.after(nb);
  if(info.type==='heading')ensureTrailingParagraph();
  focusBlock(nb,0);scheduleMutate();
}
export function handleLineBreak(){
  const block=activeBlock();if(!block)return;
  if(block.dataset.type==='codeblock'){handleEnter();return;}
  if(!isTextBlock(block))return;
  editSource('  \n');
}
export function handleBackspace(){
  const block=activeBlock();if(!block)return false;
  const t=block.dataset.type;
  if(t==='hr'||t==='toc'){const prev=block.previousElementSibling||block.nextElementSibling;block.remove();if(prev)focusBlock(prev);scheduleMutate();return true;}
  if(t==='codeblock'){
    const root=$('code',block),c=getCaret(root);
    if(c&&c.collapsed&&c.s===0&&root.textContent===''){
      const nb=buildTextBlock('');block.replaceWith(nb);focusBlock(nb,0);scheduleMutate();return true;
    }
    return false;
  }
  if(!isTextBlock(block))return false;
  const c=getCaret(block);if(!c||!c.collapsed)return false;
  const src=nodeToMd(block),info=detectLine(src);
  // 用户实际点到的是“内容起点”（标题/列表/引用前缀之后），不是源码 0；
  // Backspace 在内容起点也应视为块首，否则会看起来像按键无响应。
  const atContentStart=!!info.prefix&&c.s===info.prefix.length;
  // 软换行边界：段落被 AST 合并为一个块时，光标在 `<br class="md-softbreak">` 之后、
  // 行首文本之前，Backspace 应删除这个软换行，而不是无动作。
  let atSoftBreak=false;
  try{
    const sel=getSelection(),r=sel&&sel.rangeCount?sel.getRangeAt(0):null;
    if(r&&r.collapsed&&r.startContainer.nodeType===3&&r.startOffset===0){
      const prev=r.startContainer.previousSibling;
      atSoftBreak=!!(prev&&prev.nodeType===1&&prev.classList&&prev.classList.contains('md-softbreak'));
    }
  }catch(e){}
  if(atSoftBreak&&src[c.s]==='\n'){
    const merged=src.slice(0,c.s)+src.slice(c.s+1);
    const nb=rerenderBlock(block,merged,c.s,c.s);
    focusBlock(nb,c.s);scheduleMutate();return true;
  }
  if(c.s>0&&src[c.s-1]==='\n'&&c.s<src.length&&src[c.s-1]!==' '){
    const merged=src.slice(0,c.s-1)+src.slice(c.s);
    const nb=rerenderBlock(block,merged,c.s-1,c.s-1);
    focusBlock(nb,c.s-1);scheduleMutate();return true;
  }
  if(c.s!==0&&!atContentStart)return false;
  if(info.type==='list'&&info.indent>0){changeIndent(-1);return true;}
  if(info.type!=='paragraph'){ // demote
    rerenderBlock(block,info.content,0,0);
    reorderLists();return true;
  }
  // merge with previous block
  const prev=block.previousElementSibling;
  if(!prev)return false;
  if(isTextBlock(prev)){
    // 当前非空块紧跟在空段落之后：Backspace 只删除该空段落（减少 1 个空行），不把内容并进空段落
    if(src!==''&&prev.dataset.type==='paragraph'&&!nodeToMd(prev).trim()){
      prev.remove();
      // 删除空占位后必须把当前块的前置空行归零；若它原本带 blank=1，保留会让 Backspace 看起来无效。
      block.dataset.blank='0';
      focusBlock(block,0);scheduleMutate();return true;
    }
    const ps=nodeToMd(prev),merged=ps+src;
    // 删除空段落时，后一块继承“无额外空行”（0），避免 prev 变成非空后 fallback 又补 1 个空行
    const next=block.nextElementSibling;
    if(!src&&next&&getBlockBlank(next)===0&&next.dataset.blank===undefined)next.dataset.blank='0';
    const nb=rerenderBlock(prev,merged,ps.length,ps.length);
    block.remove();focusBlock(nb,ps.length);reorderLists();scheduleMutate();return true;
  }else if(prev.dataset.type==='codeblock'){
    const code=$('code',prev);setCaret(code,code.textContent.length);return true;
  }else{
    focusBlock(prev);return true;
  }
}
export function changeIndent(dir){
  const block=activeBlock();if(!block||!isTextBlock(block))return;
  const info=detectLine(nodeToMd(block));
  if(info.type!=='list'){editSource(' '.repeat(State.tabSize));return;}
  const ni=Math.max(0,Math.min(6,info.indent+dir));
  if(ni===info.indent)return;
  const c=getCaret(block),delta=makePrefix({...info,indent:ni}).length-info.prefix.length;
  info.indent=ni;
  const src=makePrefix(info)+info.content;
  rerenderBlock(block,src,c.s+delta,c.e+delta);reorderLists();
}
export function reorderLists(){
  const blocks=topBlocks();
  blocks.forEach((b,i)=>{
    if(b.dataset.type!=='list'||!b.classList.contains('ordered'))return;
    const prev=blocks[i-1];
    // GFM 允许有序列表从任意数字起始：组首项（向前找不到同缩进有序项）保留用户书写的编号，而非强制为 1
    let exp=+b.dataset.order||1;let found=false;
    if(prev&&prev.classList&&prev.classList.contains('ordered')&&(+prev.dataset.indent||0)===(+b.dataset.indent||0)){
      exp=(+prev.dataset.order||1)+1;found=true;
    }else{
      // 跨越嵌套子列表向后查找最近的同缩进有序项，
      // 这样回到父层级时继续其编号（遇到非列表块 / 更小缩进 / 同缩进兄弟时重置）
      for(let j=i-1;j>=0;j--){
        const p=blocks[j];
        if(!p.classList||!p.classList.contains('list-item'))break;
        if((+p.dataset.indent||0)<(+b.dataset.indent||0))break;
        if((+p.dataset.indent||0)===(+b.dataset.indent||0)){
          if(p.classList.contains('ordered')){exp=(+p.dataset.order||1)+1;found=true;}
          break;
        }
      }
    }
    if(found&&exp!==+b.dataset.order){
      b.dataset.order=exp;
      const marker=$('.block-prefix',b);
      if(marker)marker.textContent=marker.textContent.replace(/\d+([.)])/,exp+'$1');
      else if(b.dataset.prefix!==undefined)b.dataset.prefix=b.dataset.prefix.replace(/\d+([.)])/,exp+'$1');
    }
  });
}

/* ---- 变更调度器 ---- */
export const scheduleMutate=debounce(()=>{
  ensureTrailingParagraph();emit('view:refresh');saveDraft();
  if((State.dirHandle||State.workspaceRoot)&&hasUnresolvedImages())resolveRelativeImages();
},()=>mutateDebounceMs());
// 大文档（block 数 > 500）时使用更长防抖，避免输入卡顿
export function mutateDebounceMs(){const n=editor?editor.children.length:0;return n>2000?300:n>500?200:120;}
export const _scheduleImages=debounce(()=>{if(State.dirHandle||State.workspaceRoot){requestAnimationFrame(resolveRelativeImages);}},150);
export function afterImmediate(){ensureTrailingParagraph();emit('view:refresh');markDirty();saveDraft();_scheduleImages();}
