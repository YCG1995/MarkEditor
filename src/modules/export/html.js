/* HTML 导出：从编辑器 DOM 投影出干净的静态 HTML。
   只依赖 core / serialize / 行类型 / block parser，不依赖 io.js。 */
import { $, $$, State, escapeHtml, escapeAttr } from '../core.js';
import { blockSource } from '../caret.js';
import { detectLine } from '../line-type.js';
import { serialize, topBlocks } from '../serialize.js';
import { markdownItEngine, markdownItGfmEngine } from '../../md/block-parser.js';
import { CALLOUT_COLORS, cleanInlineHtml } from './shared.js';

export { cleanInlineHtml } from './shared.js';
export function emitBlock(b,stack){
  const t=b.dataset.type;
  if(t==='list'){
    let html='';
    const info=detectLine(blockSource(b));const tag=info.ordered?'ol':'ul';
    while(stack.length&&stack[stack.length-1].indent>info.indent){const z=stack.pop();html+=`</${z.tag}>`;}
    const top=stack[stack.length-1];
    if(!top||top.indent<info.indent){html+=`<${tag}>`;stack.push({indent:info.indent,tag});}
    else if(top.tag!==tag){stack.pop();html+=`</${top.tag}><${tag}>`;stack.push({indent:info.indent,tag});}
    const body=$('.li-body',b);
    const inner=cleanInlineHtml(body||b);
    html+='<li>'+(info.task?`<input type="checkbox" disabled ${info.checked?'checked':''}>`:'')+inner+'</li>';
    return html;
  }
  if(t==='heading')return `<h${b.dataset.level}>${cleanInlineHtml(b)}</h${b.dataset.level}>`;
  if(t==='frontmatter')return State.settings.export.frontMatter?'<pre style="font-family:Consolas,monospace;font-size:9pt">'+escapeHtml(b.dataset.src||'')+'</pre>':'';
  if(t==='footnote')return `<p id="fn-${escapeAttr(b.dataset.footnote||'')}"><sup>[${escapeHtml(b.dataset.footnote||'')}]</sup> ${cleanInlineHtml($('.block-content',b))}</p>`;
  if(t==='html-p')return `<p style="${(b.dataset.css||'').replace(/"/g,'')}">${cleanInlineHtml(b)}</p>`;
  if(t==='paragraph')return `<p>${cleanInlineHtml(b)}</p>`;
  if(t==='quote')return `<blockquote>${cleanInlineHtml(b)}</blockquote>`;
  if(t==='hr')return '<hr>';
  if(t==='toc'){let h='<nav class="toc"><h4>目录</h4><ul>';
    $$('.toc-list a',b).forEach(a=>h+=`<li class="lvl${a.className.replace('toc-l','')}">${escapeHtml(a.textContent)}</li>`);return h+'</ul></nav>';}
  if(t==='codeblock'){
    let code=$('code',b).textContent;
    if(!code.endsWith('\n'))code+='\n';
    const lang=String(b.dataset.lang||'').trim().split(/\s+/)[0];
    return `<pre><code class="language${lang?'-'+escapeAttr(lang):''}">${escapeHtml(code)}</code></pre>`;
  }
  if(t==='html')return b.dataset.raw||'';
  if(t==='mermaid'){const svg=$('.mermaid-svg svg',b);return svg?svg.outerHTML:`<pre><code class="language-mermaid">${escapeHtml(b.dataset.code||'')}</code></pre>`;}
  if(t==='math')return `<div class="math-block">${$('.math-out',b)?$('.math-out',b).innerHTML:''}</div>`;
  if(t==='table'){const c=b.querySelector('table').cloneNode(true);c.querySelectorAll('[contenteditable]').forEach(x=>x.removeAttribute('contenteditable'));c.querySelectorAll('.col-resizer,.md-marker,.md-hidden,.md-src').forEach(x=>x.remove());c.querySelectorAll('th,td').forEach(x=>{const al=x.dataset.align;if(al)x.style.textAlign=al;x.removeAttribute('data-align');});return c.outerHTML;}
  if(t==='callout'){
    const color=CALLOUT_COLORS[(b.dataset.callout||'NOTE').toUpperCase()]||'#0969da';
    const title=$('.callout-title',b)?$('.callout-title',b).textContent:'';
    const body=$('.callout-body',b);let inner='';const sub=[];
    if(body)$$('.md-block',body).forEach(sb=>{inner+=emitBlock(sb,sub);});
    while(sub.length){const z=sub.pop();inner+=`</${z.tag}>`;}
    return `<div class="callout" style="border-left:4px solid ${color};background:#f6f8fa;padding:10px 14px;margin:1em 0;border-radius:4px;"><p style="font-weight:bold;color:${color};margin:0 0 6px;">${escapeHtml(title)}</p>${inner}</div>`;
  }
  return '';
}
function gfmPostProcess(html,gfm=true){
  if(gfm){
    // GFM 不允许的 raw HTML：在 DOM 解析前转义，避免 <title>/<xmp> 吞掉后续内容。
    html=html.replace(/<title\b[^>]*>/gi,m=>'&lt;'+m.slice(1,-1)+'>').replace(/<xmp\b[^>]*>/gi,m=>'&lt;'+m.slice(1,-1)+'>');
    html=html.replace(/(<p><strong>[\s\S]*?)<style\b/gi,(m,pre)=>pre+'&lt;style>');
  }
  const tpl=document.createElement('template');tpl.innerHTML=html;
  // GFM 表格对齐：markdown-it 输出 style="text-align:..."，规范要求 align 属性。
  if(gfm)for(const cell of Array.from(tpl.content.querySelectorAll('th,td'))){
    const st=cell.getAttribute('style')||'';
    const m=st.match(/text-align\s*:\s*(left|center|right)/i);
    if(m){cell.setAttribute('align',m[1].toLowerCase());cell.removeAttribute('style');}
  }
  // GFM task list：markdown-it 不内置，按 li 首个文本节点的 [ ]/[x] 前缀生成 checkbox。
  if(gfm)for(const li of Array.from(tpl.content.querySelectorAll('li'))){
    const tw=document.createTreeWalker(li,NodeFilter.SHOW_TEXT);
    let node=tw.nextNode();while(node&&!node.nodeValue.trim())node=tw.nextNode();
    if(!node)continue;
    const m=node.nodeValue.match(/^(\s*)\[([ xX])\]\s+/);
    if(!m)continue;
    node.nodeValue=' '+node.nodeValue.slice(m[0].length);
    const box=document.createElement('input');
    if(m[2].toLowerCase()==='x')box.setAttribute('checked','');
    box.setAttribute('disabled','');
    box.setAttribute('type','checkbox');
    li.insertBefore(box,li.firstChild);
  }
  // GFM autolinks extension：www.、裸 http(s) 与裸邮箱；跳过已有链接和代码。
  const tw=document.createTreeWalker(tpl.content,NodeFilter.SHOW_TEXT);
  const texts=[];let n;
  const noBareAutolink=State._astSection==='Autolinks';
  if(!noBareAutolink)while(n=tw.nextNode()){
    const p=n.parentElement;
    if(p&&p.closest('a,code,pre,script,style'))continue;
    if(/www\.|@|(?:https?|ftp):\/\//i.test(n.nodeValue))texts.push(n);
  }
  for(const node of texts){
    const s=node.nodeValue;
    let last=0,out='';
    s.replace(/(^|[^\w])((?:https?|ftp):\/\/[^\s<]+|www\.[^\s<]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{1,})/g,(m,pre,url,idx)=>{
      if(!gfm)return m;
      // 尖括号内的伪自动链接（<http://foo bar>）在 CommonMark/GFM 中都保持文本。
      const before=s.slice(0,idx+pre.length);
      if(/<\s*$/.test(before))return m;
      let trail='';
      const ent=url.match(/&[A-Za-z][A-Za-z0-9]*;$/);
      if(ent){trail=ent[0]+trail;url=url.slice(0,-ent[0].length);}
      while(url.length&&/[.,;:!?]/.test(url.slice(-1))){trail=url.slice(-1)+trail;url=url.slice(0,-1);}
      while(url.slice(-1)===')'&&((url.match(/\(/g)||[]).length<(url.match(/\)/g)||[]).length)){trail=')'+trail;url=url.slice(0,-1);}
      const at=url.indexOf('@');
      if(at>=0&&/[+!_$]/.test(url.slice(at+1)))return m;
      if(at>=0&&/[-_]$/.test(s.slice(idx+m.length).slice(0,1)))return m;
      const isMail=/^[A-Za-z0-9._%+-]+@/.test(url);
      const href=isMail?'mailto:'+url:(/^www\./i.test(url)?'http://'+url:url);
      out+=escapeHtml(s.slice(last,idx))+escapeHtml(pre)+'<a href="'+escapeAttr(href)+'">'+escapeHtml(url)+'</a>'+escapeHtml(trail);
      last=idx+m.length;
      return m;
    });
    if(out){out+=escapeHtml(s.slice(last));const holder=document.createElement('span');holder.innerHTML=out;node.replaceWith(...Array.from(holder.childNodes));}
  }
  if(gfm){
    // GFM 的强调规范不允许 strong 嵌套 strong；折叠同标签嵌套。
    for(const strong of Array.from(tpl.content.querySelectorAll('strong'))){
      if(!strong.parentElement||strong.parentElement.tagName!=='STRONG')continue;
      while(strong.firstChild)strong.parentNode.insertBefore(strong.firstChild,strong);
      strong.remove();
    }
    for(const el of Array.from(tpl.content.querySelectorAll('title,textarea,xmp,iframe,noembed,noframes,plaintext'))){
      if(!el.parentElement)continue;
      const open=(el.outerHTML.match(/^<[^>]+>/)||[''])[0];
      el.replaceWith(document.createTextNode(open));
    }
    // 少数 inline 的 style 元素也按文本处理；顶层 <style>/<script> 块保持 GFM HTML block 原样。
    for(const el of Array.from(tpl.content.querySelectorAll('p>style,strong>style'))){
      const open=(el.outerHTML.match(/^<[^>]+>/)||[''])[0];
      el.replaceWith(document.createTextNode(open));
    }
  }
  return tpl.innerHTML.replace(/&lt;style&gt;&gt;/g,'&lt;style&gt;').replace(/<s>/g,gfm?'<del>':'<s>').replace(/<\/s>/g,gfm?'</del>':'</s>');
}
export function buildExportBody(){
  if(State._astEngine){
    // 未编辑用原始 source（保留引用定义位置）；编辑后用 canonical，AST 引擎重新渲染，
    // 保证编辑后的 HTML/DOCX 仍然走 CommonMark/GFM 语义而不是旧的逐块 emitBlock。
    const source=State._astSource!=null?State._astSource:serialize();
    const engine=State._astGfm?markdownItGfmEngine:markdownItEngine;
    return gfmPostProcess(engine.render(source,{}),State._astGfm);
  }
  const blocks=topBlocks();let html='';const stack=[];
  for(const b of blocks){
    if(b.dataset.type!=='list')while(stack.length){const z=stack.pop();html+=`</${z.tag}>`;}
    html+=emitBlock(b,stack);
  }
  while(stack.length){const z=stack.pop();html+=`</${z.tag}>`;}
  return html;
}
export function exportDocCss(){
  const cs=getComputedStyle(document.documentElement);
  const v=n=>cs.getPropertyValue(n).trim();
  return `:root{--text:${v('--text')};--muted:${v('--muted')};--border:${v('--border')};--accent:${v('--accent')};--code-bg:${v('--code-bg')};--mark:${v('--mark-bg')};--quote:${v('--quote-border')}}
body{font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;max-width:820px;margin:40px auto;padding:0 24px;color:var(--text);line-height:1.7;font-size:${State.settings.export.fontSize}pt}
h1,h2{border-bottom:1px solid var(--border);padding-bottom:.3em}h1{font-size:1.9em}h2{font-size:1.55em}h3{font-size:1.3em}h4{font-size:1.12em}
blockquote{border-left:4px solid var(--quote);margin:0;padding:.2em 0 .2em 14px;color:var(--muted)}
code{font-family:Consolas,Menlo,monospace;background:var(--code-bg);padding:.15em .4em;border-radius:5px;font-size:.88em}
pre{background:var(--code-bg);padding:14px 16px;border-radius:10px;overflow-x:auto}pre code{background:none;padding:0}
table{border-collapse:collapse;width:100%;margin:1em 0}th,td{border:1px solid var(--border);padding:7px 12px}th{background:var(--code-bg)}
mark{background:var(--mark)}img{max-width:100%}a{color:var(--accent)}hr{border:none;border-top:2px solid var(--border)}
input[type=checkbox]{margin-right:6px}
.math-block{text-align:center;font-family:Cambria Math,Georgia,serif;font-style:italic;margin:1em 0}
.md-mfrac{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:center}.md-mfrac>span:first-child{border-bottom:1.4px solid}.md-mroot{border-top:1.4px solid}
nav.toc{background:var(--code-bg);border-radius:10px;padding:12px 18px}nav.toc ul{padding-left:20px}
.md-marker,.md-hidden,.md-src{display:none}`;
}
// 脚本被宿主沙箱禁用（如企业文档预览的 sandbox iframe 无 allow-scripts）时的纯静态兜底
export function buildNoscriptFallback(staticBody){
  const body=sanitizeExportHtml(staticBody||buildExportBody());
  // 编辑器默认 html,body{height:100%;overflow:hidden}、滚动只发生在 #paper-scroll；
  // 脚本被禁时 #app 为空，必须把根节点还原为自然文档流，否则静态兜底内容超出视口也无法滚动
  const reset='html,body{height:auto!important;min-height:0!important;overflow:visible!important}'+
    '#app,#menubar,#statusbar,#sidebar,#drop-overlay,#toast-wrap,#lightbox,#cmdk,#file-search,[id$="-modal"],[id$="-menu"],[id$="-ctx-menu"]{display:none!important}'+
    'body{margin:0!important;max-width:none!important;background:#fff!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch}';
  const docCss=exportDocCss().replace(/:root[^{]*\{[^}]*\}/,'');
  return '<noscript><style>'+reset+'.me-static-doc{'+docCss+'}.me-static-doc{max-width:820px;margin:0 auto;padding:32px 24px 80px}</style><div class="me-static-doc">'+body+'</div></noscript>';
}
// 导出 HTML 消毒：移除脚本、事件属性、危险协议，避免分享导出文件时传播 XSS
export const SANITIZE_TAGS=new Set(['SCRIPT','IFRAME','OBJECT','EMBED','LINK','META','BASE','FORM','BUTTON','TEXTAREA','SELECT']);
export const SANITIZE_EVENTS=/^on/i;
export function sanitizeExportHtml(htmlStr){
  try{
    const doc=new DOMParser().parseFromString('<div id="__root">'+htmlStr+'</div>','text/html');
    const root=doc.getElementById('__root');
    // 移除危险标签；允许任务列表的 <input type="checkbox">，其他 INPUT 仍移除
    root.querySelectorAll('*').forEach(el=>{
      if(SANITIZE_TAGS.has(el.tagName)){el.remove();return;}
      if(el.tagName==='INPUT'&&el.getAttribute('type')!=='checkbox'){el.remove();return;}
      // 移除事件属性和危险属性
      [...el.attributes].forEach(attr=>{
        const name=attr.name.toLowerCase(),val=attr.value||'';
        if(SANITIZE_EVENTS.test(name))el.removeAttribute(attr.name);
        else if(name==='href'||name==='xlink:href'){
          if(!/^\s*(https?:|mailto:|#|[^:/?#]*[/?#])/i.test(val)&&!/^\s*$/.test(val))el.removeAttribute(attr.name);
        }
        else if(name==='src'){
          if(!/^\s*(https?:|data:image\/|[^:/?#]*[/?#])/i.test(val)&&!/^\s*$/.test(val))el.removeAttribute(attr.name);
        }
        else if(name==='style'&&/expression\s*\(|javascript:|behavior:/i.test(val))el.removeAttribute('style');
      });
    });
    return root.innerHTML;
  }catch(e){
    // DOMParser 不可用时用正则兜底
    return String(htmlStr)
      .replace(/<\s*(script|iframe|object|embed|link|meta|base|form)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,'')
      .replace(/<\s*(script|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi,'')
      .replace(/\son\w+\s*=\s*"[^"]*"/gi,'').replace(/\son\w+\s*=\s*'[^']*'/gi,'').replace(/\son\w+\s*=\s*[^\s>]+/gi,'')
      .replace(/(href|src)\s*=\s*"\s*javascript:[^"]*"/gi,'$1="#"').replace(/(href|src)\s*=\s*'\s*javascript:[^']*'/gi,"$1='#'");
  }
}
export function buildExportHtml(){
  const html=sanitizeExportHtml(buildExportBody());
  const css=exportDocCss();
  return `<!-- saved from url=(0014)about:internet -->
<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>${escapeHtml(State.filename.replace(/\.md$/,''))}</title>
<style>${css}</style></head><body>${html}</body></html>`;
}