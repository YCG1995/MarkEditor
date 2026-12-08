import { inlineRender } from './inline-render.js';
import { $, escapeAttr, $$, unescapeHtml, editor, State, markDirty } from './core.js';
import { CALLOUT_META, buildTextBlock, isStrippedCompact, getCompactSource, getBlockBlank, prefixOf } from './block-build.js';
import { filterStyle } from './line-type.js';

/* ============================================================
   序列化 DOM -> Markdown
   ============================================================ */
// 容器（列表/引用）内围栏块的每行前缀；空行只保留引用标记（">"），避免出现尾随空格。
export function containerPrefix(b,text){
  const prefix=b&&b.dataset?b.dataset.containerPrefix||'':'';
  if(!prefix)return String(text==null?'':text);
  return String(text==null?'':text).split('\n').map(line=>line?prefix+line:prefix.replace(/\s+$/,'')).join('\n');
}
// 允许原样回写的行内 HTML 标签（与 inlineRender 白名单对应）；
// 带 .md-marker 子节点的同名元素是 Markdown 语法生成的（如 ==高亮== -> <mark>），
// 交由 marker 正常序列化为语法，不按 HTML 标签回写。
export const INLINE_HTML_TAGS={KBD:'kbd',SUB:'sub',SUP:'sup',SMALL:'small',ABBR:'abbr',MARK:'mark',U:'u'};
// 从图片块的 data-md 还原用户书写的原始 src。
// 运行时 img.src 可能已被替换为临时 blob:（相对路径图片解析后，见 resolveRelativeImages）
// 或占位 data: URL（未解析时）；带缩放样式序列化时若直接取 img.src，会把重启即失效的
// 临时地址写回 Markdown、丢失原始相对路径。故以 data-md 中的原始路径为准，提取不到再兜底。
export function originalImageSrc(wrap,fallback){
  const md=wrap.dataset.md||'';
  let m=md.match(/!\[[^\]]*\]\(\s*<([^>]+)>/);          // 尖括号包裹（URL 可含空格）
  if(m)return m[1];
  m=md.match(/!\[[^\]]*\]\(\s*<?([^\s)>]+)>?/);         // 普通形式 ![alt](url ...)
  if(m)return m[1];
  m=md.match(/<img\b[^>]*\ssrc=["']([^"']*)["']/i);     // 原始 HTML <img src="...">
  if(m)return m[1];
  return fallback;
}
export function nodeToMd(node,depth=0){
  if(node.nodeType===3)return node.nodeValue.replace(/[\uE000\uE001]/g,'');
  if(node.nodeType!==1)return '';
  // 递归深度兜底：畸形深层嵌套（如粘贴的脏 HTML）不会栈溢出
  if(depth>100)return '';
  // 静息态的复杂行内块只保留渲染壳；源码由紧凑投影缓存提供，避免每个 marker 占 DOM。
  if(node.nodeType===1&&isStrippedCompact(node))return getCompactSource(node)||'';
  // 紧凑投影：前缀不在 DOM 里（聚焦时可能临时插回 .block-prefix）。
  if(node.dataset&&(node.dataset.prefix!==undefined||['heading','list','quote'].includes(node.dataset.type))){
    let hasPrefix=false,inner='';
    for(const c of node.childNodes){
      if(c.nodeType===1&&c.classList&&c.classList.contains('block-prefix'))hasPrefix=true;
      inner+=nodeToMd(c,depth+1);
    }
    const pref=node.dataset.prefix!==undefined?node.dataset.prefix:prefixOf(node);
    return (hasPrefix?'':pref)+inner;
  }
  if(node.tagName==='BR'){
    if(node.dataset&&node.dataset.mdHtml==='1')return '<br>';
    if(node.classList&&node.classList.contains('md-hardbreak'))return '  \n';
    return '\n';
  }
  // 行内 HTML（含原始 <br>）由 parser 标为 data-md-html；开闭标签已由两侧 md-marker 保存，
  // 这里只回写内容，避免标签本身再被序列化一遍，否则每次源码切换都会叠加一层标签。
  if(node.dataset&&node.dataset.mdHtml==='1'&&node.tagName!=='BR'){
    let inner='';for(const c of node.childNodes)inner+=nodeToMd(c,depth+1);
    return inner;
  }
  // 行内样式 span：text_stylize 生成的白名单 style 必须原样回写，
  // 否则渲染后序列化会只剩文字，撤销/保存/切换源码都会丢样式。
  if(node.tagName==='SPAN'&&!node.classList.contains('block-content')&&!node.classList.contains('li-body')){
    const style=filterStyle(node.getAttribute('style')||'');
    if(style){
      let inner='';for(const c of node.childNodes)inner+=nodeToMd(c,depth+1);
      return '<span style="'+escapeAttr(style)+'">'+inner+'</span>';
    }
  }
  // footnote-ref 必须在 INLINE_HTML_TAGS 之前判断：[^1] 渲染为 <sup class="footnote-ref">，
  // 若先走 SUP 分支会被回写为 <sup>[1]</sup> 而非原始 [^1] 语法
  if(node.classList.contains('footnote-ref')){const a=$('a',node);return '[^'+(a&&a.dataset.footnote||'')+']';}
  // 空 block-content / li-body（仅含 <br>）序列化为空字符串，避免空行块产出多余 \n
  if(node.tagName==='SPAN'&&(node.classList.contains('block-content')||node.classList.contains('li-body'))&&node.childNodes.length===1&&node.firstChild&&node.firstChild.tagName==='BR')return '';
  const it=INLINE_HTML_TAGS[node.tagName];
  if(it){
    // pandoc 语法生成的 sup/sub 回写为 ^x^ / ~x~，而非原样输出 HTML 标签
    if(node.classList.contains('md-pandoc')){
      let inner='';for(const c of node.childNodes)inner+=nodeToMd(c,depth+1);inner=inner.trim();
      return inner;
    }
    // 带 .md-marker 子节点的同名元素是 Markdown 语法生成的（如 ==高亮== -> <mark>），
    // 交由 marker 正常序列化为语法，不按 HTML 标签回写
    if(node.querySelector&&node.querySelector('.md-marker')){
      let out='';for(const c of node.childNodes)out+=nodeToMd(c,depth+1);return out;
    }
    let attrs='',inner='';
    if(node.tagName==='ABBR'&&node.title)attrs=' title="'+escapeAttr(node.title)+'"';
    for(const c of node.childNodes)inner+=nodeToMd(c,depth+1);
    return '<'+it+attrs+'>'+inner.replace(/^\s+|\s+$/g,'')+'</'+it+'>';
  }
  const cls=node.classList;
  if(cls.contains('math-block-inline'))return '$$'+(node.dataset.tex||'').replace(/[\uE000\uE001]/g,'')+'$$';
  if(cls.contains('math-inline'))return '$'+(node.dataset.tex||'').replace(/[\uE000\uE001]/g,'')+'$';
  // autolink <https://url> / bare URL autolink: 回写为原始 Markdown 语法
  if(cls.contains('md-autolink')){
    // node.textContent 含隐藏的 <、> marker；剥掉后再统一包一层，兼容邮箱 autolink。
    let t=node.textContent.trim();
    if(t.startsWith('<'))t=t.slice(1);
    if(t.endsWith('>'))t=t.slice(0,-1);
    return '<'+t+'>';
  }
  if(cls.contains('md-bare-link')){const t=node.textContent.trim();return t;}
  if(cls.contains('emoji-shortcode'))return ':'+(node.dataset.code||'')+':';
  if(cls.contains('md-img')){
    const im=$('img',node);
    const st=im?im.getAttribute('style')||'':'';
    // 尺寸语法生成的图片：未发生 Alt+滚轮缩放时回写原始 Markdown，
    // 保留 ![alt](url =300x200) 而不是退化成 HTML <img>。
    if(node.dataset.mdSize&&!/zoom\s*:/.test(st))return unescapeHtml(node.dataset.md||'');
    // 将缩放/尺寸样式保留为带紧凑 style 属性的 HTML <img>
    if(st.replace(/max-width:\s*100%;?/,'').trim()){
      const compact=st.replace(/:\s+/g,':').replace(/;\s*/g,';').replace(/;$/,';');
      // src 取 data-md 中的原始路径，而非可能已被替换为 blob:/data: 的运行时 img.src
      const src=originalImageSrc(node,im.getAttribute('src')||'');
      return '<img src="'+escapeAttr(src)+'" alt="'+escapeAttr(im.getAttribute('alt')||'')+'" style="'+escapeAttr(compact)+'" />';
    }
    return unescapeHtml(node.dataset.md||'');
  }
  if(cls.contains('code-actions')||cls.contains('table-tools')||cls.contains('math-hint')||cls.contains('col-resizer')||cls.contains('heading-fold')||cls.contains('p1-ui'))return '';
  let out='';
  for(const c of node.childNodes)out+=nodeToMd(c,depth+1);
  return out;
}
export function tableToMd(block){
  const rows=[];const ths=$$('th',block);
  const bodyRows=$$('tbody tr',block);
  // 列数以表头/表体中最大者为准：粘贴进来的畸形表格（表体多列）不再丢数据
  const maxCols=Math.max(ths.length,...bodyRows.map(tr=>$$('td',tr).length),1);
  const aligns=[];for(let i=0;i<maxCols;i++)aligns.push((ths[i]&&ths[i].dataset.align)||'');
  const cellOf=(arr,i)=>arr[i]?cellText(arr[i]):'';
  // 空单元格不补多余空格：'| | 2 |' 而非 '|  | 2 |'，精确往返
  const fmtRow=cells=>'|'+cells.map(c=>c?' '+c+' ':' ').join('|')+'|';
  rows.push(fmtRow(Array.from({length:maxCols},(_,i)=>cellOf(ths,i))));
  // 分隔行：优先使用 dataset.sep 保存的原始分隔行（精确往返，保留用户书写风格）；
  // 但需逐列比对其表达的对齐与当前 DOM dataset.align 一致——用户通过表格工具改过对齐时，
  // 原始 sep 已过期，必须按当前对齐重新生成，否则对齐修改会在序列化时丢失。
  const sepAlign=cell=>{const s=String(cell||'').trim();const l=s.startsWith(':'),r=s.endsWith(':');return l&&r?'center':r?'right':l?'left':'';};
  const sep=block.dataset.sep;
  const sepCells=sep?sep.split('|').filter(x=>x!==''):[];
  let useOrigSep=sepCells.length===maxCols;
  if(useOrigSep){for(let i=0;i<maxCols;i++){if(sepAlign(sepCells[i])!==(aligns[i]||'')){useOrigSep=false;break;}}}
  if(useOrigSep){
    rows.push(sep);
  }else{
    rows.push('|'+aligns.map(a=>a==='center'?':---:':a==='right'?'---:':a==='left'?':---':'---').join('|')+'|');
  }
  bodyRows.forEach(tr=>{
    const tds=$$('td',tr);
    rows.push(fmtRow(Array.from({length:maxCols},(_,i)=>cellOf(tds,i))));
  });
  return rows.join('\n');
}
export function escapeCellSource(s){return String(s).replace(/\n/g,'<br>').replace(/\|/g,'\\|');}
// 单元格源码缓存：大表格（数千单元格）每键重算整表 tableToMd 代价 ~ms 级；
// 与块缓存同源失效（flushBlockMutations 只失效被改动的单元格），tableToMd 只需拼接。
export const _cellMdCache=new WeakMap();
export function cellText(cell){
  flushBlockMutations();
  let v=_cellMdCache.get(cell);
  // 表格单元格的外层空白不影响 Markdown 语义；去掉光标标记与首尾空格，避免切换源码后
  // 首格多出一个空格（| A | -> |  A |）。
  if(v===undefined){v=escapeCellSource(nodeToMd(cell)||'').replace(/[\uE000\uE001]/g,'').replace(/^ +| +$/g,'');_cellMdCache.set(cell,v);}
  return v;
}
// 块级序列化缓存：blockToMd 结果按块元素缓存；editor 上的 MutationObserver 记录任何子树变更，
// serialize()/blockToMd() 入口通过 takeRecords() 同步消费记录并失效受影响的顶层块。
// 这样每次按键的全文序列化只需重算被改动的块 + 一次字符串 join，使"每帧全文快照"的撤销模型代价可控。
export const _blockMdCache=new WeakMap();
export const _blockMutations=new MutationObserver(()=>{});
// 影响序列化结果的 class（列表类型等）；active/cell-active/editing 之类纯视觉 class 的切换不失效缓存
export const _MD_CLASS_RE=/\b(ordered|task|md-block|md-marker|md-hidden|md-pandoc|md-autolink|md-bare-link|md-img|footnote-ref|math-inline|math-block-inline|emoji-shortcode|block-content|li-body|code-actions|table-tools|math-hint|col-resizer)\b/g;
export function mdClassSig(v){const m=String(v||'').match(_MD_CLASS_RE);return m?m.sort().join(' '):'';}
// 失效 node 所有 .md-block 祖先（含嵌套在 callout 内的子块与其顶层块）及所在表格单元格
export function invalidateBlockAncestors(node){
  let el=node&&node.nodeType===3?node.parentElement:node;
  while(el&&el!==editor){
    if(el.classList&&el.classList.contains('md-block'))_blockMdCache.delete(el);
    else if(el.tagName==='TD'||el.tagName==='TH')_cellMdCache.delete(el);
    el=el.parentElement;
  }
}
// 消费 DOM 变更记录并失效对应块缓存；有任何内容变更时同时标记全文序列化缓存过期。返回变更记录数。
export function flushBlockMutations(){
  const recs=_blockMutations.takeRecords();
  let n=0;
  for(const r of recs){
    if(r.type==='attributes'){
      if(r.target===editor)continue;
      if(r.attributeName==='class'&&mdClassSig(r.oldValue)===mdClassSig(r.target.getAttribute('class')))continue;
    }
    n++;
    invalidateBlockAncestors(r.target);
    // 顶层 childList 变更：被移入的节点若是曾脱离 DOM 又复用的块，其缓存可能过期，一并失效
    if(r.type==='childList')for(const a of r.addedNodes){
      if(a.nodeType!==1)continue;
      if(a.classList.contains('md-block'))_blockMdCache.delete(a);
      // 被移入/复用的单元格（整行移动、列插入等）缓存同样可能过期
      if(a.tagName==='TD'||a.tagName==='TH')_cellMdCache.delete(a);
      else if(a.querySelectorAll)for(const c of a.querySelectorAll('td,th'))_cellMdCache.delete(c);
    }
  }
  if(n)State._serDirty=true;
  return n;
}
export function invalidateBlockMd(b){if(b)_blockMdCache.delete(b);}
export function blockToMd(b){
  flushBlockMutations();
  const cached=_blockMdCache.get(b);
  if(cached!==undefined)return cached;
  const md=blockToMdUncached(b);
  _blockMdCache.set(b,md);
  return md;
}
export function blockToMdUncached(b){
  switch(b.dataset.type){
    case 'heading':{
      if(b.dataset.setext==='1'){
        const inner=nodeToMd($('.block-content',b)||b).replace(/\n/g,'');
        return inner+'\n'+(b.dataset.level==='1'?'=':'-').repeat(Math.max(3,inner.length||3));
      }
      return nodeToMd(b);
    }
    case 'html':return b.dataset.raw||'';
    case 'codeblock':{
      const lang=b.dataset.lang||'',code=$('code',b).textContent.replace(/[\uE000\uE001]/g,'');
      if(b.dataset.indented==='1'){
        // 缩进代码块：每个非空行写回 4 空格；空行保持为空。
        return code.split('\n').map(l=>l?'    '+l:'').join('\n');
      }
      const ch=(b.dataset.fence||'```')[0];
      const runs=code.match(new RegExp(ch==='`'?'`+':'~+','g'))||[],len=Math.max(3,...runs.map(x=>x.length+1),(b.dataset.fence||'').length),fence=ch.repeat(len);
      let out=fence+lang+'\n'+code+(code!==''?'\n':'')+fence;
      // 列表/引用容器里的 fenced code 在 DOM 投影为顶层块，但序列化必须恢复缩进/引用前缀。
      const indent=Math.max(0,Number(b.dataset.indent||0)||0);
      if(indent)out=out.split('\n').map(l=>l?' '.repeat(indent)+l:'').join('\n');
      return containerPrefix(b,out);
    }
    case 'frontmatter':return '---\n'+(b.dataset.src||'')+'\n---';
    case 'footnote':{const body=nodeToMd($('.block-content',b)).split('\n');return '[^'+(b.dataset.footnote||'')+']: '+body[0]+(body.length>1?'\n'+body.slice(1).map(x=>'    '+x).join('\n'):'');}
    case 'reference':return b.dataset.raw||b.textContent;
    case 'math':{const t=(b.dataset.tex||'').replace(/[\uE000\uE001]/g,'');const multi=b.dataset.mathMulti==='1'||(b.dataset.mathMulti===undefined&&/\n/.test(t));return multi?'$$\n'+t+'\n$$':'$$'+t+'$$';}
    case 'mermaid':return containerPrefix(b,'```mermaid\n'+(b.dataset.code||'')+'\n```');
    case 'fence':{const lang=b.dataset.lang||'',code=b.dataset.code||'',fence=b.dataset.fence||'```';return containerPrefix(b,fence+lang+'\n'+code+(code!==''?'\n':'')+fence);}
    case 'hr':return b.dataset.src||'---';
    case 'toc':return '[TOC]';
    case 'table':return tableToMd(b);
    case 'html-p':return '<p'+(b.dataset.attrs||'')+'>'+nodeToMd(b)+'</p>';
    case 'callout':{
      const type=b.dataset.callout||'NOTE';
      const title=$('.callout-title',b).textContent;
      // 若标题等于该 callout 类型的默认标题（如 NOTE→备注），说明原始 Markdown 未写标题，
      // 回写时不应输出默认标题，保证 [!NOTE] 无标题形式可精确往返
      const meta=CALLOUT_META[type]||{title:type};
      const titleIsDefault=title===meta.title;
      const body=$('.callout-body',b);
      const kids=$$('.md-block',body);
      const lines=[];
      for(let i=0;i<kids.length;i++){
        const bl=kids[i],empty=isEmptyPara(bl);
        // 纯空正文的锚点段落不输出（否则会多一个 ">" 空行）
        if(empty&&kids.length===1)continue;
        const blank=empty?0:blankOf(bl,i===0?null:kids[i-1]);
        for(let k=0;k<blank;k++)lines.push('');
        if(empty)lines.push(''); // 1 个空段落 = callout 正文内 1 个空行
        else blockToMd(bl).split('\n').forEach(l=>lines.push(l));
      }
      return '> [!'+type+']'+(!titleIsDefault&&title?' '+title:'')+(lines.length?'\n'+lines.map(l=>l?'> '+l:'>').join('\n'):'');
    }
    default:return b.dataset.type==='paragraph'&&b.textContent===''?'':nodeToMd(b);
  }
}
/* 仅 editor 的直接子块（callout-body 等为嵌套，不算顶层） */
export function topBlocks(){return Array.from(editor.children).filter(c=>c.classList&&c.classList.contains('md-block'));}
export function isEmptyPara(b){return !!b&&b.dataset.type==='paragraph'&&blockToMd(b)==='';}
// 相邻顶层块之间的分隔符（标准 Markdown 语义）：
// 列表项-列表项 / 引用行-引用行 → "\n"（紧凑列表 / 同一 blockquote）；
// 以 2+ 空格结尾的段落 → 段落 → "\n"（硬换行续行）；其余 → "\n\n"（一个空行）。
export function blockSeparator(prev,cur){
  const a=prev.dataset.type,b=cur.dataset.type;
  if(a===b&&(a==='list'||a==='quote'))return '\n';
  if(a==='paragraph'&&b==='paragraph'&&/ {2,}$/.test(blockToMd(prev)))return '\n';
  return '\n\n';
}
// 读取块的前置空行数：data-blank 优先；编辑中新产生的块没有记录时按旧 blockSeparator 推导。
// 空段落只作为视觉占位（1 个空段落 = 1 个空行），其 data-blank 恒为 0。
function blankOf(b,prev){
  if(b.dataset.blank!==undefined&&b.dataset.blank!=='')return Math.max(0,Number(b.dataset.blank)||0);
  const compactBlank=getBlockBlank(b);
  if(compactBlank>0)return compactBlank;
  // 空段落是视觉占位，本身永远不代表额外空行；它前面的分隔固定为 1 个空行
  if(isEmptyPara(b))return 0;
  if(!prev||isEmptyPara(prev))return 0;
  return blockSeparator(prev,b)==='\n'?0:1;
}
// 顶层块布局：每块的 canonical 文本与其前置分隔符。
// 首块前的 n 个空行 = n 个换行；其余块 = 行结束换行 + n 个空行（共 n+1 个换行）。
export function topBlockLayout(blocks=topBlocks()){
  const n=blocks.length,out=[];
  for(let i=0;i<n;i++){
    const b=blocks[i],text=blockToMd(b),empty=isEmptyPara(b);
    // 内部空段落本身就是 1 个空行，忽略它身上的 data-blank（那是它被输入成普通块后才启用的前置空行数）
    const blank=(empty&&i<n-1)?0:blankOf(b,i>0?blocks[i-1]:null);
    const sep=i===0?'\n'.repeat(blank):'\n'.repeat(blank+1);
    out.push({block:b,text,sep});
  }
  return out;
}
export function serialize(){
  // 有未消费的 DOM 变更记录 → 缓存一定过期（即便调用方忘了 markDirty）
  if(flushBlockMutations())State._serDirty=true;
  if(!State._serDirty&&State._serCache!=null)return State._serCache;
  const lay=topBlockLayout();let md='';for(const r of lay)md+=r.sep+r.text;
  const refs=State.referenceDefinitions&&State.referenceDefinitions.length?State.referenceDefinitions.join('\n'):'';
  // 引用定义固定在文末：先去掉正文末尾空行，再以恰好 1 个空行分隔，避免每次往返多空行。
  // 正文为空（只有引用定义）时不能补 "\n\n"，否则文首会凭空多出两个空行。
  const body=refs?md.replace(/\n+$/,''):'';
  const out=refs?(body?body+'\n\n'+refs:refs):md;
  State._serCache=out;State._serDirty=false;return out;
}
export function ensureTrailingParagraph(){
  const last=editor.lastElementChild;
  // 文末占位段落显式记录 0，避免被 fallback 当成“普通段落前 1 个空行”
  if(last&&last.dataset.type==='paragraph'&&!nodeToMd(last).trim()&&last.dataset.blank===undefined)last.dataset.blank='0';
  if(!last||['codeblock','math','mermaid','fence','table','hr','toc','callout'].includes(last.dataset.type)||nodeToMd(last).trim()){
    const p=buildTextBlock('');p.dataset.blank='0';editor.appendChild(p);
  }
}

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bindBlockMutations(root=editor){
  _blockMutations.disconnect();
  _blockMutations.observe(root,{childList:true,characterData:true,attributes:true,attributeOldValue:true,subtree:true});
}
export function bootstrap_serialize() {
  bindBlockMutations(editor);
}
