import { uid, $$, $, escapeHtml, escapeAttr, State } from './core.js';
import { renderMath, offlineWarn } from './tex.js';
import { detectLine, filterStyle } from './line-type.js';
import { inlineRender } from './inline-render.js';
import { highlightCode } from './highlight.js';
import { parseFragmentViaBridge } from './fragment-bridge.js';
import { emit } from './events.js';

const cellRender=t=>t?inlineRender(t):'';
/* ============================================================
   块构造器
   ============================================================ */
export function createBlock(type){
  const el=document.createElement('div');
  el.className='md-block';el.dataset.type=type;el.id=uid();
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
    cls+=' heading h'+info.level;el.dataset.level=info.level;
    html='<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(info.prefix)+'</span><span class="block-content">'+inlineRender(info.content)+'</span><span class="heading-fold" contenteditable="false" title="折叠/展开本节" aria-label="折叠或展开本节">▾</span>';
  }else if(info.type==='quote'){
    cls+=' quote';el.dataset.depth=info.depth;el.style.setProperty('--d',info.depth);
    el.style.paddingLeft=(14+Math.max(0,info.depth-1)*20)+'px';
    html='<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(info.prefix)+'</span><span class="block-content">'+inlineRender(info.content)+'</span>';
  }else if(info.type==='list'){
    cls+=' list-item';el.style.setProperty('--indent',info.indent);el.dataset.indent=info.indent;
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
  el.className='md-block heading h'+level;el.dataset.level=level;
  if(setext)el.dataset.setext='1';
  if(raw)el.dataset.raw=raw;
  el.innerHTML='<span class="md-marker block-prefix" contenteditable="false">'+escapeHtml(prefix||('#'+level+' '))+'</span><span class="block-content">'+inlineRender(content||'')+'</span><span class="heading-fold" contenteditable="false" title="折叠/展开本节" aria-label="折叠或展开本节">▾</span>';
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
  wrap.innerHTML='<div class="code-actions" contenteditable="false"><span class="code-lang">'+escapeHtml(lang||'plain text')+'</span><button class="code-copy" type="button">复制</button></div><pre>'+highlightCode(code,(lang||'text').trim())+'</pre>';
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
export function renderMermaidBlock(block){
  const code=block.dataset.code||'',id='mmd'+(++mermaidSeq);
  const token=(block._mmdToken||0)+1;block._mmdToken=token;
  const view=$('.mermaid-view',block);if(!view)return;
  const svgBox=$('.mermaid-svg',view),msg=$('.mermaid-msg',view);
  block.classList.remove('fallback');
  if(!code.trim()){svgBox.innerHTML='';msg.textContent='（空图表）';return;}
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
        return;
      }
      svgBox.innerHTML=out.svg;msg.textContent='';block.classList.add('rendered');
    });
  }).catch(e=>{
    if(!block.isConnected||block._mmdToken!==token)return;
    block.classList.add('fallback');
    svgBox.innerHTML='<pre class="mermaid-fallback">'+escapeHtml(code)+'</pre>';
    const network=!navigator.onLine||/cdn|offline|load|network/i.test(e&&e.message||'');
    msg.textContent=network?'（离线/CDN 不可用，显示源码；联网后可重新渲染）':'（图表语法或渲染错误，显示源码）';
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
  let html='<div class="table-tools" contenteditable="false">'+
    '<button class="tt-btn" data-act="resize" type="button">尺寸…</button>'+
    '<button class="tt-btn" data-act="row-add-below" type="button">+ 行</button>'+
    '<button class="tt-btn" data-act="row-del" type="button">− 行</button>'+
    '<button class="tt-btn" data-act="col-add-right" type="button">+ 列</button>'+
    '<button class="tt-btn" data-act="col-del" type="button">− 列</button>'+
    '<button class="tt-btn" data-act="align-left" type="button">左对齐</button>'+
    '<button class="tt-btn" data-act="align-center" type="button">居中</button>'+
    '<button class="tt-btn" data-act="align-right" type="button">右对齐</button>'+
    '<button class="tt-btn" data-act="import-csv" type="button">导入CSV</button>'+
    '<button class="tt-btn" data-act="export-csv" type="button">导出CSV</button>'+
    '<button class="tt-btn danger" data-act="delete" type="button">删除表</button></div><table><thead><tr>';
  header.forEach((h,i)=>html+='<th contenteditable="true" data-align="'+(aligns[i]||'')+'">'+cellRender(h)+'</th>');
  html+='</tr></thead><tbody>';
  body.forEach(r=>{
    const cells=splitTableRow(r);html+='<tr>';
    header.forEach((_,i)=>html+='<td contenteditable="true" data-align="'+(aligns[i]||'')+'">'+cellRender(cells[i]||'')+'</td>');
    html+='</tr>';
  });
  html+='</tbody></table>';
  wrap.innerHTML=html;$$('th',wrap).forEach(th=>{const h=document.createElement('span');h.className='col-resizer';h.contentEditable='false';th.appendChild(h);});
  return wrap;
}
