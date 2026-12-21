/* io/file-export.js — HTML / Word / 可编辑 HTML 导出编排与图片内嵌。 */
import { $$, $, State, toast, markDirty, warnLog, escapeAttr } from '../core.js';
import { serialize } from '../serialize.js';
import { resolveRelativeFile } from './images.js';
import { download } from '../export/shared.js';
import { buildDocx, docxFilename } from '../docx.js';
import { buildExportBody, buildExportHtml, buildNoscriptFallback } from '../export/html.js';
import { buildWordHtml, captureWordExportState, restoreWordExportState } from '../export/word.js';

/* ---------- 导出时将图片内嵌为 base64 ---------- */
export async function embedImagesBase64(){
  let failed=0, changed=false;
  for(const wrap of $$('.md-img')){
    const img=$('img',wrap);if(!img)continue;
    const src=img.getAttribute('src')||'';
    if(/^data:image\//.test(src))continue;
    try{
      let blob=null;
      // 策略 1：直接取原始字节（blob:/http(s):），保留 JPEG/PNG/GIF/WebP 原始格式
      if(/^blob:|^https?:/.test(src)){
        try{const r=await fetch(src);if(r.ok)blob=await r.blob();}catch(_){}
      }
      // 策略 2：dirHandle 解析相对路径（File 自带 MIME，同样保留原格式）
      if(!blob&&State.dirHandle){
        const md=wrap.dataset.md||'';
        const m=md.match(/!\[[^\]]*\]\(([^)]+)\)/);
        if(m){try{const fh=await resolveRelativeFile(m[1],{assetRoot:true});blob=await fh.getFile();}catch(_){}}
      }
      // 策略 3：canvas 兜底（跨域污染或图片未加载时；只能输出 PNG）
      if(!blob&&img.complete&&img.naturalWidth>0){
        try{
          const cv=document.createElement('canvas');
          cv.width=img.naturalWidth;cv.height=img.naturalHeight;
          cv.getContext('2d').drawImage(img,0,0);
          blob=await new Promise(res=>cv.toBlob(res,'image/png'));
        }catch(_){}
      }
      if(blob){
        const dataUrl=await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(blob);});
        img.src=dataUrl;
        const alt=img.getAttribute('alt')||'';
        const nmd='!['+alt+']('+dataUrl+')';
        wrap.dataset.md=nmd;
        const srcSpan=$('.md-src',wrap);if(srcSpan)srcSpan.textContent=nmd;
        changed=true;
      }else failed++;
    }catch(e){failed++;}
  }
  if(changed)markDirty();
  return failed;
}
/* 导出实现已拆分到 ./export/html.js 与 ./export/word.js；这里保留导出编排。 */

export async function exportDocx(){
  toast('正在生成 Word 文档（.docx）…',1800);
  try{
    const data=await buildDocx();
    download(docxFilename(),'application/vnd.openxmlformats-officedocument.wordprocessingml.document',data);
    toast('已导出 '+docxFilename()+'（Word/WPS 可直接打开）',4000);
  }catch(e){
    console.error('[MarkEditor] docx 导出失败:',e);
    toast('导出 .docx 失败: '+(e&&e.message?e.message:e),5000);
  }
}
export async function exportWord(){
  toast('正在打包图片并生成 Word…',1500);const state=captureWordExportState();let failed=0,html='';
  try{failed=await embedImagesBase64();html=buildWordHtml();}
  catch(e){console.error('[MarkEditor] Word 导出失败:',e);toast('Word 导出失败: '+(e.message||e),5000);return;}
  finally{restoreWordExportState(state);}
  download(State.filename.replace(/\.md$/,'')+'.doc','application/msword;charset=utf-8',html);
  if(failed>0)toast('Word 已导出，但有 '+failed+' 张图片未能嵌入（建议用「打开文件夹」方式加载图片后再导出）',5000);
  else toast('Word 文档已导出（.doc，可用 Word/WPS 打开）');
}
export function exportHtml(){
  download(State.filename.replace(/\.md$/,'.html'),'text/html;charset=utf-8',buildExportHtml());
  toast('HTML 已导出');
}
// 可编辑导出：让 WELCOME 里的图片复用 noscript 静态兜底中唯一的一份 base64，避免同一张图存两份、体积翻倍。
// 构建期把 markdown 里的 data: 图片按出现顺序替换为 me-img://n 占位（唯一一份 base64 留在 noscript 的 <img>）；
// 打开时（脚本可用）由 restoreExportImages 从 noscript 读回 data URI 还原。
export function dedupExportImages(md,staticBody){
  const staticImgs=[];
  staticBody.replace(/<img\b[^>]*>/gi,tag=>{const m=tag.match(/\ssrc=["']([^"']*)["']/i);if(m)staticImgs.push(m[1]);return tag;});
  if(!staticImgs.length)return {md,ok:true,count:0};
  let idx=0,ok=true;
  // 单遍扫描：markdown 图片 ![a](data:..) 与行内 <img src="data:.."> 都按文档顺序替换为占位
  const re=/(!\[[^\]]*\]\()(data:image\/[^)\s]+)(\))|(<img\b[^>]*?\bsrc=["'])data:image\/[^"']*(["'][^>]*?>)/gi;
  const lite=md.replace(re,(m,a1,uri,a2,b1,b2)=>{
    if(idx>=staticImgs.length){ok=false;return m;}
    const tok='me-img://'+(idx++);
    return a1!==undefined?a1+tok+a2:b1+tok+b2;
  });
  if(idx!==staticImgs.length)ok=false; // 数量对不上则放弃优化，回退为双份（保证正确优先）
  return {md:ok?lite:md,ok,count:staticImgs.length};
}
export function restoreExportImages(md){
  if(!md||!/me-img:\/\//.test(md))return md;
  const ns=document.querySelector('noscript');
  if(!ns)return md;
  const imgs=[];
  String(ns.textContent||'').replace(/<img\b[^>]*>/gi,tag=>{const m=tag.match(/\ssrc=["']([^"']*)["']/i);if(m)imgs.push(m[1]);return tag;});
  if(!imgs.length)return md;
  return md.replace(/me-img:\/\/(\d+)/g,(m,n)=>imgs[+n]||m);
}
export async function buildEditableHtml(){
  // 等待仍在加载的图片完成，以便 canvas 兜底能捕获它们
  await Promise.all($$('.md-img img').map(im=>new Promise(res=>{
    if(im.complete&&im.naturalWidth>0)return res();
    im.onload=im.onerror=()=>res();
    setTimeout(res,3000);
  })));
  await embedImagesBase64();
  const mdRaw=serialize();
  // 静态兜底 HTML（承载唯一一份 base64 图片）；WELCOME 中的同图改为占位，避免体积翻倍
  const staticBody=buildExportBody();
  const dedup=dedupExportImages(mdRaw,staticBody);
  const md=dedup.md;
  const clone=document.documentElement.cloneNode(true),toastWrap=clone.querySelector('#toast-wrap');
  if(toastWrap)toastWrap.innerHTML='';clone.querySelector('#me-export-doc')&&clone.querySelector('#me-export-doc').remove();clone.querySelectorAll('meta[name="me-exp'+'orted"],meta[name="me-c'+'onfig"]').forEach(el=>el.remove());clone.querySelectorAll('body > [id^="dmmd"],body > [id^="dmermaid"]').forEach(el=>el.remove());clone.querySelectorAll('.show,.open,.dragging').forEach(el=>el.classList.remove('show','open','dragging'));
  const lightboxImg=clone.querySelector('#lightbox-img');if(lightboxImg){lightboxImg.removeAttribute('src');lightboxImg.removeAttribute('style');}
  let html='<!-- saved from url=(0014)about:internet -->\n<!DOCTYPE html>\n'+clone.outerHTML;
  // 移除运行时注入的外部脚本（如 mermaid CDN）— 副本会在需要时重新加载
  html=html.replace(/<script[^>]*\ssrc=["']https?:[^"']*["'][^>]*>[\s\S]*?<\/script>/gi,'');
  html=html.replace(/<script[^>]*\ssrc=["']https?:[^"']*["'][^>]*\/?>/gi,'');
  // 移除已渲染的编辑器内容，避免导出文件携带第二份副本（打开时由正文 payload 重新渲染）
  html=html.replace(/(<div id="editor"[^>]*>)[\s\S]*?(<\/div>\s*<textarea id="source-area")/,'$1$2');
  // 导出标记：init() 检测到后跳过 localStorage 草稿，直接加载正文 payload。
  // 这里无条件写入；克隆文档里旧的标记已在上方移除，不能再用 html.includes()
  // 判断——打包后的 JS 自身就含有这个字符串，会把标记误判成已存在。
  const markerName='me-exp'+'orted';
  const hi=html.indexOf('</head>');
  if(hi>=0)html=html.slice(0,hi)+'<meta name="'+markerName+'" content="1">\n'+html.slice(hi);
  // 嵌入显示设置（主题/缩放/页面宽度/标题编号），使导出文件与用户当前所见一致
  const cfgName='me-c'+'onfig';
  const cfg={theme:State.theme,zoom:State.zoom||1,pageWidth:State.pageWidth||'standard',hn:State.hn||{enabled:false,startLevel:1}};
  if(hi>=0)html=html.slice(0,hi)+'<meta name="'+cfgName+'" content="'+escapeAttr(JSON.stringify(cfg))+'">\n'+html.slice(hi);
  // 正文以独立 JSON 节点写入，不再搜索/替换自身源码里的 WELCOME 模板字面量。
  // JSON 里的 < 统一转成 \u003c，避免正文中的 </script> 提前截断节点。
  const payload='<script type="application/json" id="me-export-doc">'+JSON.stringify(md).replace(/</g,'\\u003c')+'</script>';
  const bodyOpen=html.indexOf('<body'),bodyGt=bodyOpen>=0?html.indexOf('>',bodyOpen):-1;
  if(bodyGt>=0)html=html.slice(0,bodyGt+1)+'\n'+payload+html.slice(bodyGt+1);
  // 脚本被宿主沙箱禁用（企业文档预览 iframe 无 allow-scripts）时，noscript 静态兜底展示完整文档
  // staticBody 承载唯一一份 base64 图片，WELCOME 内为 me-img://n 占位（见 dedupExportImages）
  try{
    const fallback=buildNoscriptFallback(staticBody);
    const bi=html.indexOf('<body');
    const gt=bi>=0?html.indexOf('>',bi):-1;
    if(gt>=0)html=html.slice(0,gt+1)+'\n'+fallback+html.slice(gt+1);
  }catch(e){warnLog('静态兜底生成失败:',e);}
  return html;
}
export async function exportEditableHtml(){
  toast('正在打包图片…',1500);
  const state=captureWordExportState();let failed=0;
  try{
    const html=await buildEditableHtml();
    // buildEditableHtml 内部已调用 embedImagesBase64；检查是否有图片嵌入失败
    failed=$$('.md-img').filter(w=>{const im=$('img',w);return im&&!/^data:image\//.test(im.getAttribute('src')||'');}).length;
    download((State.filename||'untitled').replace(/\.md$/,'')+'-editor.html','text/html;charset=utf-8',html);
  }catch(e){toast('导出失败: '+(e&&e.message?e.message:e),5000);return;}
  finally{restoreWordExportState(state);}
  if(failed>0)toast('已导出，但有 '+failed+' 张图片未能嵌入（建议用「打开文件夹」方式加载后再导出）',5000);
  else toast('已导出可继续编辑的离线 HTML');
}