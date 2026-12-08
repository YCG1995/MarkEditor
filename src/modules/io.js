import { confirmDiscard, markSaved, markSavedContent, editor, toast, recordRecent, lsSet, lsRemove, $, lsGet, getRecent, recentPut, recentAll, updateFileStatus, escapeHtml, ensureHandlePermission, findRecentHandle, EMPTY_IMAGE_SRC, persistedMd, markDirty, escapeAttr, warnLog, log, $$, State, sourceArea, idbDraftPut, idbDraftGet, idbDraftClear, nextSaveSeq, saveSeqStillCurrent, commitSaveSeq, withSaveLock } from './core.js';
import { loadMarkdown, ensureMathEngine } from './parser.js';
import { focusBlock, rerenderBlock, rerenderCode, rerenderCell, scheduleMutate, afterImmediate } from './caret.js';
import { copyText } from './line-type.js';
import { readImageInsert } from './paste.js';
import { serialize, ensureTrailingParagraph } from './serialize.js';
import { commitHistory, currentMd } from './history.js';
import { cleanupMermaidArtifacts } from './block-build.js';
import { readTextFile, encodeForSave } from './io/encoding.js';
import { scheduleAutoSave, autoSaveToDisk } from './io/autosave.js';
import { saveDraft } from './io/drafts.js';
import { openMdFile, restoreLastWorkspace, refreshFileTree, refreshFileTreeActive, fileCtxAction, cancelPendingWorkspaceRestore } from './io/workspace.js';
import { releaseImageUrls, resolveRelativeImages, resolveRelativeFile } from './io/images.js';
import { snapshotBeforeLeave, snapshotVersion } from './io/version-snapshots.js';
import { openInTab } from './tabs.js';

export * from './io/encoding.js';
export * from './io/autosave.js';
export * from './io/drafts.js';
export * from './io/workspace.js';
export { releaseImageUrls, resolveRelativeImages, resolveRelativeFile, relativePathParts, documentAssetRoot } from './io/images.js';
import { buildDocx, docxFilename } from './docx.js';
import { WELCOME, WELCOME_REV, isWelcomeMarkdown } from './welcome.js';
import { download, cleanInlineHtml } from './export/shared.js';
import { buildExportBody, buildExportHtml, buildNoscriptFallback } from './export/html.js';
import { buildWordHtml, captureWordExportState, restoreWordExportState } from './export/word.js';

/* 兼容旧调用点：导出实现拆到子模块后，io.js 继续对外暴露原有符号。 */
export { download, cleanInlineHtml };
export { CALLOUT_COLORS, WC, applyWordImageSize } from './export/shared.js';
export { buildExportBody, buildExportHtml, buildNoscriptFallback, exportDocCss, sanitizeExportHtml, SANITIZE_TAGS, SANITIZE_EVENTS } from './export/html.js';
export { buildWordHtml, wInline, wordParagraphHtml, emitWordBlock, buildWordBody, captureWordExportState, restoreWordExportState } from './export/word.js';
export { snapshotVersion, currentDocKey, currentDocName, forgetSnapshotClock } from './io/version-snapshots.js';
export { putVersion, getVersion, listVersions, latestVersion, clearVersions, pruneVersions, openVersionDb, resetVersionDb } from './version-history.js';

/* ============================================================
   文件 IO · 导出 · 自动保存
   ============================================================ */
/* 编码与换行已拆分到 ./io/encoding.js。 */

export function switchSidebarPane(id){
  $$('.sb-tab').forEach(b=>b.classList.toggle('active',b.dataset.pane===id));
  $$('.sb-pane').forEach(p=>p.classList.toggle('active',p.id===id));
}
export function fileNew(){
  if(!confirmDiscard())return;
  snapshotBeforeLeave();
  releaseImageUrls();
  State.filename='untitled.md';State.fileHandle=null;State.currentPath='';State.dirHandle=State.workspaceRoot;State.lastSavedMtime=0;State.autosavePaused=false;State.eol='lf';State.encoding='utf-8';loadMarkdown('');markSaved('');focusBlock(editor.firstElementChild,0);refreshFileTreeActive();toast('已新建');
}
export function loadWelcome(){
  if(!confirmDiscard())return;
  snapshotBeforeLeave();
  releaseImageUrls();
  State.filename='untitled.md';State.fileHandle=null;State.currentPath='';State.dirHandle=State.workspaceRoot;State.lastSavedMtime=0;State.autosavePaused=false;State.eol='lf';State.encoding='utf-8';loadMarkdown(restoreExportImages(WELCOME));setWelcomeDoc(true);markSaved('');focusBlock(editor.firstElementChild,0);refreshFileTreeActive();toast('已加载欢迎文档');
}
export function setWelcomeDoc(on){document.body.classList.toggle('welcome-doc',!!on);}
export let fileInput=null;export async function fileOpen(){
  cancelPendingWorkspaceRestore();
  if(!window.showDirectoryPicker){toast('当前浏览器不支持工作区，请使用“打开文件”');return;}
  try{
    const root=await window.showDirectoryPicker({mode:'readwrite'});
    State.workspaceRoot=root;State.dirHandle=root;State.workspaceWritable=true;State.expandedDirs=new Set(['']);
    const recent=await recordRecent('workspace',root,{expanded:[''],currentPath:''});if(recent)lsSet('me-last-workspace',recent.id);
    $('#workspace-name').textContent=root.name;switchSidebarPane('files-pane');await refreshFileTree();
    toast('已打开工作区 '+root.name);
  }catch(e){if(e&&e.name!=='AbortError')toast('打开工作区失败: '+(e.message||e));}
}
/* 延迟创建文件选择器：模块导入时不再触碰 DOM，bootstrap 或首次调用时再挂载。 */
function ensureFileInput(){
  if(fileInput)return fileInput;
  fileInput=document.createElement('input');
  fileInput.type='file';fileInput.accept='.md,.markdown,.txt,text/plain';fileInput.style.display='none';
  document.body.appendChild(fileInput);
  fileInput.addEventListener('change',async()=>{
    const f=fileInput.files[0];if(!f)return;
    try{
      const prevEncoding=State.encoding,prevEol=State.eol;
      let read;
      try{read=await readTextFile(f);}finally{State.encoding=prevEncoding;State.eol=prevEol;}
      snapshotBeforeLeave();
      openInTab({filename:f.name,path:f.name,handle:null,dirHandle:null,md:read.text,encoding:read.encoding,eol:read.eol,lastSavedMtime:0});
      toast('已打开 '+f.name+(read.encoding!=='utf-8'?'（已识别 '+read.encoding.toUpperCase()+' 编码）':'')+'（相对路径图片需用 Chrome/Edge 打开以支持目录选择）',3800);
    }catch(e){toast('读取文件失败: '+(e&&e.message?e.message:e));}
  });
  return fileInput;
}
/* 单文件打开（回退方案，适用于无相对路径图片的文档）。若检测到相对路径图片，
   再次提示选择所在目录（startIn 会自动定位到文件所在目录）。 */
export async function fileOpenFile(){
  cancelPendingWorkspaceRestore();
  if(window.showOpenFilePicker){
    try{
      const [handle]=await window.showOpenFilePicker({types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown','.txt']}}]});
      const file=await handle.getFile();
      if(file.size>50*1024*1024){toast('文件过大（'+(file.size/1024/1024).toFixed(1)+'MB），建议拆分后打开');return;}
      const prevEncoding=State.encoding,prevEol=State.eol;
      let read;
      try{read=await readTextFile(file);}finally{State.encoding=prevEncoding;State.eol=prevEol;}
      snapshotBeforeLeave();
      openInTab({filename:file.name,path:file.name,handle,dirHandle:null,md:read.text,encoding:read.encoding,eol:read.eol,lastSavedMtime:file.lastModified});
      if(/!\[[^\]]*\]\((?!https?:|data:|\/|file:|#)[^)]+\)/.test(read.text)){
        const old=await findRecentHandle('file',handle);
        if(old&&old.dirHandle&&await ensureHandlePermission(old.dirHandle,'read',false))State.dirHandle=old.dirHandle;
        else{
          toast('请选择 Markdown 文件所在目录以加载相对图片',3500);
          try{State.dirHandle=await window.showDirectoryPicker({mode:'readwrite',startIn:handle});State.workspaceWritable=true;}catch(e){State.dirHandle=null;}
        }
        if(State.dirHandle||State.workspaceRoot)resolveRelativeImages();
      }else toast('已打开 '+file.name);
      await recordRecent('file',handle,{path:file.name,dirHandle:State.dirHandle,workspace:false});return;
    }catch(e){if(e&&e.name!=='AbortError')toast('打开失败: '+(e.message||e));return;}
  }
  ensureFileInput();fileInput.value='';fileInput.click();
}
/* 保存前恢复原文件句柄：刷新/会话恢复后 State.fileHandle 可能丢失，但 IndexedDB
   里仍保留最近文件句柄；按文件名/路径找回，避免 Ctrl+S 退化成下载。 */
export async function resolveSaveHandle(){
  if(State.fileHandle)return State.fileHandle;
  if(State.workspaceRoot&&State.currentPath){
    try{
      const parts=String(State.currentPath).split('/').filter(Boolean);
      const name=parts.pop();
      let dir=State.workspaceRoot;
      for(const part of parts)dir=await dir.getDirectoryHandle(part);
      const fh=await dir.getFileHandle(name);
      if(await ensureHandlePermission(fh,'readwrite',true)){State.fileHandle=fh;return fh;}
    }catch(e){/* 路径失效时继续尝试最近文件句柄 */}
  }
  const name=State.filename||'';
  if(!name)return null;
  const records=await recentAll('file');
  for(const rec of records){
    if(!rec.handle)continue;
    if(rec.name!==name&&rec.path!==State.currentPath)continue;
    try{
      if(await ensureHandlePermission(rec.handle,'readwrite',true)){
        State.fileHandle=rec.handle;
        State.lastSavedMtime=0;
        return rec.handle;
      }
    }catch(e){}
  }
  return null;
}
export async function fileSave(saveAs){
  const md=persistedMd();
  // 取号放在选择器之前：并发保存按“发起顺序”判定新旧，而不是按 createWritable 返回顺序。
  let seq=nextSaveSeq(),handle=saveAs?null:await resolveSaveHandle();
  if(window.showSaveFilePicker&&(!handle||saveAs)){
    try{
      handle=await window.showSaveFilePicker({suggestedName:State.filename,types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown','.txt']}}]});
    }catch(e){if(e&&e.name==='AbortError')return;handle=null;}
  }
  if(handle&&handle.createWritable){
    try{
      await withSaveLock(handle, async()=>{
        // 写入前检测外部修改，避免静默覆盖其他编辑器的改动
        if(!saveAs&&State.lastSavedMtime){
          try{
            const before=await handle.getFile();
            if(before.lastModified!==State.lastSavedMtime){
              const same=State.lastSavedMd!=null&&before.text?((await before.text()).replace(/\r\n/g,'\n')===State.lastSavedMd):false;
              if(!same&&!confirm('文件已被其他程序修改，继续保存会覆盖外部改动。\n确定覆盖吗？'))return;
            }
          }catch(e){}
        }
        const writable=await handle.createWritable();
        await writable.write(encodeForSave(md));
        // 新保存已完成时，旧写盘即使晚返回也不能 close 覆盖新内容。
        if(!saveSeqStillCurrent(seq)){try{if(writable.abort)await writable.abort();}catch(e){}return;}
        await writable.close();
        const mtime=(await handle.getFile()).lastModified;
        if(!commitSaveSeq(seq))return;
        State.fileHandle=handle;State.filename=handle.name||State.filename;
        State.lastSavedMtime=mtime;
        State.autosavePaused=false;
        markSavedContent(md);saveDraft();idbDraftClear();
        // 版本快照不阻塞保存关键路径：IDB 写入慢时不延长用户等待，也不影响 dirty 竞态判定
        void snapshotVersion('手动保存',md);
        if(State.encoding==='gb18030')toast('已保存 '+State.filename+'（编码已转为 UTF-8）',3200);
        else toast('已写入 '+State.filename);
        return;
      });
      return;
    }catch(e){
      // 旧保存失败/晚返回时不能回退下载旧内容，交给最新保存处理。
      if(!saveSeqStillCurrent(seq))return;
      toast('无法直接写入原文件，将改为下载保存',3000);
    }
  }
  let name=State.filename;
  if(saveAs&&!window.showSaveFilePicker){const v=prompt('文件名',name);if(v===null)return;name=/\.(md|markdown|txt)$/i.test(v)?v:v+'.md';State.filename=name;}
  if(!commitSaveSeq(seq))return;
  download(name,'text/markdown;charset=utf-8',encodeForSave(md));markSavedContent(md);saveDraft();idbDraftClear();toast('已下载 '+name);
  void snapshotVersion('手动保存',md);
}
export let imgInput=null;
function ensureImgInput(){
  if(imgInput)return imgInput;
  imgInput=document.createElement('input');
  imgInput.type='file';imgInput.accept='image/*';imgInput.style.display='none';
  document.body.appendChild(imgInput);
  imgInput.addEventListener('change',()=>{const f=imgInput.files[0];if(f)readImageInsert(f);});
  return imgInput;
}
/* 由 app-init 在启动阶段调用：文件/图片选择器都是惰性创建的，仍需在首次交互前挂到 body。 */
export function bootstrapFileInputs(){ensureFileInput();ensureImgInput();}
export function pickImage(){ensureImgInput();imgInput.value='';imgInput.click();}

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

/* ---------- 自动保存 ---------- */
