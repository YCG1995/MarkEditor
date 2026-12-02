/* Word (.doc) 导出：每个元素都写内联样式，Word/WPS 兼容性优先。 */
import { $, $$, State, escapeHtml, escapeAttr, updateFileStatus } from '../core.js';
import { blockSource } from '../caret.js';
import { detectLine } from '../line-type.js';
import { topBlocks } from '../serialize.js';
import { CALLOUT_COLORS, WC, cleanInlineHtml } from './shared.js';
/* ---------- Word (.doc) 带样式导出 ---------- */
/* Word 导出：每个元素都携带内联样式（在 Word/WPS 中最可靠） */
export function wInline(s){
  return s
    .replace(/<code>/g,'<code style="font-family:Consolas,Courier New,monospace;background:'+WC.codeBg+';padding:1pt 4pt;font-size:9.5pt">')
    .replace(/<mark>/g,'<span style="background:#fff3a3">').replace(/<\/mark>/g,'</span>')
    .replace(/<a /g,'<a style="color:'+WC.accent+';text-decoration:underline" ')
    .replace(/<img([^>]*?)>/g,(m,attrs)=>{
      // cleanInlineHtml 已在真实 style 属性上设置 max-width，不创建重复的 style 属性
      if(/\sstyle=/.test(attrs))return m;
      return '<img'+attrs+' style="max-width:100%">';
    });
}
export function wordParagraphHtml(b){
  const inner=wInline(cleanInlineHtml(b)),onlyImage=/^\s*<img\b[^>]*>\s*$/i.test(inner);
  return `<p${onlyImage?' align="center"':''} style="margin:0 0 8pt 0;line-height:1.65;${onlyImage?'text-align:center;margin-top:6pt;margin-bottom:10pt;':''}">${inner}</p>`;
}
export function emitWordBlock(b,stack){
  const t=b.dataset.type;
  if(t==='list'){
    let html='';
    const info=detectLine(blockSource(b));const tag=info.ordered?'ol':'ul';
    while(stack.length&&stack[stack.length-1].indent>info.indent){const z=stack.pop();html+=`</${z.tag}>`;}
    const top=stack[stack.length-1];
    const lst='margin:5pt 0;padding-left:'+(22+Math.max(0,info.indent)*12)+'pt;line-height:1.55;';
    if(!top||top.indent<info.indent){html+=`<${tag} style="${lst}">`;stack.push({indent:info.indent,tag});}
    else if(top.tag!==tag){stack.pop();html+=`</${top.tag}><${tag} style="${lst}">`;stack.push({indent:info.indent,tag});}
    const body=$('.li-body',b);
    let inner=wInline(cleanInlineHtml(body||b));
    if(info.task)inner='<span style="font-family:monospace">'+(info.checked?'☑ ':'☐ ')+'</span>'+inner;
    html+='<li style="margin:2pt 0">'+inner+'</li>';
    return html;
  }
  if(t==='frontmatter')return State.settings.export.frontMatter?'<pre style="font-family:Consolas,monospace;font-size:9pt">'+escapeHtml(b.dataset.src||'')+'</pre>':'';
  if(t==='footnote')return `<p id="fn-${escapeAttr(b.dataset.footnote||'')}" style="font-size:9.5pt;color:${WC.muted}"><sup>[${escapeHtml(b.dataset.footnote||'')}]</sup> ${wInline(cleanInlineHtml($('.block-content',b)))}</p>`;
  if(t==='heading'){
    const hs={1:'font-size:21pt;font-weight:bold;margin:18pt 0 9pt;border-bottom:1pt solid '+WC.border+';padding-bottom:4pt;color:'+WC.text+';page-break-after:avoid',
      2:'font-size:16pt;font-weight:bold;margin:15pt 0 7pt;border-bottom:.5pt solid '+WC.border+';padding-bottom:3pt;color:'+WC.text+';page-break-after:avoid',
      3:'font-size:13.5pt;font-weight:bold;margin:13pt 0 6pt;color:'+WC.text+';page-break-after:avoid',
      4:'font-size:12pt;font-weight:bold;margin:11pt 0 5pt;color:'+WC.text+';page-break-after:avoid',
      5:'font-size:10.5pt;font-weight:bold;margin:9pt 0 4pt;color:'+WC.text+';page-break-after:avoid',
      6:'font-size:10pt;font-weight:bold;margin:8pt 0 4pt;color:'+WC.muted+';page-break-after:avoid'};
    return `<h${b.dataset.level} style="${hs[b.dataset.level]||hs[3]}">${wInline(cleanInlineHtml(b))}</h${b.dataset.level}>`;
  }
  if(t==='html-p')return `<p style="${(b.dataset.css||'').replace(/"/g,'')};margin:0 0 8pt">${wInline(cleanInlineHtml(b))}</p>`;
  if(t==='paragraph')return wordParagraphHtml(b);
  if(t==='quote')return `<blockquote style="border-left:3pt solid ${WC.quote};background:${WC.codeBg};margin:8pt 0;padding:6pt 10pt;color:${WC.muted};line-height:1.55">${wInline(cleanInlineHtml(b))}</blockquote>`;
  if(t==='hr')return '<hr style="border:none;border-top:1pt solid '+WC.border+';margin:12pt 0">';
  if(t==='toc'){let h='<div style="background:'+WC.codeBg+';padding:8pt 12pt;margin:8pt 0"><b>目录</b>';
    $$('.toc-list a',b).forEach(a=>h+='<div style="padding-left:'+((+a.className.replace('toc-l','')-1)*14)+'pt">'+escapeHtml(a.textContent)+'</div>');return h+'</div>';}
  if(t==='codeblock')return `<pre style="background:${WC.codeBg};border:.5pt solid ${WC.border};padding:8pt;font-family:Consolas,Courier New,monospace;font-size:9.5pt;white-space:pre-wrap;line-height:1.4;margin:8pt 0"><code style="font-family:Consolas,Courier New,monospace">${escapeHtml($('code',b).textContent)}</code></pre>`;
  if(t==='mermaid'){const svg=$('.mermaid-svg svg',b);return svg?svg.outerHTML:`<pre style="background:${WC.codeBg};border:.5pt solid ${WC.border};padding:8pt;white-space:pre-wrap;font-family:Consolas,monospace;font-size:9.5pt">${escapeHtml(b.dataset.code||'')}</pre>`;}
  if(t==='math')return `<div style="text-align:center;font-family:Cambria Math,Georgia,serif;font-style:italic;margin:10pt 0">${$('.math-out',b)?$('.math-out',b).innerHTML:''}</div>`;
  if(t==='table'){
    const c=b.querySelector('table').cloneNode(true);
    // Word/WPS 对传统 border/cellspacing 属性的识别比 CSS 更可靠
    const cols=c.querySelectorAll('thead th').length,compact=cols>6;
    c.setAttribute('border','1');c.setAttribute('cellspacing','0');c.setAttribute('cellpadding',compact?'3':'5');
    c.setAttribute('style','border-collapse:collapse;width:100%;margin:8pt 0;border:1pt solid '+WC.border+';table-layout:auto');
    c.querySelectorAll('th,td').forEach(cell=>{
      const head=cell.tagName==='TH';cell.setAttribute('valign','middle');
      cell.setAttribute('style','border:.75pt solid '+WC.border+';padding:'+(compact?'3pt 4pt':'4pt 6pt')+';font-size:'+(compact?'9pt':'10pt')+';line-height:1.4;vertical-align:middle;text-align:'+(cell.dataset.align||'left')+';'+(head?'background:'+WC.codeBg+';font-weight:bold;':''));
      cell.removeAttribute('contenteditable');cell.removeAttribute('data-align');
      // 移除隐藏的 markdown 源码标记，并将 .md-img 包裹转为真实 <img>
      cell.innerHTML=cleanInlineHtml(cell);if(/^\s*<img\b[^>]*>\s*$/i.test(cell.innerHTML)){cell.style.textAlign='center';cell.setAttribute('align','center');}
      cell.querySelectorAll('img').forEach(im=>{
        const cur=im.getAttribute('style')||'';
        if(!/max-width/i.test(cur))im.setAttribute('style',(cur?cur+';':'')+'max-width:100%;height:auto;');
      });
    });
    return c.outerHTML;
  }
  if(t==='callout'){
    const color=WC.callout[(b.dataset.callout||'NOTE').toUpperCase()]||'#0969da';
    const title=$('.callout-title',b)?$('.callout-title',b).textContent:'';
    const body=$('.callout-body',b);let inner='';const sub=[];
    if(body)$$('.md-block',body).forEach(sb=>{inner+=emitWordBlock(sb,sub);});
    while(sub.length){const z=sub.pop();inner+=`</${z.tag}>`;}
    return `<div style="border-left:4pt solid ${color};background:${WC.codeBg};padding:10px 14px;margin:10pt 0"><p style="font-weight:bold;color:${color};margin:0 0 6pt">${escapeHtml(title)}</p>${inner}</div>`;
  }
  return '';
}
export function buildWordBody(){
  const blocks=topBlocks();let html='';const stack=[];
  for(const b of blocks){
    if(b.dataset.type!=='list')while(stack.length){const z=stack.pop();html+=`</${z.tag}>`;}
    html+=emitWordBlock(b,stack);
  }
  while(stack.length){const z=stack.pop();html+=`</${z.tag}>`;}
  return html;
}
export function buildWordHtml(){
  const cs=getComputedStyle(document.documentElement);
  const v=n=>cs.getPropertyValue(n).trim();
  const cfg=State.settings.export,pageWidths={A4:595,A3:842,Letter:612},pageWidth=(cfg.orientation==='landscape'?(cfg.paper==='A4'?842:cfg.paper==='A3'?1191:792):pageWidths[cfg.paper]||595),contentPt=Math.max(200,pageWidth-2*cfg.margin)*cfg.imageWidth/100;
  Object.assign(WC,{text:v('--text')||'#1f2328',muted:v('--muted')||'#57606a',border:v('--border')||'#d0d7de',paper:v('--paper')||'#ffffff',
        codeBg:v('--code-bg')||'#f6f8fa',accent:v('--accent')||'#0969da',quote:v('--quote-border')||'#d0d7de',
        contentPt,imageMaxHeightPt:620,callout:CALLOUT_COLORS,exporting:true});
  const body=buildWordBody(),header=cfg.header?'<p style="text-align:center;color:'+WC.muted+';font-size:9pt">'+escapeHtml(cfg.header)+'</p>':'',footer=cfg.footer?'<p style="text-align:center;color:'+WC.muted+';font-size:9pt">'+escapeHtml(cfg.footer)+'</p>':'';WC.exporting=false;
  const css=`@page{size:${cfg.paper} ${cfg.orientation};margin:${cfg.margin}pt;}
body{font-family:"Calibri","Microsoft YaHei","PingFang SC",sans-serif;font-size:${cfg.fontSize}pt;color:${WC.text};background:${WC.paper};line-height:1.65;margin:0;word-wrap:break-word}
p{orphans:2;widows:2}h1,h2,h3,h4,h5,h6{font-family:"Segoe UI","Microsoft YaHei","PingFang SC",sans-serif}img{mso-position-horizontal-relative:text}`;
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(State.filename.replace(/\.md$/,''))}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->
<style>${css}</style></head>
<body>${header}${body}${footer}</body></html>`;
}
export function captureWordExportState(){
  return {dirty:State.dirty,serCache:State._serCache,serDirty:State._serDirty,images:$$('.md-img').map(w=>{const im=$('img',w),src=$('.md-src',w);if(im){im.dataset.wordNaturalWidth=im.naturalWidth||im.width||0;im.dataset.wordNaturalHeight=im.naturalHeight||im.height||0;}return {w,im,src:im&&im.getAttribute('src'),style:im&&im.getAttribute('style'),md:w.dataset.md,source:src&&src.textContent};})};
}
export function restoreWordExportState(state){
  state.images.forEach(x=>{if(!x.im)return;x.im.setAttribute('src',x.src||'');if(x.style==null)x.im.removeAttribute('style');else x.im.setAttribute('style',x.style);delete x.im.dataset.wordNaturalWidth;delete x.im.dataset.wordNaturalHeight;x.w.dataset.md=x.md||'';if($('.md-src',x.w))$('.md-src',x.w).textContent=x.source||'';});
  State.dirty=state.dirty;State._serCache=state.serCache;State._serDirty=state.serDirty;updateFileStatus();
}