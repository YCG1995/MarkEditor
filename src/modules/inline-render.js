import { escapeHtml, escapeAttr, imagePreviewSrc, safeHref, State } from './core.js';
import { safeColor, filterStyle } from './line-type.js';
import { renderMath } from './tex.js';
import { parseInline } from '../md/inline-parser.js';
import { parseImageSizeToken, imageSizeStyle } from './image-size.js';

/* ============================================================
   行内渲染器 v2 — markdown-it CommonMark/GFM 语义 + 隐藏 marker 回写
   标准语法（强调/链接/图片/代码/实体/引用链接）交给 markdown-it；
   Typora 扩展（公式、脚注、emoji、==、pandoc 上下标、raw font/span/img）
   在行内解析前替换为占位符，渲染后还原。
   ============================================================ */
export let CurrentParseContext={references:{}};
export function setCurrentParseContext(v){ CurrentParseContext=v; }

export const EMOJI_SHORTCODES={smile:'😄',joy:'😂',laughing:'😆',wink:'😉',heart:'❤️',broken_heart:'💔',thumbsup:'👍',thumbsdown:'👎',clap:'👏',pray:'🙏',ok_hand:'👌',fire:'🔥',rocket:'🚀',tada:'🎉',warning:'⚠️',white_check_mark:'✅',x:'❌',question:'❓',bulb:'💡',star:'⭐',sparkles:'✨',eyes:'👀',thinking:'🤔',cry:'😢',sob:'😭',angry:'😠',sunglasses:'😎',poop:'💩',100:'💯',memo:'📝',bug:'🐛',gear:'⚙️',link:'🔗',lock:'🔒',unlock:'🔓',computer:'💻',phone:'📱',email:'✉️',calendar:'📅',clock:'🕒',zap:'⚡',boom:'💥',wave:'👋',point_right:'👉',point_left:'👈',arrow_up:'⬆️',arrow_down:'⬇️',arrow_left:'⬅️',arrow_right:'➡️'};

const MASK_OPEN='\u0001',MASK_CLOSE='\u0002';
function unescapeMd(s){
  return String(s||'').replace(/\\([\\`*_{}\[\]()#+\-.!~^=|><])/g,'$1')
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
}
function findClosingBracket(s,start){
  let depth=0;
  for(let i=start;i<s.length;i++){
    const ch=s[i];
    if(ch==='\\'){i++;continue;}
    if(ch==='['){depth++;continue;}
    if(ch===']'){
      if(depth===0)return i;
      depth--;
    }
  }
  return -1;
}
function parseInlineTarget(s,start){
  let i=start;
  while(i<s.length&&/[ \t]/.test(s[i]))i++;
  let destRaw='',url='',j=i;
  if(s[j]==='<'){
    const end=s.indexOf('>',j+1);
    if(end<0)return null;
    destRaw=s.slice(j,end+1);
    url=unescapeMd(s.slice(j+1,end));
    j=end+1;
  }else{
    let depth=0;
    while(j<s.length){
      const ch=s[j];
      if(ch==='\\'&&j+1<s.length){destRaw+=ch+s[j+1];j+=2;continue;}
      if(ch===' '||ch==='\t'||ch==='\n')break;
      if(ch==='('){depth++;destRaw+=ch;j++;continue;}
      if(ch===')'){
        if(depth===0)break;
        depth--;destRaw+=ch;j++;continue;
      }
      destRaw+=ch;j++;
    }
    url=unescapeMd(destRaw);
  }
  let k=j,title='',titleOpen='',titleClose='',size=null;
  const skipSpace=()=>{while(k<s.length&&/[ \t]/.test(s[k]))k++;};
  const readSize=()=>{
    skipSpace();
    if(s[k]!=='=')return;
    let end=k+1;
    while(end<s.length&&!/[ \t\n)]/.test(s[end]))end++;
    const parsed=parseImageSizeToken(s.slice(k,end));
    if(!parsed)return;
    size=parsed;k=end;
  };
  const readTitle=()=>{
    skipSpace();
    if(s[k]==='"'){
      const end=s.indexOf('"',k+1);if(end<0)return false;
      title=unescapeMd(s.slice(k+1,end));titleOpen=titleClose='"';k=end+1;
    }else if(s[k]==="'"){
      const end=s.indexOf("'",k+1);if(end<0)return false;
      title=unescapeMd(s.slice(k+1,end));titleOpen=titleClose="'";k=end+1;
    }else if(s[k]==='('){
      const end=s.indexOf(')',k+1);if(end<0)return false;
      title=unescapeMd(s.slice(k+1,end));titleOpen='(';titleClose=')';k=end+1;
    }
    return true;
  };
  // Typora 常见写法是 url 后直接跟 =300x200；也兼容 title 前后出现尺寸标记。
  readSize();
  if(!readTitle())return null;
  readSize();
  skipSpace();
  if(s[k]!==')')return null;
  return {destRaw,url,title,titleOpen,titleClose,size,sizeRaw:size?size.raw:'',end:k+1};
}

function replaceReferenceLinks(src,hold,render,refs){
  const keyOf=(a,b)=>{const k=String(b||a||'').trim().toLowerCase();return refs[k]?{k,v:refs[k]}:null;};
  // full / collapsed：![alt][id] / [text][id]
  src=src.replace(/!\[([^\]]*)\]\[([^\]]*)\]/g,(m,alt,id)=>{
    const hit=keyOf(alt,id);if(!hit)return m;
    const md=m;
    return hold('<span class="md-img" data-md="'+escapeAttr(md)+'"><span class="md-src md-hidden">'+escapeHtml(md)+'</span><img src="'+escapeAttr(imagePreviewSrc(hit.v.href))+'" alt="'+escapeAttr(unescapeMd(alt))+'" loading="lazy"></span>');
  });
  src=src.replace(/\[([^\]]+)\]\[([^\]]*)\]/g,(m,text,id)=>{
    const hit=keyOf(text,id);if(!hit)return m;
    return hold('<a href="'+escapeAttr(safeHref(hit.v.href))+'"'+(hit.v.title?' title="'+escapeAttr(hit.v.title)+'"':'')+'><span class="md-marker md-hidden">[</span>'+render(unescapeMd(text))+'<span class="md-marker md-hidden">]['+escapeHtml(id)+']</span></a>');
  });
  // shortcut：![alt] / [text]，只有定义存在时才转
  src=src.replace(/!\[([^\]]+)\]/g,(m,alt)=>{
    const hit=keyOf(alt,'');if(!hit)return m;
    return hold('<span class="md-img" data-md="'+escapeAttr(m)+'"><span class="md-src md-hidden">'+escapeHtml(m)+'</span><img src="'+escapeAttr(imagePreviewSrc(hit.v.href))+'" alt="'+escapeAttr(unescapeMd(alt))+'" loading="lazy"></span>');
  });
  src=src.replace(/\[([^\]]+)\]/g,(m,text)=>{
    const hit=keyOf(text,'');if(!hit)return m;
    return hold('<a href="'+escapeAttr(safeHref(hit.v.href))+'"'+(hit.v.title?' title="'+escapeAttr(hit.v.title)+'"':'')+'><span class="md-marker md-hidden">[</span>'+render(unescapeMd(text))+'<span class="md-marker md-hidden">]</span></a>');
  });
  return src;
}
function replaceInlineLinks(src,hold,render){
  let out='',i=0;
  while(i<src.length){
    if(src[i]==='\\'){out+=src[i]+(src[i+1]||'');i+=2;continue;}
    const image=src[i]==='!'&&src[i+1]==='[';
    const link=!image&&src[i]==='[';
    if(image||link){
      const textStart=i+(image?2:1);
      const close=findClosingBracket(src,textStart);
      if(close>=0&&src[close+1]==='('){
        const t=parseInlineTarget(src,close+2);
        if(t){
          const textRaw=src.slice(textStart,close);
          const titleAttr=t.title?' title="'+escapeAttr(t.title)+'"':'';
          const tail=']('+t.destRaw+(t.title?(' '+t.titleOpen+t.title+t.titleClose):'')+')';
          if(image){
            const sizePart=t.sizeRaw?(' '+t.sizeRaw):'';
            const style=imageSizeStyle(t.size);
            const styleAttr=style?' style="'+escapeAttr(style)+'"':'';
            const sizeAttr=t.sizeRaw?' data-md-size="'+escapeAttr(t.sizeRaw)+'"':'';
            const md='!['+textRaw+']('+t.destRaw+sizePart+(t.title?(' '+t.titleOpen+t.title+t.titleClose):'')+')';
            out+=hold('<span class="md-img" data-md="'+escapeAttr(md)+'"'+sizeAttr+'><span class="md-src md-hidden">'+escapeHtml(md)+'</span><img src="'+escapeAttr(imagePreviewSrc(t.url))+'" alt="'+escapeAttr(unescapeMd(textRaw))+'"'+titleAttr+styleAttr+' loading="lazy"></span>');
          }else{
            const inner=render(unescapeMd(textRaw));
            out+=hold('<a href="'+escapeAttr(safeHref(t.url))+'"'+titleAttr+'><span class="md-marker md-hidden">[</span>'+inner+'<span class="md-marker md-hidden">'+escapeHtml(tail)+'</span></a>');
          }
          i=t.end;continue;
        }
      }
    }
    out+=src[i];i++;
  }
  return out;
}
const REF_KEYS=refs=>{
  const out={};
  for(const k of Object.keys(refs||{})){
    const v=refs[k]||{};
    out[String(k).trim().toLowerCase()]={href:v.href||v.url||'',title:v.title||''};
  }
  return out;
};
const MARKER=html=>'<span class="md-marker md-hidden">'+escapeHtml(html)+'</span>';

function normalizeCode(inner){
  let s=String(inner).replace(/\n/g,' ');
  if(/^ .* $/.test(s)&&!/^ +$/.test(s))s=s.slice(1,-1);
  return s;
}
function renderCode(fence,inner){
  const body=normalizeCode(inner);
  return '<code>'+MARKER(fence)+escapeHtml(body)+MARKER(fence)+'</code>';
}

function safeHtmlTag(literal){
  const m=/^<\s*(\/?)\s*([a-z][a-z0-9-]*)\b[^>]*>/i.exec(literal);
  if(!m)return null;
  const closing=!!m[1],tag=m[2].toLowerCase();
  if(!/^(br|kbd|sub|sup|small|abbr|mark|u)$/.test(tag))return null;
  if(tag==='br')return {closing:false,tag:'br',html:'<br data-md-html="1">'};
  const escaped=escapeHtml(literal);
  if(closing)return {closing:true,tag,html:'</'+tag+'>'+MARKER(literal)};
  // 原始行内 HTML 生成的元素带内部标记，序列化时只回写它的 child（开闭标签由两侧 marker 负责），
  // 否则 nodeToMd 会把标签本身和 marker 各写一次，切换源码后每轮叠加一层 <kbd>。
  return {closing:false,tag,html:MARKER(literal)+'<'+tag+' data-md-html="1">'};
}

function renderLink(n,ctx){
  const href=safeHref(n.href||'');
  const title=n.title?' title="'+escapeAttr(n.title)+'"':'';
  const children=renderChildren(n.children,ctx);
  if(n.autolink){
    return '<a class="md-autolink" href="'+escapeAttr(href)+'"'+title+'>'+MARKER('<')+children+MARKER('>')+'</a>';
  }
  if(n.linkify){
    return '<a class="md-bare-link" href="'+escapeAttr(href)+'"'+title+'>'+children+'</a>';
  }
  const tail=']('+(n.href||'')+(n.title?' "'+n.title+'"':'')+')';
  return '<a href="'+escapeAttr(href)+'"'+title+'>'+MARKER('[')+children+MARKER(tail)+'</a>';
}

function renderNode(n,ctx){
  switch(n.type){
    case 'text': return escapeHtml(n.literal||'');
    case 'softbreak': return '<br class="md-softbreak" data-soft="1">';
    case 'hardbreak': return '<br class="md-hardbreak" data-hard="1">';
    case 'code': return renderCode(n.markup||'`',n.literal||'');
    case 'em': return '<em>'+MARKER(n.markup||'*')+renderChildren(n.children,ctx)+MARKER(n.markup||'*')+'</em>';
    case 'strong': return '<strong>'+MARKER(n.markup||'**')+renderChildren(n.children,ctx)+MARKER(n.markup||'**')+'</strong>';
    case 'del': return '<del>'+MARKER(n.markup||'~~')+renderChildren(n.children,ctx)+MARKER(n.markup||'~~')+'</del>';
    case 'link': return renderLink(n,ctx);
    case 'image': {
      const md='!['+(n.altRaw||'')+']('+(n.src||'')+(n.title?' "'+n.title+'"':'')+')';
      return '<span class="md-img" data-md="'+escapeAttr(md)+'"><span class="md-src md-hidden">'+escapeHtml(md)+'</span><img src="'+escapeAttr(imagePreviewSrc(n.src||''))+'" alt="'+escapeAttr(n.altRaw||'')+'"'+(n.title?' title="'+escapeAttr(n.title)+'"':'')+' loading="lazy"></span>';
    }
    case 'html': {
      const h=safeHtmlTag(n.literal||'');
      return h?h.html:escapeHtml(n.literal||'');
    }
    default: return escapeHtml(n.literal||'');
  }
}
function renderChildren(children,ctx){return (children||[]).map(n=>renderNode(n,ctx)).join('');}

export function inlineRender(src,depth=0,opts={}){
  if(!src)return '<br>';
  if(depth>20)return escapeHtml(String(src));
  const stash=[];
  const hold=html=>{stash.push(html);return MASK_OPEN+(stash.length-1)+MASK_CLOSE;};
  let s=String(src);
  const refsLower=REF_KEYS(opts.references||CurrentParseContext.references||{});

  // 1) 先保护代码跨度：代码里的 $ / :emoji: / == / ^ 不参与扩展语法。
  s=s.replace(/(`+)([\s\S]*?)\1/g,(m,f,inner)=>hold(renderCode(f,inner)));

  // 2) 行内链接/图片与引用式链接先按原始源码扫描，保留 title 引号、尖括号目标等原始写法。
  s=replaceInlineLinks(s,hold,t=>inlineRender(t,depth+1));
  s=replaceReferenceLinks(s,hold,t=>inlineRender(t,depth+1),refsLower);

  // 2) 原始 HTML 样式标签（markdown-it 会把它们拆成 html_inline，这里先整体收纳）
  s=s.replace(/<font\s+color=['"]?([^'">\s]+)['"]?\s*>([\s\S]*?)<\/font>/gi,(_,c,t)=>{
    const col=safeColor(c);
    return col?hold('<span style="color:'+col+'">'+inlineRender(t,depth+1)+'</span>'):inlineRender(t,depth+1);
  });
  s=s.replace(/<span\s+style=['"]([^'"]+)['"]\s*>([\s\S]*?)<\/span>/gi,(_,st,t)=>hold('<span style="'+filterStyle(st)+'">'+inlineRender(t,depth+1)+'</span>'));
  s=s.replace(/<img\b([^>]*)\/?>/gi,(_,attrs)=>{
    const sm=attrs.match(/src=['"]?([^'"\s>]+)['"]?/i);
    if(!sm)return _;
    const am=attrs.match(/alt=['"]?([^'"]*)['"]?/i);
    const stm=attrs.match(/style=['"]([^'"]*)['"]/i);
    const url=sm[1],alt=am?am[1]:'';
    const md='!['+alt+']('+url+')';
    const st=stm?filterStyle(stm[1]):'';
    return hold('<span class="md-img" data-md="'+escapeAttr(md)+'"><span class="md-src md-hidden">'+escapeHtml(md)+'</span><img src="'+escapeAttr(imagePreviewSrc(url))+'" alt="'+escapeAttr(alt)+'" style="'+escapeAttr(st)+'" loading="lazy"></span>');
  });

  // 3) 反斜杠转义：保留反斜杠 marker，避免 markdown-it 把转义字符当成语法。
  s=s.replace(/\\([\\`*_{}\[\]()#+\-.!~^=|><])/g,(_,c)=>hold('<span class="md-esc"><span class="md-back">\\</span>'+escapeHtml(c)+'</span>'));

  // 4) 公式：$$...$$ 先于 $...$
  s=s.replace(/(^|[^\\$])\$\$([\s\S]*?)\$\$/g,(_,pre,tex)=>{
    const raw=String(tex).trim();
    return pre+hold('<span class="math-inline math-block-inline" data-tex="'+escapeAttr(raw)+'"><span class="math-src md-hidden">$$'+escapeHtml(raw)+'$$</span><span class="math-out" contenteditable="false">'+renderMath(raw,true)+'</span><textarea class="math-src-edit" hidden rows="1"></textarea></span>');
  });
  s=s.replace(/(^|[^\\$])\$([^$\n]+?)\$/g,(_,pre,tex)=>pre+hold('<span class="math-inline" data-tex="'+escapeAttr(tex)+'" contenteditable="false"><span class="md-marker md-hidden math-delim" contenteditable="false">$</span><span class="math-src md-hidden" contenteditable="false">'+escapeHtml(tex)+'</span><span class="md-marker md-hidden math-delim" contenteditable="false">$</span><span class="math-out" contenteditable="false">'+renderMath(tex,false)+'</span></span>'));

  // 5) 脚注引用
  s=s.replace(/\[\^([^\]\s]+)\]/g,(_,id)=>hold('<sup class="footnote-ref"><a href="#fn-'+escapeAttr(id)+'" data-footnote="'+escapeAttr(id)+'">['+escapeHtml(id)+']</a></sup>'));

  // 6) emoji 短代码
  if(State&&State.settings&&State.settings.markdown&&State.settings.markdown.emoji){
    s=s.replace(/(^|[^\w]):([a-z0-9_+-]+):(?=$|[^\w])/gi,(m,pre,name)=>{const emoji=EMOJI_SHORTCODES[name.toLowerCase()];return emoji?pre+hold('<span class="emoji-shortcode" data-code="'+escapeAttr(name)+'">'+emoji+'</span>'):m;});
  }

  // 7) Typora 高亮 ==text==
  s=s.replace(/==([^=\n]+?)==/g,(m,inner)=>hold('<mark>'+MARKER('==')+inlineRender(inner,depth+1)+MARKER('==')+'</mark>'));

  // 8) pandoc 上标/下标（x^2^、H~2~O）；避开 ~~ 删除线
  s=s.replace(/(^|[^~])\^([^\s^>][^\n^><]*?)\^/g,(m,pre,inner)=>pre+hold('<sup class="md-pandoc">'+MARKER('^')+inlineRender(inner,depth+1)+MARKER('^')+'</sup>'));
  s=s.replace(/(^|[^~])~([^\s~>][^\n~><]*?)~/g,(m,pre,inner)=>pre+hold('<sub class="md-pandoc">'+MARKER('~')+inlineRender(inner,depth+1)+MARKER('~')+'</sub>'));

  // 9) 标准 Markdown 行内语义交给 markdown-it；引用定义使用当前解析上下文。
  const ast=parseInline(s,{references:refsLower});
  let html=renderChildren(ast.children,{});
  html=html.replace(/\u0001(\d+)\u0002/g,(_,i)=>stash[+i]||'');
  return html;
}
