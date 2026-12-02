/* 查找与替换：独立于菜单/设置，方便单独回归。 */
import { $, $$, editor, toast, markDirty } from '../core.js';
import { blockSource, setCaret, cellRender, invalidateTextNodes, ensureColResizer, scheduleMutate, rerenderBlock, rerenderCode, afterImmediate } from '../caret.js';
import { nodeToMd, topBlocks } from '../serialize.js';
import { commitHistory } from '../history.js';
/* ---------- 查找与替换 ---------- */
export let findMatches=[],findIdx=-1;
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
}
export function replaceOne(){
  if(!findMatches.length)return;const m=findMatches[findIdx<0?0:findIdx];if(!m)return;
  const rep=$('#find-rep').value;
  if(m.kind==='table'||m.target.tagName==='TD'||m.target.tagName==='TH'){
    const cell=m.target;const src=nodeToMd(cell);const ns=src.slice(0,m.start)+rep+src.slice(m.end);
    cell.innerHTML=cellRender(ns);invalidateTextNodes(cell);ensureColResizer(cell);setCaret(cell,m.start+rep.length);scheduleMutate();markDirty();
  }else if(m.target.dataset.type==='codeblock'){
    const root=$('code',m.target);const src=root.textContent;
    rerenderCode(m.target,src.slice(0,m.start)+rep+src.slice(m.end),m.start+rep.length);
  }else{
    const src=nodeToMd(m.target);rerenderBlock(m.target,src.slice(0,m.start)+rep+src.slice(m.end),m.start+rep.length);
  }
  commitHistory('struct');afterImmediate();
  // 停留在被替换处的位置（即原来的“下一处”），而非跳回第一个匹配
  const keep=findIdx<0?0:findIdx;
  runFind(false);
  if(findMatches.length)gotoMatch(Math.min(keep,findMatches.length-1));
}
export function replaceAll(){
  const re=buildFindRegex();if(!re)return;const rep=$('#find-rep').value;let n=0;
  topBlocks().forEach(b=>{
    if(['math','hr','toc','frontmatter','footnote'].includes(b.dataset.type))return;
    if(b.dataset.type==='callout'){
      $$('.callout-body > .md-block',b).forEach(inner=>{
        if(['math','hr','toc','frontmatter','footnote'].includes(inner.dataset.type))return;
        if(inner.dataset.type==='codeblock'){
          const root=$('code',inner);const ns=root.textContent.replace(re,()=>{n++;return rep;});
          if(ns!==root.textContent)rerenderCode(inner,ns);
        }else{const src=nodeToMd(inner);const ns=src.replace(re,()=>{n++;return rep;});if(ns!==src)rerenderBlock(inner,ns,undefined);}
      });return;
    }
    if(b.dataset.type==='codeblock'){
      const root=$('code',b);const ns=root.textContent.replace(re,(...a)=>{n++;return rep;});
      if(ns!==root.textContent)rerenderCode(b,ns);
    }else if(b.dataset.type==='table'){
      $$('th,td',b).forEach(cell=>{const orig=nodeToMd(cell);const ns=orig.replace(re,()=>{n++;return rep;});
        if(ns!==orig){cell.innerHTML=cellRender(ns);invalidateTextNodes(cell);ensureColResizer(cell);}});
    }else{
      const src=nodeToMd(b);const ns=src.replace(re,(...a)=>{n++;return rep;});
      if(ns!==src)rerenderBlock(b,ns,undefined);
    }
  });
  if(n){markDirty();commitHistory('struct');afterImmediate();}
  toast('已替换 '+n+' 处');runFind(true);
}