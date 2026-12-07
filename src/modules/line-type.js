import { $ } from './core.js';

/* ============================================================
   行类型检测 — 对单行 Markdown 进行分类
   ============================================================ */
// 源码模式切回渲染时，会在行内插入 \uE000/\uE001 光标标记；检测行类型用剥离标记的副本 clean，
// 但 content/raw 保留原始行（含标记），否则重渲染后标记丢失，restoreCanonicalMarkers 找不到光标落点。
// skipLead：从原始行开头移除 len 个有效前缀字符（如 # 、> 、列表标记），
// 标记字符（无论位于前缀区还是内容区）一律保留在剩余内容中。
export function skipLead(orig,len){
  let out='',n=0;
  for(let i=0;i<orig.length;i++){
    const c=orig.charCodeAt(i);
    if(c===0xE000||c===0xE001){out+=orig[i];continue;}
    if(n<len){n++;continue;}
    out+=orig[i];
  }
  return out;
}
export function detectLine(rawIn){
  rawIn=String(rawIn==null?'':rawIn).replace(/ /g,' '); // normalize nbsp
  const orig=rawIn.replace(/\n+$/,'');
  const clean=orig.replace(/[\uE000\uE001]/g,'');
  const res={type:'paragraph',prefix:'',content:orig,raw:orig};
  let m;
  if(m=clean.match(/^(#{1,6})([ \t]+)(.*)$/)){
    res.type='heading';res.level=m[1].length;res.prefix=m[1]+m[2];
    res.content=skipLead(orig,m[0].length-m[3].length);return res;
  }
  if(/^\s*([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(clean)){res.type='hr';res.content='';return res;}
  if(/^\s*\[TOC\]\s*$/i.test(clean)){res.type='toc';res.content='';return res;}
  if(m=clean.match(/^(>+)([ \t]?)(.*)$/)){
    res.type='quote';res.depth=m[1].length;res.prefix=m[1]+m[2];
    res.content=skipLead(orig,m[0].length-m[3].length);return res;
  }
  if(m=clean.match(/^(\s*)([-*+])([ \t]+)(\[[ xX]\][ \t]+)?(.*)$/)){
    res.type='list';res.indent=Math.floor(m[1].replace(/\t/g,'  ').length/2);
    res.ordered=false;res.bullet=m[2];
    if(m[4]){res.task=true;res.checked=/[xX]/.test(m[4]);}
    res.prefix=m[1]+m[2]+m[3]+(m[4]||'');
    res.content=skipLead(orig,m[0].length-m[5].length);return res;
  }
  if(m=clean.match(/^(\s*)(\d+)([.)])([ \t]+)(\[[ xX]\][ \t]+)?(.*)$/)){
    res.type='list';res.indent=Math.floor(m[1].replace(/\t/g,'  ').length/2);
    res.ordered=true;res.order=+m[2];res.dot=m[3];
    if(m[5]){res.task=true;res.checked=/[xX]/.test(m[5]);}
    res.prefix=m[1]+m[2]+m[3]+m[4]+(m[5]||'');
    res.content=skipLead(orig,m[0].length-m[6].length);return res;
  }
  return res;
}
export function makePrefix(info){
  if(info.type==='heading')return '#'.repeat(info.level)+' ';
  if(info.type==='quote')return '>'.repeat(info.depth)+' ';
  if(info.type==='list'){
    let p='  '.repeat(info.indent);
    if(info.ordered)p+=(info.order||1)+(info.dot||'.')+' ';
    else p+=(info.bullet||'-')+' ';
    if(info.task)p+=info.checked?'[x] ':'[ ] ';
    return p;
  }
  return '';
}

/* ---------- 原始 HTML 标记的样式过滤器 ---------- */
export const ALLOWED_STYLE=/^(color|font-size|background|background-color|text-align|zoom|width|height|max-width|max-height|font-weight|font-style|text-decoration|line-height|vertical-align|letter-spacing|font-family)$/i;
export function filterStyle(st){
  if(!st)return '';
  return st.split(';').map(x=>x.trim()).filter(x=>{
    const i=x.indexOf(':');if(i<0)return false;
    return ALLOWED_STYLE.test(x.slice(0,i).trim());
  }).join(';');
}
// 安全颜色值校验：仅允许 hex、颜色名、rgb/rgba/hsl/hsla
export function safeColor(c){
  c=String(c||'').trim();
  if(/^#[0-9a-f]{3,8}$/i.test(c))return c;
  if(/^[a-z]{1,20}$/i.test(c))return c;
  if(/^rgba?\(\s*\d{1,3}\s*(?:,\s*\d{1,3}\s*){2}(?:,\s*[\d.]+\s*)?\)$/i.test(c))return c;
  if(/^hsla?\(\s*\d{1,3}\s*(?:,\s*[\d.]+%\s*){2}(?:,\s*[\d.]+\s*)?\)$/i.test(c))return c;
  return '';
}
// 兼容复制：优先 Clipboard API，非安全上下文回退 execCommand
export function copyText(text){
  if(navigator.clipboard&&navigator.clipboard.writeText&&window.isSecureContext!==false){
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve,reject)=>{
    try{
      const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
      document.body.appendChild(ta);ta.select();
      const ok=document.execCommand('copy');ta.remove();
      ok?resolve():reject(new Error('execCommand copy failed'));
    }catch(e){reject(e);}
  });
}
