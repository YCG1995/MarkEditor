import { blockSeparator, ensureTrailingParagraph } from './serialize.js';
import { CurrentParseContext, setCurrentParseContext } from './inline-render.js';
import { State, $, editor, $$ } from './core.js';
import { buildFrontMatter, buildMermaidBlock, buildFenceBlock, buildCodeblock, buildIndentedCodeblock, buildMathBlock, isSepRow, buildTable, buildTextBlock, buildFootnoteDefinition, buildCallout, buildHtmlP, buildHeadingBlock, buildHtmlBlock, buildHr, buildToc, renderMermaidBlock, renderPendingFenceBlocks, loadMermaid, setCompactMode, isCompactMd, compactFragment, compactMode } from './block-build.js';
import { hasFenceRenderer } from './plugins/fence-registry.js';
import { parseBlocks } from '../md/block-parser.js';
import { emit } from './events.js';
import { MathEngine, loadKatex, renderMath } from './tex.js';
import { bindParseFragment } from './fragment-bridge.js';

/* ============================================================
   完整 Markdown 解析器 -> 块的 DocumentFragment
   ============================================================ */

function buildCodeOrFence(lang, code, fence='```') {
  const clean=String(lang||'').trim().split(/\s+/)[0];
  if(/^mermaid$/i.test(clean)) return buildMermaidBlock(code);
  if(clean && hasFenceRenderer(clean)) return buildFenceBlock(clean,code,fence);
  return buildCodeblock(String(lang||'').trim(),code,fence);
}

const REF_DEF_RE=/^( {0,3})\[([^\]^]+)\]:[ \t]*<?([^\s>]+)>?(?:[ \t]+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?[ \t]*$/;
// 引用定义预扫描：只收集顶层、非代码块/非 frontmatter 的 `[id]: url`。
// 旧实现对所有行无条件匹配，会把 fenced code / 缩进代码里的 `[x]: url` 当成定义，
// 既污染 references，也会在文末重复输出。这里用与块解析一致的围栏/缩进判断。
function collectReferenceDefinitions(lines){
  const refs={},defs=[],indices=[];
  let i=0;
  // frontmatter 只在文档第一行开始，整体跳过
  if(lines.length&&/^---\s*$/.test(lines[0])){
    let j=1;while(j<lines.length&&!/^(---|\.\.\.)\s*$/.test(lines[j]))j++;
    if(j<lines.length)i=j+1;
  }
  let fence=null;
  for(;i<lines.length;i++){
    const clean=lines[i].replace(/[\uE000\uE001]/g,'');
    if(fence){
      const close=new RegExp('^ {0,3}'+fence.ch.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'{'+fence.len+',}\\s*$');
      if(close.test(clean))fence=null;
      continue;
    }
    const fm=clean.match(/^( {0,3})(`{3,}|~{3,})(.*)$/);
    if(fm){
      fence={ch:fm[2][0],len:fm[2].length};
      continue;
    }
    // 4 空格 / Tab 起首是缩进代码，不是引用定义
    if(/^(?: {4}|\t)/.test(clean))continue;
    const m=clean.match(REF_DEF_RE);
    if(!m)continue;
    const key=m[2].trim().toLowerCase();
    refs[key]={url:m[3],title:m[4]||m[5]||m[6]||''};
    defs.push(lines[i]);indices.push(i);
  }
  return {refs,defs,indices};
}

export function countBlankLines(lines,start){
  // 与 parseMarkdown 的空行判断保持完全一致：需剥离源码切换渲染时注入的私用区光标标记 \uE000/\uE001。
  // 若不一致（例如 countBlankLines 用 lines[k].trim() 而此处剥离标记），含标记的空行会被判为 0 个，
  // 导致 i+=0 死循环卡死。统一判断 + 保底前进。
  let k=start;
  while(k<lines.length&&lines[k].replace(/[\uE000\uE001]/g,'').trim()==='')k++;
  return k-start;
}
// 空行模型：每个源码空行生成 1 个可见空段落（1 个空段落 = 1 个空行），
// 非空块用 data-blank 记录其前置空行数（0 表示软换行/紧凑列表）；文末用占位段落记录尾随空行数。
// fragment 模式（粘贴、callout 正文）不生成文末占位，末尾空行用空段落保留。
function addEmpty(frag){frag.appendChild(buildTextBlock(''));}

/* 容器（列表/引用）里的围栏代码块：AST 的 list/blockquote 目前按 raw 逐行投影为文本块，
   这会把 ``` 围栏拆成普通段落，导致代码块不渲染、页面残留反引号。这里在投影时识别
   容器内的围栏，剥掉容器前缀后生成真正的 codeblock，并记录前缀供序列化还原。 */
function containerFenceOpen(line,kind){
  let prefix='',rest=String(line||'');
  if(kind==='quote'){
    const q=/^( {0,3}> ?)+/.exec(rest);
    if(q){prefix=q[0];rest=rest.slice(prefix.length);}
  }
  const m=/^( {0,3})(`{3,}|~{3,})(.*)$/.exec(rest);
  if(!m)return null;
  return {prefix:prefix+m[1],fence:m[2],info:m[3].trim()};
}
function stripContainerPrefix(line,open,kind){
  const raw=String(line||'');
  if(raw.startsWith(open.prefix))return raw.slice(open.prefix.length);
  // 引用里的空行常写成单独的 ">"，去掉引用标记后按空代码行处理。
  if(kind==='quote'&&/^\s{0,3}>\s*$/.test(raw))return '';
  if(kind==='list'&&raw.trim()==='')return '';
  return null;
}
function projectContainerRaw(raw,kind,add,frag){
  const lines=String(raw||'').replace(/\n+$/,'').split('\n');
  const buf=[];
  const flush=()=>{
    if(!buf.length)return;
    for(const line of buf){
      if(line.trim()==='')addEmpty(frag);
      else add(buildTextBlock(line));
    }
    buf.length=0;
  };
  for(let i=0;i<lines.length;i++){
    const open=containerFenceOpen(lines[i],kind);
    if(!open){buf.push(lines[i]);continue;}
    const code=[];
    let j=i+1,closed=false;
    for(;j<lines.length;j++){
      const stripped=stripContainerPrefix(lines[j],open,kind);
      if(stripped==null){
        // 某些编辑器会在代码内容行保留比围栏更深的缩进；按原样保留，交给序列化器。
        code.push(lines[j]);
        continue;
      }
      if(new RegExp('^ {0,3}'+open.fence[0]+'{'+open.fence.length+',}\\s*$').test(stripped)){
        closed=true;break;
      }
      code.push(stripped);
    }
    if(!closed)j=lines.length;
    flush();
    const cleanLang=open.info.split(/\s+/)[0];
    const cb=/^mermaid$/i.test(cleanLang)?buildMermaidBlock(code.join('\n')):buildCodeOrFence(open.info,code.join('\n'),open.fence);
    cb.dataset.blank='0';
    if(open.prefix){
      cb.dataset.containerPrefix=open.prefix;
      cb.dataset.containerKind=kind;
      if(kind==='quote')cb.classList.add('container-quote');
      else{cb.classList.add('container-list');cb.style.setProperty('--container-indent',String(open.prefix.length||2));}
    }
    add(cb);
    i=j;
  }
  flush();
}

function projectAstNode(n,frag){
  const add=(el)=>{if(el){el.dataset.blank='0';frag.appendChild(el);}return el;};
  switch(n.type){
    case 'frontmatter':return add(buildFrontMatter(n.literal||n.raw||''));
    case 'heading':{
      const atx=/^( {0,3})(#{1,6})(?:[ \t]+|$)/.exec(n.raw||'');
      const prefix=atx?atx[2]+' ':'';
      return add(buildHeadingBlock(n.level||1,n.inlineRaw||'',prefix,!atx,n.raw||''));
    }
    case 'paragraph':{
      const raw=n.inlineRaw||'';
      if(/^\s*\[TOC\]\s*$/i.test(raw))return add(buildToc());
      const fn=/^\[\^([^\]\s]+)\]:\s*([\s\S]*)$/.exec(raw);
      if(fn)return add(buildFootnoteDefinition(fn[1],fn[2]));
      return add(buildTextBlock(raw));
    }
    case 'code':{
      const code=String(n.literal||'').replace(/\n$/,'');
      if(n.fenced){
        const lang=String(n.info||'').trim().split(/\s+/)[0];
        return add(buildCodeOrFence(lang,code,n.markup||'```'));
      }
      return add(buildIndentedCodeblock(code));
    }
    case 'html':return add(buildHtmlBlock(n.raw||n.literal||''));
    case 'thematic_break':return add(buildHr((n.raw||n.literal||'---').trim()));
    case 'table':return add(buildTable(String(n.raw||'').split('\n')));
    case 'blockquote':
    case 'list':{
      // 容器目前仍投影为可编辑的扁平行（列表缩进/引用前缀由 buildTextBlock 识别）；
      // 但容器内的围栏代码块必须保留为 codeblock，否则 ``` 会变成普通段落。
      projectContainerRaw(n.raw||'',n.type==='blockquote'?'quote':'list',add,frag);
      return;
    }
    case 'item':{
      for(const c of n.children||[])projectAstNode(c,frag);
      return;
    }
    default:{
      if(n.children&&n.children.length){for(const c of n.children)projectAstNode(c,frag);return;}
      if(n.raw)return add(buildTextBlock(n.raw));
      return;
    }
  }
}
function stripReferenceLines(lines,indices){
  const drop=new Set(indices||[]);
  const out=[];let pendingBlank=0,afterDef=false;
  for(let i=0;i<lines.length;i++){
    if(drop.has(i)){
      while(out.length&&out[out.length-1]==='')out.pop();
      afterDef=true;pendingBlank=0;continue;
    }
    const line=lines[i];
    if(line.trim()===''){
      if(afterDef)continue;
      pendingBlank++;continue;
    }
    if(afterDef){
      if(out.length&&out[out.length-1]!=='')out.push('');
      afterDef=false;pendingBlank=0;
    }else{
      for(let k=0;k<pendingBlank;k++)out.push('');
      pendingBlank=0;
    }
    out.push(line);
  }
  while(out.length&&out[out.length-1]==='')out.pop();
  return out.join('\n');
}
function finishProjection(frag,opts){
  if(compactMode)compactFragment(frag,{fragment:!!(opts&&opts.fragment)});
  return frag;
}
export function parseMarkdown(md,opts){
  const fragment=!!(opts&&opts.fragment);
  State._astSource=null;State._astExport=false;State._astEngine=false;State._astSection='';
  // Phase 4：完整文档默认走 AST；显式 engine=legacy 可回退逐行模型。
  if((opts&&opts.engine)==='legacy')return finishProjection(parseMarkdownLegacy(md,opts),opts);
  const source=String(md==null?'':md).replace(/\r\n?/g,'\n');
  // 源码→渲染会注入零宽光标标记；这些标记属于交互状态，不是 Markdown 语义。
  // 交给 legacy 的标记映射逻辑处理，避免 PUA 字符被 markdown-it 当成正文段落。
  if(/[\uE000\uE001]/.test(source))return parseMarkdownLegacy(md,opts);
  const lines=source.split('\n');
  setCurrentParseContext({references:{}});
  State.referenceDefinitions=[];
  const scanned=collectReferenceDefinitions(lines);
  CurrentParseContext.references=scanned.refs;
  State.referenceDefinitions=scanned.defs;
  const astSource=scanned.indices.length?stripReferenceLines(lines,scanned.indices):source;
  // 脚注定义、callout、块公式暂未进入 markdown-it 的块 AST；这些扩展文档继续走旧解析器，
  // 避免在扩展语法上回退（标准文档仍走 AST）。
  if(/^\[\^[^\]\s]+\]:/m.test(astSource)||/^\s*>\s*\[![A-Za-z]+\]/m.test(astSource)||/^\s*\$\$/m.test(astSource)){
    return finishProjection(parseMarkdownLegacy(md,opts),opts);
  }
  const doc=parseBlocks(astSource);
  State._astSource=source;State._astExport=true;State._astEngine=true;
  State._astGfm=!(opts&&opts.gfm===false);
  State._astSection=(opts&&opts.section)||'';
  const frag=document.createDocumentFragment();
  let firstProjected=true;
  for(const n of doc.children||[]){
    const blanks=Math.max(0,Number(n.blankBefore)||0);
    if(firstProjected&&blanks>0){
      // 文首空行沿用旧模型：记在第一个非空块的 data-blank 上，而不是生成空段落。
      // 这样 load('\n\nA') 仍是 [A(data-blank=2), 占位] 两块，光标与源码偏移保持一致。
      const before=frag.children.length;
      projectAstNode(n,frag);
      const first=Array.from(frag.children).slice(before).find(el=>el.dataset&&el.dataset.type);
      if(first)first.dataset.blank=String(blanks);
      firstProjected=false;
      continue;
    }
    for(let i=0;i<blanks;i++)addEmpty(frag);
    projectAstNode(n,frag);
    firstProjected=false;
  }
  // 文末占位段落：完整文档始终保留一个空段落锚点（与 legacy/ensureTrailingParagraph 一致），
  // data-blank 记录尾随空行数；否则块级 diff 会把旧占位当成“被删除”并重建节点。
  if(fragment){
    for(let i=0;i<(doc.trailingBlank||0);i++)addEmpty(frag);
  }else{
    const p=buildTextBlock('');
    p.dataset.blank=String(doc.trailingBlank||0);
    frag.appendChild(p);
  }
  if(!frag.firstChild)frag.appendChild(buildTextBlock(''));
  return finishProjection(frag,opts);
}
function parseMarkdownLegacy(md,opts){
  const fragment=!!(opts&&opts.fragment);
  const frag=document.createDocumentFragment();
  const lines=md.replace(/\r\n?/g,'\n').split('\n');setCurrentParseContext({references:{}});
  State.referenceDefinitions=[];
  const scanned=collectReferenceDefinitions(lines);
  CurrentParseContext.references=scanned.refs;
  State.referenceDefinitions=scanned.defs;
  let i=0,pendingBlank=0,afterRef=-1;
  // data-blank：该块前面有几个源码空行（0 表示软换行/紧凑列表；n 表示 n 个空行）。
  // 空段落只作为视觉占位，序列化时按“1 个空段落 = 1 个空行”处理，不再用 floor(n/2) 近似。
  const push=el=>{
    const empty=el.dataset.type==='paragraph'&&el.textContent==='';
    if(!empty){el.dataset.blank=String(pendingBlank);pendingBlank=0;}
    frag.appendChild(el);
  };
  while(i<lines.length){
    const line=lines[i], clean=line.replace(/[\uE000\uE001]/g,'');
    if(i===0&&/^---\s*$/.test(clean)){
      let j=1;while(j<lines.length&&!/^(---|\.\.\.)\s*$/.test(lines[j].replace(/[\uE000\uE001]/g,'')))j++;
      if(j<lines.length){push(buildFrontMatter(lines.slice(1,j).join('\n')));i=j+1;continue;}
    }
    // 围栏代码块：CommonMark 只允许 0–3 个空格缩进；4 空格起首是缩进代码块。
    let m=clean.match(/^( {0,3})(`{3,}|~{3,})(.*)$/);
    if(m){
      const fence=m[2],lang=m[3].trim();const buf=[];i++;
      const closeRe=new RegExp('^ {0,3}'+fence[0]+'{'+fence.length+',}\\s*$');
      while(i<lines.length&&!closeRe.test(lines[i].replace(/[\uE000\uE001]/g,''))){buf.push(lines[i]);i++;}
      i++;
      // 普通代码块要把源码切换注入的光标标记保留到 DOM，否则 restoreCanonicalMarkers
      // 找不到落点，切回渲染后光标丢失；渲染块/mermaid 的代码存在 dataset 里，仍剥离标记。
      const codeRaw=buf.join('\n'),cleanLang=lang.trim().split(/\s+/)[0];
      const keepMark=!/^mermaid$/i.test(cleanLang)&&!hasFenceRenderer(cleanLang);
      push(buildCodeOrFence(lang,keepMark?codeRaw:codeRaw.replace(/[\uE000\uE001]/g,''),fence));continue;
    }
    // 缩进代码块：4 空格或 1 个 Tab 起首。空行可以出现在代码块内部，尾部空行不进入代码。
    if(/^(?: {4}|\t)/.test(clean)){
      const buf=[lines[i].replace(/^(?:\t| {4})/,'')];i++;
      while(i<lines.length){
        const raw=lines[i], c=raw.replace(/[\uE000\uE001]/g,'');
        if(c.trim()===''){buf.push('');i++;continue;}
        if(!/^(?: {4}|\t)/.test(c))break;
        buf.push(raw.replace(/^(?:\t| {4})/,''));
        i++;
      }
      while(buf.length&&buf[buf.length-1]==='')buf.pop();
      push(buildIndentedCodeblock(buf.join('\n')));continue;
    }
    // 公式块
    if(/^\s*\$\$\s*.*$/.test(clean)){
      const tail=clean.replace(/^\s*\$\$/,'').replace(/\$\$\s*$/,'');
      if(/\$\$\s*$/.test(clean)&&tail.trim()){push(buildMathBlock(tail.trim(),false));i++;continue;}
      const buf=[];i++;while(i<lines.length&&!/^\s*\$\$\s*$/.test(lines[i].replace(/[\uE000\uE001]/g,''))){buf.push(lines[i]);i++;}i++;
      push(buildMathBlock(buf.join('\n').trim(),true));continue;
    }
    // 表格：单元格保留光标标记，分隔行单独清理。
    if(clean.includes('|')&&i+1<lines.length&&isSepRow(lines[i+1].replace(/[\uE000\uE001]/g,''))){
      const rows=[line,lines[i+1]];i+=2;
      while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){rows.push(lines[i]);i++;}
      push(buildTable(rows));continue;
    }
    const ref=clean.match(REF_DEF_RE);
    if(ref){
      // 引用定义被移到文末：删除紧邻其前的空段落，避免定义移除后正文多出一个空行。
      // 连续多个空行也只保留一个标准段间空行（由 pendingBlank 交给下一块）。
      let prevEl=frag.lastElementChild,removedSep=false;
      while(prevEl&&prevEl.dataset.type==='paragraph'&&!prevEl.textContent&&prevEl.dataset.blank===undefined){
        frag.removeChild(prevEl);removedSep=true;prevEl=frag.lastElementChild;
      }
      if(removedSep)pendingBlank=Math.max(pendingBlank,1);
      // 其上的光标标记前置到下一行（文末则落到占位段落）
      const mm=line.match(/[\uE000\uE001]/g);
      if(mm){if(i+1<lines.length)lines[i+1]=mm.join('')+lines[i+1];else if(!fragment)push(buildTextBlock(mm.join('')));}
      i++;afterRef=i;continue;
    }
    const fn=clean.match(/^\[\^([^\]\s]+)\]:\s*(.*)$/);
    if(fn){const body=[fn[2]];i++;while(i<lines.length&&(/^(?: {2,}|\t)/.test(lines[i])||(!lines[i]&&i+1<lines.length&&/^(?: {2,}|\t)/.test(lines[i+1])))){body.push(lines[i].replace(/^(?: {2,4}|\t)/,''));i++;}push(buildFootnoteDefinition(fn[1],body.join('\n')));continue;}
    // callout：> [!TYPE]
    let cm=clean.match(/^\s*>\s*\[!([A-Za-z]+)\]\s*(.*)$/);
    if(cm){
      const type=cm[1].toUpperCase();const title=cm[2]||'';
      const buf=[];i++;
      while(i<lines.length&&/^\s*>/.test(lines[i])){buf.push(lines[i].replace(/^\s*>\s?/,''));i++;}
      push(buildCallout(type,title,buf.join('\n')));continue;
    }
    // setext 标题（仅纯文本行，排除引用/列表/代码）
    const isPlainText=!clean.match(/^\s*(>|[-*+]\s|\d+[.)]\s|`{3,}|~{3,})/);
    if(i+1<lines.length&&/^=+\s*$/.test(lines[i+1])&&clean.trim()&&isPlainText){push(buildTextBlock('# '+line));i+=2;continue;}
    if(i+1<lines.length&&/^-+\s*$/.test(lines[i+1])&&clean.trim()&&isPlainText){push(buildTextBlock('## '+line));i+=2;continue;}
    // blank line(s)：段间每个空行生成 1 个可见空段落（1 个空段落 = 1 个源码空行）；
    // 文首空行交给第一个非空块的 data-blank；文末用占位段落记录尾随空行数（有内容时 cnt-1）。
    if(clean.trim()===''){
      const cnt=Math.max(1,countBlankLines(lines,i)); // 至少前进 1，杜绝 i+=0 导致的死循环
      const atEnd=i+cnt>=lines.length;
      // 光标标记(\uE000/\uE001)：第 l 个空行 → 第 l 个空段落；文首标记前置到下一行；文末集中到占位段落。
      const marks=new Array(cnt).fill('');
      for(let l=0;l<cnt;l++){const mm=lines[i+l].match(/[\uE000\uE001]/g);if(mm)marks[l]+=mm.join('');}
      // 紧跟在引用定义后的空行是“定义行移除后的分隔”，不应变成下一块的文首空行；
      // 引用定义统一移到文末后，这里直接丢弃这串空行，光标标记顺延到下一行。
      if(afterRef===i){
        i+=cnt;
        const carry=marks.join('');
        if(carry&&i<lines.length)lines[i]=carry+lines[i];
        afterRef=-1;
        continue;
      }
      if(atEnd){
        if(fragment){
          // 片段（粘贴/callout 正文）没有文末占位：末尾空行用空段落保留
          for(let z=0;z<Math.max(0,cnt-1);z++)push(buildTextBlock(marks[z]+(z===cnt-2?marks[cnt-1]:'')));
        }else{
          // 空文档 '' 不产生空行；其余文末空行数 = cnt-1（最后一个 \n 只是行结束）
          const blank=(i===0&&lines.length===1)?0:cnt-1;
          const p=buildTextBlock(marks.join(''));p.dataset.blank=String(Math.max(0,blank));frag.appendChild(p);
        }
      }else if(i===0){
        pendingBlank+=cnt; // 文首空行：交给第一个非空块
        const carry=marks.join('');if(carry&&i+cnt<lines.length)lines[i+cnt]=carry+lines[i+cnt];
      }else{
        for(let z=0;z<cnt;z++)push(buildTextBlock(marks[z]));
      }
      i+=cnt;continue;
    }
    // 原始 HTML 段落块：<p style/align>...</p>（宽松：也接受 </font> 等）
    let pm=clean.match(/^\s*<p(\s[^>]*)?>(.*)$/i);
    if(pm){
      const content=(pm[2]||'').replace(/<\/(p|font|span|div)>\s*$/i,'').trim();
      push(buildHtmlP(pm[1]||'',content));i++;continue;
    }
    push(buildTextBlock(line));i++;
  }
  if(!frag.firstChild)push(buildTextBlock(''));
  return frag;
}
// 解析文档片段（粘贴的多行文本等）：parseMarkdown 会重置全局引用定义/解析上下文，
// 这里保存并合并，避免片段解析把整篇文档的 [id]: url 定义清空
export function parseFragment(md){
  const savedDefs=State.referenceDefinitions||[],savedCtx=CurrentParseContext;
  // 片段用于粘贴/局部重渲染，沿用逐行块模型：纯文本多行粘贴保持“每行一段”的用户预期。
  // 片段的 DOM 很小，不做大文档紧凑投影，避免改变局部编辑手感。
  const wasCompact=compactMode;setCompactMode(false);
  const frag=parseMarkdownLegacy(md);
  setCompactMode(wasCompact);
  // 片段是独立投影，不能让调用方误以为整篇仍处于 AST 导出模式。
  State._astSource=null;State._astExport=false;State._astSection='';
  const newDefs=State.referenceDefinitions||[],newRefs=CurrentParseContext.references||{};
  State.referenceDefinitions=savedDefs.concat(newDefs.filter(d=>!savedDefs.includes(d)));
  setCurrentParseContext({references:Object.assign({},newRefs,savedCtx&&savedCtx.references||{})});
  return frag;
}
/* 块级粘贴：首行已经是标题/列表/引用/围栏等块语法，走 AST 投影以保留容器里的
   代码块、表格等结构；普通多行文本仍走 parseFragment 的“每行一段”模型。 */
export function parseBlockFragment(md){
  const savedDefs=State.referenceDefinitions||[],savedCtx=CurrentParseContext;
  const wasCompact=compactMode;setCompactMode(false);
  const frag=parseMarkdown(md,{fragment:true});
  setCompactMode(wasCompact);
  const newDefs=State.referenceDefinitions||[],newRefs=CurrentParseContext.references||{};
  State.referenceDefinitions=savedDefs.concat(newDefs.filter(d=>!savedDefs.includes(d)));
  setCurrentParseContext({references:Object.assign({},newRefs,savedCtx&&savedCtx.references||{})});
  return frag;
}
export function loadMarkdown(md,silent){
  // UTF-8 BOM 是文件编码标记，不属于 Markdown 正文；直接 load 字符串时也要剥离，
  // 否则 BOM 会被当作首个段落文字，源码往返后仍残留。
  md=String(md==null?'':md).replace(/^\uFEFF/,'');
  const compact=isCompactMd(md);
  setCompactMode(compact);State.compactProjection=compact;
  editor.classList.toggle('compact-projection',compact);
  document.body.classList.remove('welcome-doc');
  emit('load:before');
  editor.innerHTML='';
  editor.appendChild(parseMarkdown(md));
  ensureTrailingParagraph();emit('load:after-structure');
  // 不缓存原始文本：canonical 一律由块重新序列化（归一化），保证 load 帧 / 源码视图 / 光标区间三者一致
  State._serCache=null;State._serDirty=true;
  emit('load:after',{silent});
  emit('load:after-images');
  try{editor.classList.toggle('perf-large',editor.children.length>800);}catch(e){}
  rerenderAsyncBlocks();
  // 正文折叠等视图层模块在文档重建后恢复状态
  try{editor.dispatchEvent(new CustomEvent('me:content-loaded',{bubbles:true}));}catch(e){}
}
// 按需加载数学引擎：仅当文档中存在公式块时才请求 KaTeX CDN
export function ensureMathEngine(){
  if(MathEngine.katex)return Promise.resolve();
  if(!$$('.math-inline,.math-block').length)return Promise.resolve();
  return loadKatex();
}
// 重新渲染所有异步块（mermaid 图表、KaTeX 公式），用于加载/撤销重做后
export function rerenderAsyncBlocks(){
  const mermaidBlocks=$$('.mermaid-block');
  if(mermaidBlocks.length){
    if(window.mermaid){mermaidBlocks.forEach(b=>renderMermaidBlock(b));}
    else{loadMermaid().then(()=>mermaidBlocks.forEach(b=>renderMermaidBlock(b))).catch(()=>{});}
  }
  renderPendingFenceBlocks();
  ensureMathEngine().then(()=>{
    if(MathEngine.katex){$$('.math-inline,.math-block').forEach(mb=>{const tex=mb.dataset.tex;const out=$('.math-out',mb);if(tex&&out)out.innerHTML=renderMath(tex,mb.classList.contains('math-block')||mb.classList.contains('math-block-inline'));});}
  }).catch(()=>{});
}
bindParseFragment(parseFragment);
