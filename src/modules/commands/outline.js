/* 大纲、目录、标题编号与状态栏：独立于命令注册和菜单。 */
import { $, $$, editor, State, countWords, debounce, paperScroll } from '../core.js';
import { serialize } from '../serialize.js';
import { headingPlainText } from '../heading-text.js';
import { mutateDebounceMs } from '../caret.js';
import { on } from '../events.js';
import { taskStats } from '../task-stats.js';
/* ---------- outline / TOC ---------- */
// O(N) 计算每个标题是否拥有更深层级的子标题：单调栈维护最近祖先链，
// 每个标题只需把"有子标题"标记回写给栈顶祖先。
export function computeHasChild(heads){
  const hasChild=new Array(heads.length).fill(false);
  const stack=[];
  for(let i=0;i<heads.length;i++){
    const lv=+heads[i].dataset.level;
    while(stack.length&&stack[stack.length-1].lv>=lv)stack.pop();
    if(stack.length)hasChild[stack[stack.length-1].i]=true;
    stack.push({i,lv});
  }
  return hasChild;
}
export const refreshOutline=debounce(()=>{
  const all=$$('.heading',editor),keyOf=new Map(all.map((h,i)=>[h,String(i)])),q=($('#outline-filter').value||'').trim().toLowerCase(),heads=all.filter(h=>+h.dataset.level<=State.outlineMaxLevel&&(!q||headingPlainText(h).toLowerCase().includes(q)));
  const nav=$('#outline');nav.innerHTML='';
  $('#outline-count').textContent=all.length?heads.length+'/'+all.length:'';
  if(!heads.length){nav.innerHTML='<div class="ol-empty">'+(all.length?'没有匹配标题':'暂无标题<br>输入 # 开头创建标题后，大纲会自动生成')+'</div>';return;}
  const numMap=buildHeadingNumberMap();
  const hasChild=computeHasChild(heads);
  ensureOutlineDefaultCollapsed(heads,hasChild,keyOf);
  const collapsed=State.outlineCollapsed;
  // 遍历维护“被折叠祖先”的层级栈，决定每个标题的显隐
  const hiddenStack=[];
  heads.forEach((h,i)=>{
    const lv=+h.dataset.level;
    while(hiddenStack.length&&hiddenStack[hiddenStack.length-1]>=lv)hiddenStack.pop();
    const isHidden=hiddenStack.length>0;
    const key=keyOf.get(h);const isCollapsed=collapsed.has(key);
    const b=document.createElement('div');
    b.className='ol-item ol-l'+lv+(isCollapsed?' ol-collapsed':'')+(hasChild[i]?'':' ol-leaf')+(isHidden?' ol-hidden':'');
    b.dataset.target=key;b.dataset.lv=lv;b.dataset.haschild=hasChild[i]?'1':'0';
    const caret=document.createElement('span');caret.className='ol-caret';caret.textContent='▾';caret.title=isCollapsed?'展开':'折叠';
    const label=document.createElement('span');label.className='ol-label';label.textContent=(numMap.get(h)||'')+headingPlainText(h);
    b.appendChild(caret);b.appendChild(label);
    if(hasChild[i]){
      caret.addEventListener('click',ev=>{
        ev.stopPropagation();
        if(collapsed.has(key))collapsed.delete(key);else collapsed.add(key);
        syncOutlineVisibility();
      });
    }
    b.addEventListener('click',()=>h.scrollIntoView({behavior:'smooth',block:'start'}));
    nav.appendChild(b);
    if(isCollapsed)hiddenStack.push(lv);
  });
  syncOutlineVisibility();invalidateHeadingOffsets();
},100);
// 依据 State.outlineCollapsed 同步刷新现有大纲项的显隐（不重建 DOM，保证手机端即时响应）
export function syncOutlineVisibility(){
  const items=$$('#outline .ol-item');if(!items.length)return;
  const collapsed=State.outlineCollapsed;const hiddenStack=[];
  items.forEach(b=>{
    const lv=+b.dataset.lv;
    while(hiddenStack.length&&hiddenStack[hiddenStack.length-1]>=lv)hiddenStack.pop();
    const isHidden=hiddenStack.length>0;
    const isCollapsed=collapsed.has(b.dataset.target);
    b.classList.toggle('ol-collapsed',isCollapsed);
    b.classList.toggle('ol-hidden',isHidden);
    const caret=$('.ol-caret',b);if(caret)caret.title=isCollapsed?'展开':'折叠';
    if(isCollapsed)hiddenStack.push(lv);
  });
  const toggleAll=$('#outline-toggle-all');
  if(toggleAll){const anyExpanded=items.some(b=>b.dataset.haschild==='1'&&!collapsed.has(b.dataset.target));toggleAll.textContent=anyExpanded?'折叠':'展开';}
}
export function ensureOutlineDefaultCollapsed(heads,hasChild,keyOf){
  if(State.outlineDefaultCollapsed!==null)return;
  const narrow=window.matchMedia('(max-width:820px)').matches;
  State.outlineDefaultCollapsed=narrow;
  if(narrow){for(let i=0;i<heads.length;i++)if(hasChild[i])State.outlineCollapsed.add(keyOf?keyOf.get(heads[i]):String(i));}
}
export let _headingOffsetCache=null; // {tops:[],heads:[]} 在 refreshOutline 后失效
export function invalidateHeadingOffsets(){_headingOffsetCache=null;}
export function getHeadingOffsets(){
  if(_headingOffsetCache)return _headingOffsetCache;
  const heads=$$('.heading',editor);
  const paperTop=paperScroll.getBoundingClientRect().top;
  const tops=heads.map(h=>h.getBoundingClientRect().top-paperTop+paperScroll.scrollTop);
  _headingOffsetCache={tops,heads};
  return _headingOffsetCache;
}
// 标题位置随缩放/页宽/侧栏/窗口/图片加载而变化，这些时机必须失效偏移缓存，否则滚动高亮错位
export function refreshTocAll(){
  const tocs=$$('.toc-block',editor);if(!tocs.length)return;
  const heads=$$('.heading',editor);
  const keyOf=new Map(heads.map((h,i)=>[h,String(i)]));
  const numMap=buildHeadingNumberMap();
  // 链接集合同一时刻对所有 [TOC] 块相同：先构建一次模板，再 clone 到每个块，避免重复创建
  const tpl=document.createDocumentFragment();
  heads.forEach(h=>{
    const a=document.createElement('a');a.className='toc-l'+h.dataset.level;
    a.dataset.target=keyOf.get(h);a.textContent=(numMap.get(h)||'')+headingPlainText(h);
    a.href='#';tpl.appendChild(a);
  });
  tocs.forEach(toc=>{
    const list=$('.toc-list',toc);if(!list)return;
    list.innerHTML='';list.appendChild(tpl.cloneNode(true));
  });
}

/* ---------- 任务进度与文档统计 ---------- */
export const updateTaskProgress=debounce(()=>{
  const el=$('#st-tasks');if(!el)return;
  let s={done:0,total:0};
  const src=State.sourceMode?$('#source-area'):null;
  if(src&&typeof src.value==='string')s=taskStats(src.value);
  else{
    const items=$$('#editor .md-block.task');
    if(items.length){s.total=items.length;items.forEach(b=>{if(b.classList.contains('checked')||b.dataset.checked==='1')s.done++;});}
  }
  if(!s.total){el.style.display='none';el.textContent='';el.removeAttribute('title');return;}
  el.style.display='';el.textContent='✓ '+s.done+'/'+s.total;
  el.title='任务完成 '+s.done+' / '+s.total+(s.done===s.total?'（全部完成）':'');
  el.classList.toggle('all-done',s.done===s.total);
},200);
/* ---------- 状态栏 ---------- */
export const updateStatus=debounce(()=>{
  const md=serialize();const w=countWords(md),n=w.cjk+w.words;
  const narrow=window.matchMedia&&window.matchMedia('(max-width:820px)').matches;
  const blocks=$$('#editor .md-block').length;
  const mins=Math.max(1,Math.round(n/300));
  // 手机状态栏空间有限：保留字数/字符，不显示预计阅读时间
  $('#st-count').textContent=n+' 字 · '+w.chars+' 字符'+(n&&!narrow?' · 约 '+mins+' 分钟':'');
  $('#st-count').title='字数 '+n+' · 字符 '+w.chars+' · 段落 '+blocks+' · 预计阅读 '+mins+' 分钟';
  updateTaskProgress();
},()=>Math.max(mutateDebounceMs()*4,500));
export function updateBlockType(b){
  const el=$('#st-block-type');if(!b){el.textContent='段落';return;}
  const t=b.dataset.type;
  const map={paragraph:'段落',heading:'H'+b.dataset.level,quote:'引用',list:b.classList.contains('ordered')?'有序列表':(b.classList.contains('task')?'任务列表':'无序列表'),codeblock:'代码 · '+(b.dataset.lang||'text'),table:'表格',math:'公式',hr:'分割线',toc:'目录',frontmatter:'Front Matter',footnote:'脚注'};
  el.textContent=map[t]||t;
}

export function updateHeadingNumbering(){
  let el=document.getElementById('heading-number-style');
  if(!el){el=document.createElement('style');el.id='heading-number-style';document.head.appendChild(el);}
  if(!State.hn.enabled){el.textContent='';updateHeadingStatus();return;}
  const s=State.hn.startLevel;
  let css='#editor{counter-reset:';
  for(let i=1;i<=6;i++)css+='h'+i+' 0 ';
  css+=';}';
  for(let i=1;i<=6;i++){
    let rules='';
    if(i>=s)rules+='counter-increment:h'+i+';';
    if(i<6)rules+='counter-set:h'+(i+1)+' 0;';
    if(rules)css+='.heading.h'+i+'{'+rules+'}';
    if(i>=s){
      let content='';
      for(let j=s;j<=i;j++)content+='counter(h'+j+')"."';
      css+='.heading.h'+i+'::before{content:'+content+'" ";opacity:.85;}';
    }
  }
  el.textContent=css;
  updateHeadingStatus();
}
// 状态栏显示当前标题自动编号起始级别（编号关闭时隐藏）
export function updateHeadingStatus(){
  const el=$('#st-hn');if(!el)return;
  if(State.hn&&State.hn.enabled){el.style.display='';el.textContent='编号 · H'+State.hn.startLevel;}
  else el.style.display='none';
}

export function buildHeadingNumberMap(){
  const map=new Map();
  if(!State.hn.enabled)return map;
  const s=State.hn.startLevel,c=[0,0,0,0,0,0];
  $$('.heading',editor).forEach(h=>{
    const lv=+h.dataset.level;
    if(lv>=s)c[lv-1]++;
    for(let i=lv;i<6;i++)c[i]=0;
    let num='';
    if(lv>=s){for(let j=s-1;j<lv;j++)num+=c[j]+'.';num+=' ';}
    map.set(h,num);
  });
  return map;
}
on('view:refresh',()=>{refreshOutline();refreshTocAll();updateStatus();updateTaskProgress();});
on('load:after-structure',()=>{refreshOutline();refreshTocAll();updateStatus();updateTaskProgress();});
