/* 查找与替换：独立于菜单/设置，方便单独回归。 */
import { $, $$, editor, toast, markDirty } from '../core.js';
import { blockSource, setCaret, cellRender, invalidateTextNodes, ensureColResizer, scheduleMutate, rerenderBlock, rerenderCode, afterImmediate, textNodes, setRangePoint } from '../caret.js';
import { nodeToMd, topBlocks } from '../serialize.js';
import { commitHistory } from '../history.js';
import { expandReplacement } from '../replace-expand.js';
/* ---------- 查找与替换 ---------- */
export let findMatches=[],findIdx=-1;
/* ---------- 命中高亮：CSS Custom Highlight API，不支持时静默回退 ---------- */
const _rangeIdx=new Map();
let _ranges=[];
function highlightsSupported(){return typeof CSS!=='undefined'&&!!CSS.highlights&&typeof Highlight==='function';}
function pointAt(root,off){
  let e=_rangeIdx.get(root);
  if(!e){
    const nodes=textNodes(root);const starts=[];let acc=0;
    for(const n of nodes){starts.push(acc);acc+=n.nodeValue.length;}
    e={nodes,starts};_rangeIdx.set(root,e);
  }
  const {nodes,starts}=e;
  if(!nodes.length){const c=root.querySelector&&root.querySelector('.block-content,.li-body');return [c||root,0];}
  let lo=0,hi=nodes.length-1;
  while(lo<hi){const mid=(lo+hi+1)>>1;if(starts[mid]<=off)lo=mid;else hi=mid-1;}
  return [nodes[lo],Math.max(0,Math.min(nodes[lo].nodeValue.length,off-starts[lo]))];
}
export function clearFindHighlights(){
  _rangeIdx.clear();_ranges=[];
  if(!highlightsSupported())return;
  CSS.highlights.delete('me-find');CSS.highlights.delete('me-find-current');
}
function paintCurrent(){
  if(!highlightsSupported())return;
  const r=findIdx>=0?_ranges[findIdx]:null;
  if(r)CSS.highlights.set('me-find-current',new Highlight(r));
  else CSS.highlights.delete('me-find-current');
}
function buildAndPaint(){
  clearFindHighlights();
  _ranges=findMatches.map(m=>{
    try{
      const root=m.kind==='table'?m.target:(m.target.dataset.type==='codeblock'?$('code',m.target):m.target);
      const a=pointAt(root,m.start),b=pointAt(root,m.end);
      const r=document.createRange();
      setRangePoint(r,'setStart',a[0],a[1]);setRangePoint(r,'setEnd',b[0],b[1]);
      return r;
    }catch(e){return null;}
  });
  if(!highlightsSupported())return;
  CSS.highlights.set('me-find',new Highlight(..._ranges.filter(Boolean)));
  paintCurrent();
}
export function closeFind(){
  const bar=$('#findbar');if(bar)bar.classList.remove('show');
  clearFindHighlights();
}
export function openFind(focusRep){
  $('#findbar').classList.add('show');
  const sel=getSelection();const q=sel&&!sel.isCollapsed&&editor.contains(sel.anchorNode)?sel.toString():'';
  if(q)$('#find-q').value=q;
  setTimeout(()=>$(focusRep?'#find-rep':'#find-q').select(),30);
  runFind(true);
}
export function buildFindRegex(){
  const q=$('#find-q').value;if(!q)return null;
  const cs=$('#find-case').classList.contains('on');const rx=$('#find-regex').classList.contains('on');
  try{return new RegExp(rx?q:q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'+(cs?'':'i'));}catch(e){return null;}
}
export function runFind(reset){
  const re=buildFindRegex();findMatches=[];
  if(re){
    // 单次扫描内缓存 block 源码，避免同一块在多次遍历中被重复 nodeToMd 序列化
    const srcCache=new Map();
    const srcFor=b=>{if(!srcCache.has(b))srcCache.set(b,blockSource(b));return srcCache.get(b);};
    topBlocks().forEach(b=>{
      if(b.dataset.type==='table'){$$('th,td',b).forEach(cell=>scanText(cell,nodeToMd(cell),re,'table'));return;}
      if(['math','hr','toc','frontmatter','footnote'].includes(b.dataset.type))return;
      if(b.dataset.type==='callout'){
        $$('.callout-body > .md-block',b).forEach(inner=>{
          if(['math','hr','toc','frontmatter','footnote'].includes(inner.dataset.type))return;
          const src=inner.dataset.type==='codeblock'?$('code',inner).textContent:nodeToMd(inner);
          scanText(inner,src,re,inner.dataset.type==='codeblock'?'code':'block');
        });return;
      }
      scanText(b,srcFor(b),re,'block');
    });
  }
  if(reset)findIdx=-1;
  buildAndPaint();
  $('#find-count').textContent=findMatches.length?((findIdx<0?0:findIdx+1)+' / '+findMatches.length):'无结果';
  if(findMatches.length&&findIdx<0)gotoMatch(0);
}
export function scanText(target,text,re,kind){
  re.lastIndex=0;let m;
  while((m=re.exec(text))){
    findMatches.push({target,kind,start:m.index,end:m.index+m[0].length});
    if(!m[0]){
      re.lastIndex++;
      // 零长度匹配且游标已越过文本末尾（如 /$/g 在字符串末尾重复命中）时终止，杜绝死循环
      if(re.lastIndex>text.length)break;
    }
  }
}
export function gotoMatch(i){
  if(!findMatches.length)return;
  findIdx=(i+findMatches.length)%findMatches.length;
  const m=findMatches[findIdx];
  const root=m.kind==='table'?m.target:(m.target.dataset.type==='codeblock'?$('code',m.target):m.target);
  m.target.scrollIntoView({block:'center'});
  setCaret(root,m.start,m.end);
  $('#find-count').textContent=(findIdx+1)+' / '+findMatches.length;
  paintCurrent();
}
/* 正则模式：按匹配位置重新取分组；普通模式原样返回替换串。 */
function replacementFor(src,m,rep){
  if(!$('#find-regex').classList.contains('on'))return rep;
  const re=buildFindRegex();if(!re)return rep;
  re.lastIndex=m.start;
  const mm=re.exec(src);
  if(!mm||mm.index!==m.start)return rep;
  return expandReplacement(rep,mm[0],mm.slice(1));
}
export function replaceOne(){
  if(!findMatches.length)return;const m=findMatches[findIdx<0?0:findIdx];if(!m)return;
  const rep=$('#find-rep').value;
  if(m.kind==='table'||m.target.tagName==='TD'||m.target.tagName==='TH'){
    const cell=m.target;const src=nodeToMd(cell);const r=replacementFor(src,m,rep);const ns=src.slice(0,m.start)+r+src.slice(m.end);
    cell.innerHTML=cellRender(ns);invalidateTextNodes(cell);ensureColResizer(cell);setCaret(cell,m.start+r.length);scheduleMutate();markDirty();
  }else if(m.target.dataset.type==='codeblock'){
    const root=$('code',m.target);const src=root.textContent;const r=replacementFor(src,m,rep);
    rerenderCode(m.target,src.slice(0,m.start)+r+src.slice(m.end),m.start+r.length);
  }else{
    const src=nodeToMd(m.target);const r=replacementFor(src,m,rep);
    rerenderBlock(m.target,src.slice(0,m.start)+r+src.slice(m.end),m.start+r.length);
  }
  commitHistory('struct');afterImmediate();
  // 停留在被替换处的位置（即原来的“下一处”），而非跳回第一个匹配
  const keep=findIdx<0?0:findIdx;
  runFind(false);
  if(findMatches.length)gotoMatch(Math.min(keep,findMatches.length-1));
}
export function replaceAll(){
  const re=buildFindRegex();if(!re)return;const rep=$('#find-rep').value;let n=0;
  const isRegex=$('#find-regex').classList.contains('on');
  const repl=(...a)=>{n++;return isRegex?expandReplacement(rep,a[0],a.slice(1,-2)):rep;};
  topBlocks().forEach(b=>{
    if(['math','hr','toc','frontmatter','footnote'].includes(b.dataset.type))return;
    if(b.dataset.type==='callout'){
      $$('.callout-body > .md-block',b).forEach(inner=>{
        if(['math','hr','toc','frontmatter','footnote'].includes(inner.dataset.type))return;
        if(inner.dataset.type==='codeblock'){
          const root=$('code',inner);const ns=root.textContent.replace(re,repl);
          if(ns!==root.textContent)rerenderCode(inner,ns);
        }else{const src=nodeToMd(inner);const ns=src.replace(re,repl);if(ns!==src)rerenderBlock(inner,ns,undefined);}
      });return;
    }
    if(b.dataset.type==='codeblock'){
      const root=$('code',b);const ns=root.textContent.replace(re,repl);
      if(ns!==root.textContent)rerenderCode(b,ns);
    }else if(b.dataset.type==='table'){
      $$('th,td',b).forEach(cell=>{const orig=nodeToMd(cell);const ns=orig.replace(re,repl);
        if(ns!==orig){cell.innerHTML=cellRender(ns);invalidateTextNodes(cell);ensureColResizer(cell);}});
    }else{
      const src=nodeToMd(b);const ns=src.replace(re,repl);
      if(ns!==src)rerenderBlock(b,ns,undefined);
    }
  });
  if(n){markDirty();commitHistory('struct');afterImmediate();}
  toast('已替换 '+n+' 处');runFind(true);
}