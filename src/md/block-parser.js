/* ============================================================
   Block 解析器：Markdown 源码 -> 语义 AST
   使用 markdown-it 的 CommonMark/GFM 块解析结果，再转成带源行范围的 AST。
   这样 block 层直接获得 CommonMark 的容器栈结果，避免继续维护逐行状态机。
   ============================================================ */
import markdownit from 'markdown-it';
import { node, append } from './ast.js';

const engine=markdownit({html:true,linkify:false,typographer:false,breaks:false,xhtmlOut:false});
const gfmEngine=markdownit({html:true,linkify:false,typographer:false,breaks:false,xhtmlOut:false});

const CONTAINER_OPEN={
  blockquote_open:'blockquote',
  bullet_list_open:'list',
  ordered_list_open:'list',
  list_item_open:'item',
  paragraph_open:'paragraph',
  heading_open:'heading',
  table_open:'table',
  thead_open:'thead',
  tbody_open:'tbody',
  tr_open:'row',
  th_open:'cell',
  td_open:'cell'
};
const CONTAINER_CLOSE={
  blockquote_close:'blockquote',
  bullet_list_close:'list',
  ordered_list_close:'list',
  list_item_close:'item',
  paragraph_close:'paragraph',
  heading_close:'heading',
  table_close:'table',
  thead_close:'thead',
  tbody_close:'tbody',
  tr_close:'row',
  th_close:'cell',
  td_close:'cell'
};

function lineRange(tok){
  const m=tok.map;
  return m?{startLine:m[0]+1,endLine:Math.max(m[0]+1,m[1])}:{startLine:0,endLine:0};
}
function countBlank(lines,from,to){
  let n=0;
  for(let i=from;i<to;i++)if((lines[i]||'').trim()==='')n++;
  return n;
}
function attr(tok,name){
  if(!tok.attrs)return '';
  for(const [k,v] of tok.attrs)if(k===name)return v||'';
  return '';
}

/**
 * 解析 Markdown 为 Block AST。
 * @param {string} source
 * @param {{frontmatter?:boolean, extensions?:boolean}} opts
 */
export function parseBlocks(source,opts={}){
  source=String(source==null?'':source).replace(/\r\n?/g,'\n');
  const lines=source.split('\n');
  let doc=node('document',{children:[],source,startLine:1,endLine:Math.max(1,lines.length),raw:source});
  let lastLeafEnd=0; // 0-based exclusive，用于计算 blankBefore
  let pendingFrontmatter=null;
  let parseSource=source;

  // frontmatter 先识别成独立节点；避免把 `---\n\nTitle\n\n---` 误吞成 frontmatter。
  if(opts.frontmatter!==false&&lines.length&&/^---\s*$/.test(lines[0])){
    let end=-1;
    for(let j=1;j<Math.min(lines.length,80);j++){
      if(/^(---|\.\.\.)\s*$/.test(lines[j])){end=j;break;}
    }
    const body=end>0?lines.slice(1,end):[];
    // 只有内容像 YAML（至少一个 key:）才认作 frontmatter；否则按普通 Markdown 处理。
    if(end>0&&body.some(l=>/^[A-Za-z_][\w.-]*\s*:/.test(l))){
      pendingFrontmatter=node('frontmatter',{
        startLine:1,endLine:end+1,raw:lines.slice(0,end+1).join('\n'),
        literal:body.join('\n'),blankBefore:0
      });
      lastLeafEnd=end+1;
      // 用等量空行替换 frontmatter，保证后续 token 的行号与原始 source 一致，
      // 同时避免 markdown-it 把 frontmatter 内容重新解析成主题分隔线/标题。
      parseSource=lines.map((l,idx)=>idx<=end?'':l).join('\n');
    }
  }

  const env={};
  const tokens=engine.parse(parseSource,env);
  const stack=[doc];
  doc.references=env.references||{};
  doc.referenceDefinitions=env.references?Object.keys(env.references):[];

  function appendLeaf(n){
    const parent=stack[stack.length-1];
    const {startLine,endLine}=lineRangeForNode(n);
    /* c8 ignore next */
    if(!n.startLine){n.startLine=startLine;n.endLine=endLine;}
    if(n.startLine)n.raw=lines.slice(n.startLine-1,n.endLine).join('\n');
    n.blankBefore=countBlank(lines,lastLeafEnd,n.startLine-1);
    lastLeafEnd=Math.max(lastLeafEnd,n.endLine);
    append(parent,n);
    return n;
  }
  function finalizeLeaf(n){
    if(!n.startLine&&n.children.length){n.startLine=n.children[0].startLine;n.endLine=n.children[n.children.length-1].endLine;}
    if(n.startLine)n.raw=lines.slice(n.startLine-1,n.endLine).join('\n');
    if(n.type==='paragraph'||n.type==='heading'){
      n.blankBefore=countBlank(lines,lastLeafEnd,n.startLine-1);
      lastLeafEnd=Math.max(lastLeafEnd,n.endLine);
    }
    return n;
  }
  function lineRangeForNode(n){
    if(n.startLine)return {startLine:n.startLine,endLine:n.endLine};
    return {startLine:0,endLine:0};
  }

  // frontmatter 节点在真实文档首个块前入树；后续真实块的行号仍按原 source 计算。
  if(pendingFrontmatter)append(doc,pendingFrontmatter);

  for(const tok of tokens){
    const openType=CONTAINER_OPEN[tok.type];
    if(openType){
      const n=node(openType,{
        markup:tok.markup||'',
        info:tok.info||'',
        hidden:!!tok.hidden,
        ...lineRange(tok)
      });
      if(openType==='list'){
        n.ordered=tok.type==='ordered_list_open';
        n.start=Number(tok.info)||1;
        n.tight=true;
      }
      if(openType==='item'){
        n.marker=tok.markup||'';
        n.start=Number(tok.info)||0;
        n.task=false;
        n.checked=false;
      }
      if(openType==='heading'){
        n.level=Number((tok.tag||'h1').slice(1))||1;
      }
      if(openType==='cell'){
        n.header=tok.type==='th_open';
        n.align=attr(tok,'style')||'';
      }
      stack.push(n);
      continue;
    }
    if(tok.type==='inline'){
      const parent=stack[stack.length-1];
      parent.inlineRaw=tok.content||'';
      parent.inlineTokens=tok.children||[];
      // 任务列表只在 list item 的第一个段落上识别；后续 Phase 5 会剥离标记。
      if(parent.type==='paragraph'){
        const task=parent.inlineRaw.match(/^\[([ xX])\]\s+(.*)$/s);
        const item=stack.slice().reverse().find(x=>x.type==='item');
        if(task&&item){
          item.task=true;item.checked=/[xX]/.test(task[1]);
          parent.taskMarker=task[1];
          parent.inlineRaw=task[2];
        }
      }
      continue;
    }
    if(tok.type==='fence'||tok.type==='code_block'){
      const n=node('code',{
        fenced:tok.type==='fence',
        info:tok.info||'',
        markup:tok.markup||(tok.type==='code_block'?'    ':'```'),
        literal:tok.content||'',
        ...lineRange(tok)
      });
      appendLeaf(n);
      continue;
    }
    if(tok.type==='html_block'){
      appendLeaf(node('html',{literal:tok.content||'',...lineRange(tok)}));
      continue;
    }
    if(tok.type==='hr'){
      appendLeaf(node('thematic_break',{literal:tok.markup||'',...lineRange(tok)}));
      continue;
    }
    if(tok.type==='math_block'){
      appendLeaf(node('math',{literal:tok.content||'',...lineRange(tok)}));
      continue;
    }
    if(CONTAINER_CLOSE[tok.type]){
      /* c8 ignore next */
      if(stack.length<=1)continue;
      const n=stack.pop();
      finalizeLeaf(n);
      // 列表紧凑/松散：markdown-it 对 tight list 的 paragraph_open 会置 hidden=true。
      if(n.type==='list'){
        n.tight=!n.children.some(it=>it.type==='item'&&it.children.some(p=>p.type==='paragraph'&&!p.hidden));
      }
      if(n.type==='item'){
        // 空列表项也保留；没有子块时补一个空段落锚点。
        if(!n.children.length)append(n,node('paragraph',{inlineRaw:'',raw:'',startLine:n.startLine,endLine:n.startLine}));
        if(!n.blankBefore)n.blankBefore=n.children[0].blankBefore;
      }
      if(n.type==='blockquote'&&n.children.length){
        n.blankBefore=n.children[0].blankBefore;
      }
      append(stack[stack.length-1],n);
      continue;
    }
    // 嵌套表格单元格里的 inline 已经由 inline token 处理；其余未识别 token 忽略。
  }

  // 关闭剩余容器（正常不会发生，但保证 AST 完整）
  /* c8 ignore next */
  while(stack.length>1)append(stack[stack.length-2],stack.pop());
  doc.children.forEach(function fix(n){
    if(!n.startLine&&n.children.length){n.startLine=n.children[0].startLine;n.endLine=n.children[n.children.length-1].endLine;}
    n.children.forEach(fix);
  });
  // 文档尾部空行数：最后叶子之后的全空行。源码末尾那个换行只是行结束符，不算额外空行。
  let trailing=countBlank(lines,lastLeafEnd,lines.length);
  if(lines.length&&lines[lines.length-1]===''&&trailing>0)trailing--;
  doc.trailingBlank=trailing;
  return doc;
}

export {engine as markdownItEngine, gfmEngine as markdownItGfmEngine};
