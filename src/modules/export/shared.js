/* 导出共享层：下载、Word 样式映射、行内清洗与图片尺寸换算。
   只依赖 core，不反向依赖 io.js，避免导出子模块和文件 IO 形成循环。 */
import { $ } from '../core.js';

export function download(name,mime,content){
  const blob=new Blob([content],{type:mime});const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;a.style.display='none';
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export const CALLOUT_COLORS={TIP:'#2ea043',NOTE:'#0969da',INFO:'#0969da',WARNING:'#d29922',IMPORTANT:'#8250df',CAUTION:'#cf222e',DANGER:'#cf222e',SUCCESS:'#2ea043',QUESTION:'#0969da'};

// Word 导出期间共享的可变样式表；用 Object.assign 更新，保持引用稳定。
export const WC={};

export function applyWordImageSize(img){
  const nw=+(img.dataset.wordNaturalWidth||img.getAttribute('width')||0),nh=+(img.dataset.wordNaturalHeight||img.getAttribute('height')||0);if(!nw||!nh)return;
  const maxW=WC.contentPt||435,maxH=WC.imageMaxHeightPt||620,style=img.style;
  let widthPt=nw*.75;
  if(style.width){const n=parseFloat(style.width);if(style.width.includes('%'))widthPt=maxW*n/100;else if(style.width.includes('pt'))widthPt=n;else if(style.width.includes('px'))widthPt=n*.75;}
  const zoom=style.zoom?(style.zoom.includes('%')?parseFloat(style.zoom)/100:parseFloat(style.zoom)):1;widthPt*=Number.isFinite(zoom)?zoom:1;
  let heightPt=widthPt*nh/nw,scale=Math.min(1,maxW/widthPt,maxH/heightPt);widthPt*=scale;heightPt*=scale;
  const widthPx=Math.max(1,Math.round(widthPt/0.75)),heightPx=Math.max(1,Math.round(heightPt/0.75));
  img.setAttribute('width',widthPx);img.setAttribute('height',heightPx);style.cssText='width:'+widthPt.toFixed(1)+'pt;height:'+heightPt.toFixed(1)+'pt;max-width:'+maxW+'pt;vertical-align:middle;';delete img.dataset.wordNaturalWidth;delete img.dataset.wordNaturalHeight;
}

export function cleanInlineHtml(node){
  const c=node.cloneNode(true);
  c.querySelectorAll('.md-marker,.md-hidden,.math-src,.md-back').forEach(x=>x.remove());
  c.querySelectorAll('[data-md-html]').forEach(x=>x.removeAttribute('data-md-html'));
  c.querySelectorAll('.block-content,.li-body').forEach(x=>x.replaceWith(...Array.from(x.childNodes)));
  c.querySelectorAll('br.md-softbreak').forEach(br=>br.replaceWith(document.createTextNode('\n')));
  c.querySelectorAll('br.md-hardbreak').forEach(br=>{br.removeAttribute('class');br.removeAttribute('data-hard');});
  c.querySelectorAll('.math-inline').forEach(x=>{const o=$('.math-out',x);x.replaceWith(o||document.createTextNode('$'+(x.dataset.tex||'')+'$'));});
  c.querySelectorAll('.md-img').forEach(x=>{
    const img=$('img',x);if(!img)return;
    if(WC.exporting)applyWordImageSize(img);
    else{
      const zs=img.style.zoom;
      if(zs){const zoom=zs.includes('%')?parseFloat(zs)/100:parseFloat(zs),nw=img.naturalWidth||img.width||0;if(nw>0&&Math.abs(zoom-1)>0.01){img.style.width=Math.round(nw*zoom)+'px';img.style.height='auto';}img.style.zoom='';}
      img.style.maxWidth='100%';
    }
    x.replaceWith(img);
  });
  return c.innerHTML;
}
