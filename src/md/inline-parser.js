/* ============================================================
   Inline 解析器：Markdown 行内源码 -> 语义 AST
   使用 markdown-it 的 CommonMark/GFM 行内解析（delimiter/bracket 规则由它实现），
   这里只把 token 流转换为可渲染的树，并保留 token.markup 供隐藏 marker 回写。
   ============================================================ */
import markdownit from 'markdown-it';
import { node, append } from './ast.js';

const engine=markdownit({html:true,linkify:true,typographer:false,breaks:false,xhtmlOut:false});

const OPENERS={
  em_open:{type:'em',tag:'em'},
  strong_open:{type:'strong',tag:'strong'},
  s_open:{type:'del',tag:'del'},
  link_open:{type:'link',tag:'a'}
};

function attr(tok,name){
  if(!tok.attrs)return '';
  for(const [k,v] of tok.attrs)if(k===name)return v||'';
  return '';
}

/* 中文排版兼容：**标签：**正文
   CommonMark 要求闭合 ** 右侧为空白或标点；中文笔记常把全角冒号放进粗体、
   正文紧跟其后（如 **主题：**VSWe），此时 markdown-it 会原样保留。
   仅在“粗体内容以中文标点结尾、闭合 ** 后紧跟字母/数字”时放宽，避免改变
   标准 CommonMark 用例；转换后由 strong 节点保留 ** marker，源码可原样往返。 */
const CJK_LABEL_STRONG_RE=/\*\*([^*\n]*?[：，。；！？、])\*\*(?=[\p{L}\p{N}])/gu;

/* 粗体标记内侧空格容错：** Ctrl+K** / **Ctrl+K ** / ** Ctrl+K **
   CommonMark 要求 ** 后不能直接跟空白，但用户从表格、聊天或快捷键说明里复制时
   常带一个空格。这里只处理“单个粗体片段”，不碰 ***nested***、转义星号和代码。 */
const LOOSE_STRONG_RE=/(^|[^\\*])(\*\*)([ \t]*)([^*\n]+?)([ \t]*)\2/g;

function normalizeLooseStrong(src){
  return String(src==null?'':src).replace(LOOSE_STRONG_RE,(m,pre,marker,lead,body,tail)=>{
    const text=body.trim();
    if(!text)return m;
    if(body===text&&!lead&&!tail)return m;
    return pre+marker+text+marker;
  });
}

function splitCjkLabelStrong(text){
  const parts=[];
  let last=0,m;
  CJK_LABEL_STRONG_RE.lastIndex=0;
  while((m=CJK_LABEL_STRONG_RE.exec(text))){
    const start=m.index;
    // 避开 ***three*** 的第三个星号，以及跨占位符（链接/代码等）的误匹配。
    if((start>0&&text[start-1]==='*')||/[\u0001\u0002]/.test(m[1])){
      CJK_LABEL_STRONG_RE.lastIndex=start+1;
      continue;
    }
    if(start>last)parts.push(node('text',{literal:text.slice(last,start)}));
    const strong=node('strong',{markup:'**',raw:'',children:[]});
    append(strong,node('text',{literal:m[1]}));
    parts.push(strong);
    last=start+m[0].length;
  }
  if(!parts.length)return null;
  if(last<text.length)parts.push(node('text',{literal:text.slice(last)}));
  return parts;
}

function applyCjkLabelStrong(root,src){
  // 有转义星号或星号实体时保持保守：它们都是字面量，不能当粗体标记。
  if(/\\\*/.test(src)||/(?:&#0*42;|&#x0*2a;|&(?:ast|midast);)/i.test(src))return;
  const children=[];
  for(const child of root.children){
    if(child.type!=='text'){children.push(child);continue;}
    const split=splitCjkLabelStrong(child.literal||'');
    if(split)children.push(...split);else children.push(child);
  }
  root.children=children;
}

/**
 * @param {string} src 行内源码（可含 \n）
 * @param {{references?:object}} opts
 */
export function parseInline(src,opts={}){
  const original=String(src==null?'':src);
  src=normalizeLooseStrong(original);
  const rawRefs=opts.references||{};
  const refs={};
  for(const k of Object.keys(rawRefs))refs[String(k).trim().toUpperCase()]=rawRefs[k];
  const env={references:refs};
  const tokens=engine.parseInline(src,env);
  // markdown-it 的 parseInline 返回一个 inline 容器 token，真正的行内 token 在 children 里。
  /* c8 ignore next */
  const inlineTokens=(tokens.length===1&&tokens[0].type==='inline'&&tokens[0].children)?tokens[0].children:tokens;
  const root=node('inline',{inlineRaw:original,children:[],references:env.references||{}});
  const stack=[root];
  for(const tok of inlineTokens){
    const opener=OPENERS[tok.type];
    if(opener){
      const n=node(opener.type,{
        markup:tok.markup||'',
        href:opener.type==='link'?attr(tok,'href'):'',
        title:opener.type==='link'?attr(tok,'title'):'',
        autolink:opener.type==='link'&&tok.markup==='autolink',
        linkify:opener.type==='link'&&tok.markup==='linkify',
        raw:''
      });
      stack.push(n);
      continue;
    }
    if(tok.type==='link_close'||tok.type==='em_close'||tok.type==='strong_close'||tok.type==='s_close'){
      if(stack.length>1)append(stack[stack.length-2],stack.pop());
      continue;
    }
    if(tok.type==='text'){
      append(stack[stack.length-1],node('text',{literal:tok.content||''}));
      continue;
    }
    if(tok.type==='softbreak'){
      append(stack[stack.length-1],node('softbreak',{literal:'\n'}));
      continue;
    }
    if(tok.type==='hardbreak'){
      append(stack[stack.length-1],node('hardbreak',{literal:'\n'}));
      continue;
    }
    if(tok.type==='code_inline'){
      append(stack[stack.length-1],node('code',{literal:tok.content||'',markup:tok.markup||'`'}));
      continue;
    }
    if(tok.type==='html_inline'){
      append(stack[stack.length-1],node('html',{literal:tok.content||''}));
      continue;
    }
    if(tok.type==='image'){
      const n=node('image',{
        src:attr(tok,'src'),
        title:attr(tok,'title'),
        altRaw:tok.content||'',
        altInline:parseInline(tok.content||'',{references:env.references||{}}),
        markup:'!'
      });
      append(stack[stack.length-1],n);
      continue;
    }
    // 未识别的行内 token 保底成文本，避免丢内容。
    /* c8 ignore next */
    if(tok.content){
      append(stack[stack.length-1],node('text',{literal:tok.content}));
    }
  }
  /* c8 ignore next */
  while(stack.length>1)append(stack[stack.length-2],stack.pop());
  applyCjkLabelStrong(root,src);
  return root;
}

export {engine as markdownItInlineEngine};
