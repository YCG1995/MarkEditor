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

/**
 * @param {string} src 行内源码（可含 \n）
 * @param {{references?:object}} opts
 */
export function parseInline(src,opts={}){
  src=String(src==null?'':src);
  const rawRefs=opts.references||{};
  const refs={};
  for(const k of Object.keys(rawRefs))refs[String(k).trim().toUpperCase()]=rawRefs[k];
  const env={references:refs};
  const tokens=engine.parseInline(src,env);
  // markdown-it 的 parseInline 返回一个 inline 容器 token，真正的行内 token 在 children 里。
  const inlineTokens=(tokens.length===1&&tokens[0].type==='inline'&&tokens[0].children)?tokens[0].children:tokens;
  const root=node('inline',{inlineRaw:src,children:[],references:env.references||{}});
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
    if(tok.content){
      append(stack[stack.length-1],node('text',{literal:tok.content}));
    }
  }
  while(stack.length>1)append(stack[stack.length-2],stack.pop());
  return root;
}

export {engine as markdownItInlineEngine};
