import { uid, $$, $, escapeHtml, escapeAttr, State } from './core.js';
import { renderMath, offlineWarn } from './tex.js';
import { detectLine, filterStyle } from './line-type.js';
import { inlineRender } from './inline-render.js';
import { highlightCode } from './highlight.js';
import { parseFragmentViaBridge } from './fragment-bridge.js';
import { emit } from './events.js';
import { getFenceRenderer } from './plugins/fence-registry.js';

const cellRender=t=>t?inlineRender(t):'';
/* ============================================================
   轻量块投影（大文档）
   - 空段落不再各占一个 DOM 块，空行折叠为下一块的 data-blank；
   - 去掉 .block-content/.li-body 包装层，正文直接挂在块上；
   - 只改变 DOM 投影，不改变 Markdown 语义；序列化仍由 data-blank 还原空行。
   ============================================================ */
export const COMPACT_THRESHOLD=200000;
export let compactMode=false;
const _sourcePool=new Map();
const SRC_KEY='__meCompactSource';
function internSource(s){let v=_sourcePool.get(s);if(v===undefined){v=s;_sourcePool.set(s,v);}return v;}
export function setCompactMode(v){compactMode=!!v;}
export function isCompactMd(md){return String(md==null?'':md).length>COMPACT_THRESHOLD;}
export function getCompactSource(el){return el&&el[SRC_KEY];}
export function isStrippedCompact(el){return !!(el&&el[SRC_KEY]!==undefined);}
export function copyCompactState(dst,src){
  if(src&&src[SRC_KEY]!==undefined){
    dst[SRC_KEY]=src[SRC_KEY];
  }else{
    delete dst[SRC_KEY];
  }
  if(src.dataset&&src.dataset.prefix!==undefined)dst.dataset.prefix=src.dataset.prefix;
}
function setBlockBlank(el,n){
  // blank=0/1/2/3 用 class 表达，避免每个块一个 data-blank 属性节点；>3 才保留属性记录精确值。
  if(n>3)el.dataset.blank=String(n);
  else if(el.dataset.blank!==undefined)delete el.dataset.blank;
  el.classList.toggle('blank1',n===1);
  el.classList.toggle('blank2',n===2);
  el.classList.toggle('blank3',n>=3);
  if(n>3)try{el.style.setProperty('--blank',String(n));}catch(e){}
}
export function prefixOf(el){
  if(!el||!el.dataset)return '';
  const t=el.dataset.type;
  if(t==='heading')return '#'.repeat(Math.max(1,Number(el.dataset.level)||1))+' ';
  if(t==='quote')return '>'.repeat(Math.max(1,Number(el.dataset.depth)||1))+' ';
  if(t==='list'){
    if(el.dataset.task==='1')return '- ['+(el.dataset.checked==='1'?'x':' ')+'] ';
    if(el.classList.contains('ordered'))return String(el.dataset.order||'1')+(el.dataset.dot||'.')+' ';
    return '- ';
  }
  return '';
}
export function getBlockBlank(el){  if(!el)return 0;
  if(el.dataset&&el.dataset.blank!==undefined&&el.dataset.blank!=='')return Math.max(0,Number(el.dataset.blank)||0);
  if(el.classList.contains('blank3'))return 3;
  if(el.classList.contains('blank2'))return 2;
  if(el.classList.contains('blank1'))return 1;
  return 0;
}
export function compactBlock(el,src){
  if(!el||!el.classList||!el.classList.contains('md-block'))return el;
  if(el.classList.contains('cx'))return el;
  const t=el.dataset.type;
  if(!['paragraph','heading','list','quote'].includes(t))return el;
  // 前缀只保留 data-prefix：静息态用 CSS ::before 显示，光标偏移由 compactPrefixLen 统一补偿。
  for(const p of Array.from(el.children)){
    if(p.classList&&p.classList.contains('block-prefix')){
      const pref=p.textContent;
      if(pref===prefixOf(el))delete el.dataset.prefix;
      else el.dataset.prefix=pref;
      p.remove();
    }
  }
  // 标题折叠箭头改由 CSS 伪元素承担，省掉每个标题一个 span。
  if(t==='heading'){
    for(const p of Array.from(el.children)){
      if(p.classList&&p.classList.contains('heading-fold')){p.remove();el.dataset.fold='1';}
    }
  }
  // 复杂行内块：静息态剥掉源码 marker，序列化直接用完整块源码；
  // 聚焦时再从源码重建完整行内投影（只影响一个块）。
  const inlineMarkers=el.querySelectorAll('.md-marker,.md-hidden').length;
  const interactive=el.querySelector('.task-box,.math-inline,.math-block-inline,.md-img,.footnote-ref');
  if(src!==undefined&&inlineMarkers>0&&!interactive&&el.dataset.setext!=='1'){
    el[SRC_KEY]=internSource(src);
    if(!interactive&&el.dataset.setext!=='1'){
      // 静息态只保留纯文本：粗体/行内代码/删除线等行内元素全部收进 WeakMap 源码，聚焦时再重建。
      el.textContent=el.textContent;
    }else{
      el.querySelectorAll('.md-marker,.md-hidden').forEach(n=>n.remove());
      el.normalize();
    }
  }
  // 内容包装层只承担光标锚点/样式，紧凑模式下正文可以直接作为块子节点。
  for(const w of Array.from(el.children)){
    if(!w.classList)continue;
    if(!w.classList.contains('block-content')&&!w.classList.contains('li-body'))continue;
    while(w.firstChild)el.insertBefore(w.firstChild,w);
    w.remove();
  }
  el.classList.add('cx');
  if(el.dataset.blank!==undefined)setBlockBlank(el,Math.max(0,Number(el.dataset.blank)||0));
  return el;
}
/* 从完整源码重建一个块；用于聚焦/重渲染后的活动块。 */
export function expandCompactBlock(el){
  if(!el||el[SRC_KEY]===undefined)return el;
  const src=el[SRC_KEY];if(src===undefined)return el;
  const saved=compactMode;setCompactMode(false);
  let fresh;
  try{fresh=buildTextBlock(src);}finally{setCompactMode(saved);}
  if(!fresh||!fresh.classList)return el;
  for(const p of Array.from(fresh.children)){
    if(p.classList&&p.classList.contains('block-prefix')){el.dataset.prefix=p.textContent;p.remove();}
    else if(el.dataset.type==='heading'&&p.classList&&p.classList.contains('heading-fold')){p.remove();el.dataset.fold='1';}
  }
  el.innerHTML=fresh.innerHTML;
  el.classList.add('compact-full');
  delete el[SRC_KEY];
  return el;
}
/* 活动块恢复一个可编辑内容容器：浏览器在“前缀 anchor + 裸文本”结构里
   execCommand/输入会把文本插到前缀之前；有 .block-content 后光标落在稳定容器内。 */
export function ensureCompactEditable(el){
  if(!el||!el.classList||!el.classList.contains('cx'))return;
  const t=el.dataset.type;
  if(!['paragraph','heading','list','quote'].includes(t))return;
  const hasPrefix=Array.from(el.children).some(c=>c.classList&&c.classList.contains('block-prefix'));
  if(!hasPrefix&&el.dataset.prefix===undefined&&t!=='paragraph')el.dataset.prefix=prefixOf(el);
  for(const c of el.children){
    if(c.classList&&(c.classList.contains('block-content')||c.classList.contains('li-body')))return;
  }
  const span=document.createElement('span');
  span.className=t==='list'?'li-body block-content':'block-content';
  for(const n of Array.from(el.childNodes)){
    if(n.nodeType===1&&n.classList&&(n.classList.contains('block-prefix')||n.classList.contains('heading-fold')||n.classList.contains('task-box')))continue;
    span.appendChild(n);
  }
  const pref=Array.from(el.children).find(c=>c.classList&&c.classList.contains('block-prefix'));
  el.insertBefore(span,pref?pref.nextSibling:el.firstChild);
}
/* 把完整投影中的空段落折叠成下一块的 data-blank。只用于完整文档，片段保持原样。 */
export function compactFragment(frag,opts={}){
  if(!frag||opts.fragment)return frag;
  const kids=Array.from(frag.children);
  let carry=0;
  kids.forEach((b,i)=>{
    const last=i===kids.length-1;
    const empty=b.dataset&&b.dataset.type==='paragraph'&&!b.textContent.trim();
    if(empty){
      carry+=last?(Number(b.dataset.blank)||0):(1+(Number(b.dataset.blank)||0));
      b.remove();
      return;
    }
    const blank=(Number(b.dataset.blank)||0)+carry;
    setBlockBlank(b,blank);
    carry=0;
  });
  // 完整文档保留一个文末锚点；它的 data-blank 记录尾随空行数。
  const p=buildTextBlock('');
  setBlockBlank(p,carry);
  frag.appendChild(p);
  return frag;
}
/* ============================================================
   块构造器
   ============================================================ */
export function createBlock(type){
  const el=document.createElement('div');
  el.className='md-block';el.dataset.type=type;
  return el;
}
export function buildMathInlineChildren(raw,display){
  const delim=display?'$$':'$';
  return '<span class="md-marker md-hidden math-delim" contenteditable="false">'+delim+'</span><span class="math-src md-hidden" contenteditable="false">'+escapeHtml(raw)+'</span><span class="md-marker md-hidden math-delim" contenteditable="false">'+delim+'</span><span class="math-out" contenteditable="false">'+renderMath(raw,display)+'</span>';
}
export function buildTextBlock(raw){
  // 原始 HTML 段落（宽松匹配闭合标签）
  let pm=String(raw).match(/^\s*<p(\s[^>]*)?>(.*)$/i);
  if(pm){
    const content=(pm[2]||'').replace(/<\/(p|font|span|div)>\s*$/i,'').trim();
    return buildHtmlP(pm[1]||'',content);
  }
  const info=detectLine(raw);
  if(info.type==='hr')return buildHr(raw.trim());
  if(info.type==='toc')return buildToc();
  const el=createBlock(info.type==='paragraph'?'paragraph':info.type);
  let cls='md-block',html='';
  if(info.type==='heading'){
    cls+=' heading h'+info.level;el.dataset.level=info.level;el.setAttribute('role','heading');el.setAttribute('aria-level',String(info.level));
    html='<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(info.prefix)+'</span><span class="block-content">'+inlineRender(info.content)+'</span><span class="heading-fold" contenteditable="false" title="折叠/展开本节" aria-label="折叠或展开本节">▾</span>';
  }else if(info.type==='quote'){
    cls+=' quote';el.dataset.depth=info.depth;el.style.setProperty('--d',info.depth);
    el.style.paddingLeft=(14+Math.max(0,info.depth-1)*20)+'px';
    html='<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(info.prefix)+'</span><span class="block-content">'+inlineRender(info.content)+'</span>';
  }else if(info.type==='list'){
    cls+=' list-item';
    if(info.indent){el.style.setProperty('--indent',info.indent);el.dataset.indent=info.indent;}
    if(info.ordered){cls+=' ordered';el.dataset.order=info.order;el.dataset.dot=info.dot||'.';}
    if(info.task){cls+=' task';el.dataset.task='1';if(info.checked){cls+=' checked';el.dataset.checked='1';}}
    html=(info.task?'<span class="task-box" contenteditable="false"></span>':'')+
      '<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(info.prefix)+'</span><span class="li-body block-content">'+inlineRender(info.content)+'</span>';
  }else{
    cls+=' paragraph';
    html='<span class="block-content">'+inlineRender(raw)+'</span>';
  }
  el.className=cls;
  el.innerHTML=html;
  if(compactMode)compactBlock(el,raw);
  return el;
}
/* ---------- Callout 提示块 ---------- */
export const CALLOUT_META={
  TIP:{icon:'💡',title:'提示'},NOTE:{icon:'📝',title:'备注'},WARNING:{icon:'⚠️',title:'警告'},
  IMPORTANT:{icon:'❗',title:'重要'},CAUTION:{icon:'🔥',title:'注意'},INFO:{icon:'ℹ️',title:'信息'},
  SUCCESS:{icon:'✅',title:'成功'},DANGER:{icon:'⛔',title:'危险'},QUESTION:{icon:'❓',title:'疑问'}
};
export function buildCallout(type,title,contentMd){
  const el=document.createElement('div');
  const tp=(type||'NOTE').toUpperCase();
  el.className='md-block callout callout-'+tp.toLowerCase();
  el.dataset.type='callout';el.dataset.callout=tp;el.id=uid();
  const meta=CALLOUT_META[tp]||{icon:'📌',title:tp};
  const t=title||meta.title;
  // 容器本身可编辑（正文子块可打字），仅标题头只读
  el.innerHTML='<div class="callout-head" contenteditable="false"><span class="callout-icon">'+meta.icon+'</span><span class="callout-title" contenteditable="false">'+escapeHtml(t)+'</span></div><div class="callout-body"></div>';
  const body=$('.callout-body',el);
  // callout 正文的末尾空行在 contentMd 里只表现为一个尾部 "\n"，而 fragment 解析会把
  // 文档末尾的单个换行当作行结束符。这里补一个 "\n"，让 "> a\n>" 这类末尾空行
  // 仍生成一个空段落，序列化时才能写回 ">"。
  const bodyMd=contentMd?(contentMd+(contentMd.endsWith('\n')?'\n':'')):'';
  body.appendChild(parseFragmentViaBridge(bodyMd));
  // 空行不应显示：callout 正文里的空段落块没有排版意义，隐藏它们。
  // 但只加隐藏 class，不删除 DOM —— 序列化要靠它们保留正文空行。
  // 若正文全空则保留首个空段落作为可编辑锚点，避免点不进去。
  const blocks=$$('.md-block',body);
  const emptyPara=blocks.map(bl=>bl.dataset.type==='paragraph'&&!bl.textContent.trim());
  const hasContent=emptyPara.some(x=>!x);
  let keptAnchor=false;
  blocks.forEach((bl,i)=>{
    if(!emptyPara[i])return;
    if(!hasContent&&!keptAnchor){keptAnchor=true;return;}
    bl.classList.add('callout-blank');
  });
  // 连锚点都没有（contentMd 为空字符串）时补一个
  if(!body.firstElementChild)body.appendChild(buildTextBlock(''));
  return el;
}
export function buildHtmlP(attrs,content){
  const el=document.createElement('div');
  el.className='md-block paragraph html-p';el.dataset.type='html-p';el.id=uid();
  const align=attrs.match(/\balign=['"]?([^'">\s]+)['"]?/i);
  const st=attrs.match(/\bstyle=['"]([^'"]*)['"]/i);
  let css=filterStyle(st?st[1]:'');
  if(align)css+=(css?';':'')+'text-align:'+align[1];
  el.dataset.css=css;el.dataset.attrs=attrs;
  el.innerHTML='<span class="block-content" style="'+escapeAttr(css)+'">'+inlineRender(content)+'</span>';
  return el;
}
export function buildHeadingBlock(level,content,prefix,setext,raw){
  const el=createBlock('heading');
  el.className='md-block heading h'+level;el.dataset.level=level;el.setAttribute('role','heading');el.setAttribute('aria-level',String(level));
  if(setext)el.dataset.setext='1';
  if(raw)el.dataset.raw=raw;
  el.innerHTML='<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(prefix||('#'+level+' '))+'</span><span class="block-content">'+inlineRender(content||'')+'</span><span class="heading-fold" contenteditable="false" title="折叠/展开本节" aria-label="折叠或展开本节">▾</span>';
  if(compactMode)compactBlock(el,raw||((prefix||'')+(content||'')));
  return el;
}
export function buildHtmlBlock(raw){
  const el=createBlock('html');
  el.className='md-block html-block';el.dataset.raw=String(raw||'');el.setAttribute('contenteditable','false');
  el.innerHTML='<pre class="html-block-src">'+escapeHtml(raw||'')+'</pre>';
  return el;
}
export function buildHr(src){
  const el=document.createElement('div');
  el.className='md-block hr-block';el.dataset.type='hr';el.dataset.src=String(src||'---').replace(/[\uE000\uE001]/g,'');
  el.setAttribute('contenteditable','false');el.id=uid();
  el.innerHTML='<hr>';return el;
}
export function buildToc(){
  const el=document.createElement('div');
  el.className='md-block toc-block';el.dataset.type='toc';
  el.setAttribute('contenteditable','false');el.id=uid();
  el.innerHTML='<div class="toc-title">目录</div><div class="toc-list"></div>';
  return el;
}
export function buildCodeblock(lang,code,fence='```'){
  const wrap=document.createElement('div');
  wrap.className='md-block codeblock';wrap.dataset.type='codeblock';
  wrap.dataset.lang=(lang||'').trim();wrap.dataset.fence=fence;wrap.id=uid();
  wrap.setAttribute('contenteditable','false');
  const hlLang=String(lang||'').trim().split(/\s+/)[0]||'text';
  wrap.innerHTML='<div class="code-actions" contenteditable="false"><span class="code-lang">'+escapeHtml(lang||'plain text')+'</span><button class="code-copy" type="button">复制</button></div><pre>'+highlightCode(code,hlLang)+'</pre>';
  return wrap;
}
// 缩进代码块（4 空格/Tab）与 fenced code 共用 DOM，但序列化必须写回缩进形式。
export function buildIndentedCodeblock(code){
  const b=buildCodeblock('',code,'```');b.dataset.indented='1';return b;
}
/* ---- mermaid 图表（CDN 加载，失败时回退为源码） ---- */
export let MermaidState={p:null,ok:null,theme:null};
export const MERMAID_CDNS=[
  'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js',
  'https://unpkg.com/mermaid@10/dist/mermaid.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.1/mermaid.min.js'
];
export function mermaidTheme(){return State.theme&&State.theme.includes('dark')?'dark':'default';}
// 消毒 mermaid 代码：移除 click 事件中的 javascript: 协议和危险回调（整行移除）
export function sanitizeMermaidCode(code){
  return String(code)
    .split('\n').map(line=>{
      if(/click\s+\S+.*(?:href\s+)?"?\s*javascript:/i.test(line))return '';
      if(/callback\s*\([^)]*javascript:/i.test(line))return '';
      return line;
    }).join('\n');
}
export function loadMermaid(){
  if(window.mermaid)return Promise.resolve(window.mermaid);
  if(navigator.onLine===false)return Promise.reject(new Error('offline'));
  if(MermaidState.p)return MermaidState.p;
  MermaidState.p=(async()=>{
    for(const url of MERMAID_CDNS){
      const reached=await new Promise(res=>{
        let done=false;
        const s=document.createElement('script');s.src=url;s.async=true;
        s.onload=()=>{if(!done){done=true;res(!!window.mermaid);}};
        s.onerror=()=>{if(!done){done=true;res(false);try{s.remove();}catch(e){}}};
        document.head.appendChild(s);
        setTimeout(()=>{if(!done){done=true;try{s.remove();}catch(e){}res(!!window.mermaid);}},5000);
      });
      if(reached&&window.mermaid)break;
    }
    if(!window.mermaid)throw new Error('mermaid cdn unavailable');
    const th=mermaidTheme();
    try{window.mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:th});MermaidState.theme=th;}catch(e){}
    MermaidState.ok=true;return window.mermaid;
  })().catch(e=>{MermaidState.p=null;if(navigator.onLine!==false)offlineWarn('图表');throw e;});
  return MermaidState.p;
}
export let mermaidSeq=0;
let mermaidChain=Promise.resolve();
export function cleanupMermaidArtifacts(){
  $$('body > [id^="dmmd"],body > [id^="dmermaid"]').forEach(el=>el.remove());
}
function notifyMermaidRendered(block){
  try{block.dispatchEvent(new CustomEvent('me:mermaid-rendered',{bubbles:true}));}catch(e){}
}
export function renderMermaidBlock(block){
  const code=block.dataset.code||'',id='mmd'+(++mermaidSeq);
  const token=(block._mmdToken||0)+1;block._mmdToken=token;
  const view=$('.mermaid-view',block);if(!view)return;
  const svgBox=$('.mermaid-svg',view),msg=$('.mermaid-msg',view);
  block.classList.remove('fallback');
  if(!code.trim()){svgBox.innerHTML='';msg.textContent='（空图表）';notifyMermaidRendered(block);return;}
  msg.textContent='图表加载中…';
  // Mermaid 的 render 使用全局临时容器，不能并发；串行队列避免多标签切换时互相污染。
  mermaidChain=mermaidChain.then(()=>loadMermaid()).then(mr=>{
    // 主题未变时不重复 initialize（每个图表渲染前都会经过这里）
    const th=mermaidTheme();
    if(MermaidState.theme!==th){try{mr.initialize({startOnLoad:false,securityLevel:'strict',theme:th});MermaidState.theme=th;}catch(e){}}
    // 消毒：过滤 click 事件中的 javascript: 协议和危险 URL
    const safeCode=sanitizeMermaidCode(code);
    return mr.render(id,safeCode).then(out=>{
      if(!block.isConnected||block._mmdToken!==token)return;
      if(/Syntax error in text|class="error-icon"/i.test(out.svg||'')){
        block.classList.add('fallback');
        svgBox.innerHTML='<pre class="mermaid-fallback">'+escapeHtml(code)+'</pre>';
        msg.textContent='（图表语法或渲染错误，显示源码）';
        notifyMermaidRendered(block);
        return;
      }
      svgBox.innerHTML=out.svg;msg.textContent='';block.classList.add('rendered');notifyMermaidRendered(block);
    });
  }).catch(e=>{
    if(!block.isConnected||block._mmdToken!==token)return;
    block.classList.add('fallback');
    svgBox.innerHTML='<pre class="mermaid-fallback">'+escapeHtml(code)+'</pre>';
    const network=!navigator.onLine||/cdn|offline|load|network/i.test(e&&e.message||'');
    msg.textContent=network?'（离线/CDN 不可用，显示源码；联网后可重新渲染）':'（图表语法或渲染错误，显示源码）';
    notifyMermaidRendered(block);
  });
}
export function renderPendingMermaidBlocks(root=document){
  if(!root||!root.querySelectorAll)return;
  root.querySelectorAll('.mermaid-block:not(.rendered):not(.fallback)').forEach(b=>renderMermaidBlock(b));
}
export function buildMermaidBlock(code){
  const el=document.createElement('div');
  el.className='md-block mermaid-block';el.dataset.type='mermaid';el.dataset.code=code;el.id=uid();
  el.setAttribute('contenteditable','false');
  el.innerHTML='<div class="code-actions" contenteditable="false"><span class="code-lang">mermaid</span>'+
    '<button class="mermaid-toggle" type="button">编辑</button>'+
    '<button class="code-copy" type="button">复制</button></div>'+
    '<div class="mermaid-view" contenteditable="false"><div class="mermaid-svg"></div><div class="mermaid-msg"></div></div>'+
    '<textarea class="mermaid-edit" hidden spellcheck="false"></textarea>';
  $('.mermaid-edit',el).value=code;
  requestAnimationFrame(()=>renderMermaidBlock(el));
  return el;
}
export function toggleMermaidEdit(block){
  const ta=$('.mermaid-edit',block),view=$('.mermaid-view',block),btn=$('.mermaid-toggle',block);
  if(ta.hidden){ta.hidden=false;view.hidden=true;btn.textContent='完成';ta.value=block.dataset.code;ta.focus();
    ta.setSelectionRange(ta.value.length,ta.value.length);
    ta.onkeydown=ev=>{
      ev.stopPropagation();
      if(ev.key==='Enter'&&ev.shiftKey){ev.preventDefault();toggleMermaidEdit(block);}
      else if(ev.key==='Escape'){ev.preventDefault();ta.value=block.dataset.code;toggleMermaidEdit(block);}
      else if(ev.key==='Tab'){ev.preventDefault();const a=ta.selectionStart,b=ta.selectionEnd;ta.value=ta.value.slice(0,a)+'  '+ta.value.slice(b);ta.selectionStart=ta.selectionEnd=a+2;}
    };
  }else{block.dataset.code=ta.value;ta.hidden=true;view.hidden=false;btn.textContent='编辑';renderMermaidBlock(block);emit('history:commit','struct');}
}
/* ---- 通用围栏渲染块（插件注册的语言，如 markmap / wavedrom） ---- */
export function buildFenceBlock(lang, code, fence='```'){
  const el=document.createElement('div');
  const cleanLang=String(lang||'').trim().toLowerCase();
  el.className='md-block fence-block';el.dataset.type='fence';el.dataset.lang=cleanLang;el.dataset.code=String(code||'');el.dataset.fence=fence;el.id=uid();
  el.setAttribute('contenteditable','false');
  el.innerHTML='<div class="code-actions" contenteditable="false"><span class="code-lang">'+escapeHtml(cleanLang||'fence')+'</span>'+
    '<button class="fence-toggle" type="button">编辑</button>'+
    '<button class="fence-full" type="button" aria-pressed="false" title="全屏查看">全屏</button>'+
    '<button class="fence-export" type="button" title="导出 SVG">导出 SVG</button>'+
    '<button class="code-copy" type="button">复制</button></div>'+
    '<div class="fence-zoom" contenteditable="false" role="group" aria-label="组件缩放">'+
    '<button class="fence-zoom-out" type="button" aria-label="缩小">−</button>'+
    '<button class="fence-zoom-label" type="button" title="复位到 100%">100%</button>'+
    '<button class="fence-zoom-in" type="button" aria-label="放大">+</button></div>'+
    '<div class="fence-view" contenteditable="false"><div class="fence-output"></div><div class="fence-msg"></div></div>'+
    '<textarea class="fence-edit" hidden spellcheck="false"></textarea>';
  $('.fence-edit',el).value=String(code||'');
  requestAnimationFrame(()=>renderFenceBlock(el));
  return el;
}

export function renderFenceBlock(block){
  const lang=String(block&&block.dataset.lang||'').toLowerCase();
  const code=String(block&&block.dataset.code||'');
  const renderer=getFenceRenderer(lang);
  const output=$('.fence-output',block),msg=$('.fence-msg',block);
  if(!output||!msg)return;
  block.classList.remove('fallback');
  const token=(block._fenceToken||0)+1;block._fenceToken=token;
  if(!renderer){
    block.classList.add('fallback');
    output.innerHTML='<pre class="fence-fallback">'+escapeHtml(code)+'</pre>';
    msg.textContent='（未注册的围栏渲染器：'+lang+'）';
    return;
  }
  if(!code.trim()){output.innerHTML='';msg.textContent='（空内容）';return;}
  msg.textContent='渲染中…';
  const ctx={
    lang, pluginId:renderer.source||'', output, message:text=>{if(block._fenceToken===token)msg.textContent=String(text||'');},
    theme:State.theme||'', source:code,
  };
  let result;
  try{result=renderer.render(code,block,ctx);}catch(error){
    if(block._fenceToken!==token)return;
    block.classList.add('fallback');output.innerHTML='<pre class="fence-fallback">'+escapeHtml(code)+'</pre>';
    msg.textContent='（渲染失败：'+(error&&error.message||error)+'）';
    return;
  }
  Promise.resolve(result).then(value=>{
    if(!block.isConnected||block._fenceToken!==token)return;
    if(typeof value==='string')output.innerHTML=value;
    block.classList.add('rendered');
    if(!output.innerHTML.trim())msg.textContent='（渲染器没有输出）';else msg.textContent='';
    try{block.dispatchEvent(new CustomEvent('me:fence-rendered',{bubbles:true,detail:{lang}}));}catch(e){}
  }).catch(error=>{
    if(!block.isConnected||block._fenceToken!==token)return;
    block.classList.add('fallback');output.innerHTML='<pre class="fence-fallback">'+escapeHtml(code)+'</pre>';
    msg.textContent='（渲染失败：'+(error&&error.message||error)+'）';
  });
}

export function renderPendingFenceBlocks(root=document){
  if(!root||!root.querySelectorAll)return;
  root.querySelectorAll('.fence-block:not(.rendered):not(.fallback)').forEach(b=>renderFenceBlock(b));
}

export function toggleFenceEdit(block){
  const ta=$('.fence-edit',block),view=$('.fence-view',block),btn=$('.fence-toggle',block);
  if(ta.hidden){
    ta.hidden=false;view.hidden=true;btn.textContent='完成';ta.value=block.dataset.code||'';ta.focus();
    ta.setSelectionRange(ta.value.length,ta.value.length);
    ta.onkeydown=ev=>{
      ev.stopPropagation();
      if(ev.key==='Enter'&&ev.shiftKey){ev.preventDefault();toggleFenceEdit(block);}
      else if(ev.key==='Escape'){ev.preventDefault();ta.value=block.dataset.code||'';toggleFenceEdit(block);}
      else if(ev.key==='Tab'){ev.preventDefault();const a=ta.selectionStart,b=ta.selectionEnd;ta.value=ta.value.slice(0,a)+'  '+ta.value.slice(b);ta.selectionStart=ta.selectionEnd=a+2;}
    };
  }else{
    block.dataset.code=ta.value;ta.hidden=true;view.hidden=false;btn.textContent='编辑';renderFenceBlock(block);emit('history:commit','struct');
  }
}

export function buildFrontMatter(src){
  const raw=String(src==null?'':src),clean=raw.replace(/[\uE000\uE001]/g,'');
  const el=createBlock('frontmatter');el.className='md-block frontmatter';el.setAttribute('contenteditable','false');el.dataset.src=clean;
  el.innerHTML='<pre>'+escapeHtml(raw)+'</pre>';return el;
}
export function buildFootnoteDefinition(id,content){
  const el=createBlock('footnote');el.className='md-block footnote-def';el.dataset.footnote=id;el.id='fn-'+id;el.setAttribute('contenteditable','false');
  el.innerHTML='<span class="footnote-label">[^'+escapeHtml(id)+']:</span> <span class="block-content">'+inlineRender(content)+'</span>';return el;
}
export function buildMathBlock(tex,multi=true){
  const el=document.createElement('div');
  const raw=String(tex==null?'':tex),clean=raw.replace(/[\uE000\uE001]/g,'');
  const isMulti=multi!==false;
  el.className='md-block math-block';el.dataset.type='math';el.dataset.tex=clean;
  el.dataset.mathMulti=isMulti?'1':'0';
  el.setAttribute('contenteditable','false');el.id=uid();
  el.innerHTML='<span class="math-hint">点击编辑 · Shift+Enter 完成</span><div class="math-out" contenteditable="false">'+renderMath(clean,true)+'</div>'+
    (raw!==clean?'<span class="math-src md-hidden" contenteditable="false">'+escapeHtml(raw)+'</span>':'')+
    '<textarea class="math-src-edit" hidden></textarea>';
  return el;
}
export function splitTableRow(line){
  let s=line.trim();
  // 源码模式的光标标记（\uE000/\uE001）可能出现在行的最前/最后；
  // 定位外层 | 时忽略它们以免产生幻影单元格，
  // 但保留在单元格文本中以便光标重映射。
  const lead=(s.match(/^[\uE000\uE001]*/)||[''])[0];
  let body=s.slice(lead.length);
  if(body.startsWith('|'))body=body.slice(1);
  s=lead+body;
  const trail=(s.match(/[\uE000\uE001]+$/)||[''])[0];
  let core=s.slice(0,s.length-trail.length);
  if(core.endsWith('|')&&!core.endsWith('\\|'))core=core.slice(0,-1);
  s=core+trail;
  const cells=[];let cur='',escaped=false,ticks=0;
  // 未被反斜杠转义的反引号若不成对（如快捷键文本 Ctrl+Shift+`），则不启用代码跨度屏蔽：
  // 否则单个孤立反引号会让 ticks 停在非零状态，吞掉其后所有真正的列分隔符 |，
  // 造成列错位，并在每次源码/渲染往返时把分列 | 不断转义累积进单元格（表格越来越多 |）。
  let backticks=0;
  for(let i=0;i<s.length;i++){
    if(s[i]==='`'){let sl=0;for(let j=i-1;j>=0&&s[j]==='\\';j--)sl++;if(sl%2===0)backticks++;}
  }
  const ticksEnabled=backticks%2===0;
  for(let i=0;i<s.length;i++){
    const ch=s[i];if(escaped){cur+=ch;escaped=false;continue;}if(ch==='\\'){cur+=ch;escaped=true;continue;}
    if(ch==='`'){
      if(ticksEnabled){let n=1;while(s[i+n]==='`')n++;ticks=ticks===n?0:(ticks?ticks:n);cur+=ch.repeat(n);i+=n-1;}
      else cur+=ch;
      continue;
    }
    if(ch==='|'&&(ticksEnabled?!ticks:true)){cells.push(cur.replace(/\\\|/g,'|').trim());cur='';}else cur+=ch;
  }
  cells.push(cur.replace(/\\\|/g,'|').trim());return cells;
}
export function isSepRow(line){return /^\s*\|?[\s:|-]+\|?\s*$/.test(line)&&line.includes('-')}
export function buildTable(rows){
  const header=splitTableRow(rows[0]);
  const sepRow=String(rows[1]||'').replace(/[\uE000\uE001]/g,'');
  const aligns=splitTableRow(sepRow).map(c=>{
    const l=c.startsWith(':'),r=c.endsWith(':');
    return l&&r?'center':r?'right':l?'left':'';
  });
  const body=rows.slice(2);
  const wrap=document.createElement('div');
  wrap.className='md-block table-block';wrap.dataset.type='table';wrap.id=uid();
  // 保存原始分隔行，使 tableToMd 能精确回写用户书写的对齐格式（如 |:--|:-:|--:|）
  wrap.dataset.sep=sepRow;
  wrap.setAttribute('contenteditable','false');
  let html='<div class="table-tools" contenteditable="false" role="toolbar" aria-label="表格工具栏">'+
    '<button class="tt-btn" data-act="resize" type="button" aria-label="调整表格尺寸">尺寸…</button>'+
    '<button class="tt-btn" data-act="row-add-below" type="button" aria-label="在下方插入行">+ 行</button>'+
    '<button class="tt-btn" data-act="row-del" type="button" aria-label="删除当前行">− 行</button>'+
    '<button class="tt-btn" data-act="row-move-up" type="button" aria-label="上移当前行" title="上移当前行">↑</button>'+
    '<button class="tt-btn" data-act="row-move-down" type="button" aria-label="下移当前行" title="下移当前行">↓</button>'+
    '<button class="tt-btn" data-act="col-add-right" type="button" aria-label="在右侧插入列">+ 列</button>'+
    '<button class="tt-btn" data-act="col-del" type="button" aria-label="删除当前列">− 列</button>'+
    '<button class="tt-btn" data-act="col-move-left" type="button" aria-label="左移当前列" title="左移当前列">←</button>'+
    '<button class="tt-btn" data-act="col-move-right" type="button" aria-label="右移当前列" title="右移当前列">→</button>'+
    '<button class="tt-btn" data-act="align-left" type="button" aria-label="整列左对齐">左对齐</button>'+
    '<button class="tt-btn" data-act="align-center" type="button" aria-label="整列居中">居中</button>'+
    '<button class="tt-btn" data-act="align-right" type="button" aria-label="整列右对齐">右对齐</button>'+
    '<button class="tt-btn" data-act="import-csv" type="button" aria-label="从 CSV 导入表格">导入CSV</button>'+
    '<button class="tt-btn" data-act="export-csv" type="button" aria-label="导出表格为 CSV">导出CSV</button>'+
    '<button class="tt-btn danger" data-act="delete" type="button" aria-label="删除整个表格">删除表</button></div>'+
    '<div class="table-scroll"><table><thead><tr>';
  header.forEach((h,i)=>html+='<th contenteditable="true" data-align="'+(aligns[i]||'')+'">'+cellRender(h)+'</th>');
  html+='</tr></thead><tbody>';
  body.forEach(r=>{
    const cells=splitTableRow(r);html+='<tr>';
    header.forEach((_,i)=>html+='<td contenteditable="true" data-align="'+(aligns[i]||'')+'">'+cellRender(cells[i]||'')+'</td>');
    html+='</tr>';
  });
  html+='</tbody></table></div>';
  wrap.innerHTML=html;$$('th',wrap).forEach(th=>{const h=document.createElement('span');h.className='col-resizer';h.contentEditable='false';th.appendChild(h);});
  return wrap;
}
