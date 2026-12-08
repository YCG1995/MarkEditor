import { $$, editor, editorHost, State, confirmDiscard, toast, markSaved, isUnresolvedImageWrap, $ } from './core.js';
import { activeBlock, reorderLists, focusBlock, afterImmediate, scheduleMutate, editSource, isTextBlock, getCaret, rerenderBlock } from './caret.js';
import { updateCurrentHistoryView, commitHistory } from './history.js';
import { parseFragment, parseBlockFragment, loadMarkdown } from './parser.js';
import { topBlocks, nodeToMd, ensureTrailingParagraph } from './serialize.js';
import { resolveRelativeImages, releaseImageUrls } from './io/images.js';
import { readTextFile } from './io/encoding.js';
import { snapshotBeforeLeave } from './io/version-snapshots.js';

/* ============================================================
   粘贴与拖放
   ============================================================ */
export function htmlToMarkdown(html){
  const doc=new DOMParser().parseFromString(html,'text/html');
  const walk=(n,depth=0)=>{if(n.nodeType===3)return n.nodeValue;if(n.nodeType!==1)return '';const tag=n.tagName.toLowerCase(),inner=Array.from(n.childNodes).map(c=>walk(c,depth)).join('');
    if(/^h[1-6]$/.test(tag))return '\n'+'#'.repeat(+tag[1])+' '+inner.trim()+'\n';if(tag==='p'||tag==='div')return '\n'+inner.trim()+'\n';if(tag==='br')return '\n';
    if(tag==='strong'||tag==='b')return '**'+inner+'**';if(tag==='em'||tag==='i')return '*'+inner+'*';if(tag==='del'||tag==='s')return '~~'+inner+'~~';if(tag==='code'&&(!n.parentElement||n.parentElement.tagName!=='PRE'))return '`'+inner+'`';
    if(tag==='pre'){const code=n.querySelector('code');const lang=code&&(code.className.match(/(?:^|\s)language-(\S+)(?:\s|$)/)||[])[1]||'';return '\n```'+lang+'\n'+(code?code.textContent:n.textContent).replace(/\n$/,'')+'\n```\n';}
    if(tag==='table'){const rows=$$('tr',n);if(!rows.length)return '';const maxCols=Math.max(...rows.map(r=>$$('th,td',r).length));const cells=r=>$$('th,td',r).map(c=>c.textContent.trim().replace(/\|/g,'\\|').replace(/\n/g,' '));const mdRows=rows.map(r=>{const cs=cells(r);while(cs.length<maxCols)cs.push('');return '| '+cs.join(' | ')+' |';});const sep='| '+Array(maxCols).fill('---').join(' | ')+' |';const isSep=s=>/^\|\s*(?::?-+:?\s*\|)+\s*$/.test(s);if(mdRows.length>=2&&isSep(mdRows[1])){}else{mdRows.splice(1,0,sep);}return '\n'+mdRows.join('\n')+'\n';}
    if(tag==='a')return '['+inner+']('+(n.getAttribute('href')||'')+')';if(tag==='img')return '!['+(n.getAttribute('alt')||'image')+']('+(n.getAttribute('src')||'')+')';if(tag==='blockquote')return '\n'+inner.trim().split('\n').map(x=>'> '+x).join('\n')+'\n';
    if(tag==='li'){const ordered=n.parentElement.tagName==='OL';return '\n'+'  '.repeat(Math.max(0,depth-1))+(ordered?(Array.from(n.parentElement.children).indexOf(n)+1)+'. ':'- ')+inner.trim();}if(tag==='ul'||tag==='ol')return Array.from(n.children).map(c=>walk(c,depth+1)).join('')+'\n';
    return inner;};
  return walk(doc.body).replace(/\n{3,}/g,'\n\n').trim();
}
/* 纯文本多行粘贴：每个换行都当作段落分隔（与粘贴前编辑器行为一致）。
   parseFragment 会保留单换行语义（data-blank=0），这里只对“相邻非空段落”补成 1 个空行；
   原本就有空行（中间已有空段落）的保持原样。 */
function separatePastedParagraphs(frag,before=null){
  let prev=before;
  for(const b of Array.from(frag.children)){
    if(prev&&b.dataset.type==='paragraph'&&prev.dataset.type==='paragraph'&&prev.textContent.trim()&&b.textContent.trim()&&b.dataset.blank==='0')b.dataset.blank='1';
    prev=b;
  }
}
// 粘贴内容的首行如果是块级语法，整段作为新块插入；否则多行纯文本沿用“首行接在当前光标处、
// 余下每行成段”的行为（与 Typora 的连续段落粘贴手感一致）。
function looksLikeBlockPaste(text){
  const first=String(text||'').split('\n')[0].trim();
  return /^\|.*\|$/.test(first)||
    /^#{1,6}\s/.test(first)||
    /^```|^~~~/.test(first)||
    /^\$\$/.test(first)||
    /^>\s?/.test(first)||
    /^([-+*]|\d+[.)])\s/.test(first)||
    /^---+$/.test(first)||
    /^\[TOC\]/i.test(first)||
    /^<[a-z][^>]*>/i.test(first);
}
export function insertTextAtCaret(text){
  let block=activeBlock();
  updateCurrentHistoryView();
  // 无活动块：把文本作为块追加到文档末尾（而不是整篇重载并清空撤销历史）
  if(!block){const frag=(looksLikeBlockPaste(text)?parseBlockFragment:parseFragment)(text.replace(/\r\n?/g,'\n'));separatePastedParagraphs(frag);const first=frag.firstElementChild;editor.appendChild(frag);reorderLists();if(first){const last=topBlocks().pop();if(last)focusBlock(last);}afterImmediate();scheduleMutate();commitHistory('struct');return;}
  if(block.dataset.type==='codeblock'){editSource(text);return;}
  if(!isTextBlock(block))return;
  const lines=text.replace(/\r\n?/g,'\n').split('\n');
  if(lines.length===1){editSource(lines[0]);return;}
  if(looksLikeBlockPaste(text)){
    const c=getCaret(block),src=nodeToMd(block);
    if(c&&c.e>c.s)block=rerenderBlock(block,src.slice(0,c.s)+src.slice(c.e),c.s,c.s)||block;
    const frag=parseBlockFragment(lines.join('\n'));
    separatePastedParagraphs(frag,block);
    const first=frag.firstElementChild;
    if(first&&block.textContent.trim()&&first.dataset.blank==='0'&&first.dataset.type!=='paragraph')first.dataset.blank='1';
    if(src.trim()===''&&!nodeToMd(block).trim()){
      block.replaceWith(frag);
      const first=frag.firstElementChild;
      reorderLists();if(first&&isTextBlock(first))focusBlock(first,0);afterImmediate();scheduleMutate();commitHistory('struct');return;
    }
    let last=block;
    while(frag.firstChild){last.after(frag.firstChild);last=last.nextElementSibling;}
    reorderLists();focusBlock(block,nodeToMd(block).length);scheduleMutate();commitHistory('struct');return;
  }
  // 多行：解析并作为块插入
  const c=getCaret(block),src=nodeToMd(block);
  block=rerenderBlock(block,src.slice(0,c.s)+lines[0],undefined)||block;
  const tail=src.slice(c.e);
  const frag=parseFragment(lines.slice(1).join('\n')+(tail?('\n'+tail):''));
  separatePastedParagraphs(frag,block);
  let last=block;
  while(frag.firstChild){last.after(frag.firstChild);last=last.nextElementSibling;}
  reorderLists();focusBlock(block,nodeToMd(block).length);scheduleMutate();commitHistory('struct');
}
/* ---------- 拖放（整个窗口） ---------- */
export let _dragDepth=0;
/* 将遗留的 FileSystemEntry（来自拖放的 webkitGetAsEntry）包装为类现代句柄，
   使 resolveRelativeImages 能复用同一套 getDirectoryHandle/getFileHandle API。 */
export function wrapDirEntry(dirEntry){
  return {
    kind:'directory', name:dirEntry.name,
    getDirectoryHandle:(n)=>new Promise((res,rej)=>dirEntry.getDirectory(n,{},d=>res(wrapDirEntry(d)),rej)),
    getFileHandle:(n)=>new Promise((res,rej)=>dirEntry.getFile(n,{},f=>res(wrapFileEntry(f)),rej)),
  };
}
export function wrapFileEntry(fileEntry){
  return {kind:'file',name:fileEntry.name,getFile:()=>new Promise((res,rej)=>fileEntry.file(res,rej))};
}
export async function currentDocumentDir(create=false){
  const root=State.workspaceRoot||State.dirHandle;if(!root)return null;
  let dir=root;const parts=State.workspaceRoot?(State.currentPath||'').split('/').filter(Boolean).slice(0,-1):[];
  for(const part of parts)dir=await dir.getDirectoryHandle(part,{create});
  return dir;
}
export function safeAssetName(file){
  const fallback=/^image\//i.test(file.type||'')?'image':'file';
  const raw=(file.name||fallback).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/^\.+/,'').trim()||fallback;
  if(raw.includes('.'))return raw;
  const ext=((file.type||'').split('/')[1]||'').replace('jpeg','jpg').replace(/[^a-z0-9]+/gi,'');
  return raw+(ext?'.'+ext:'');
}
export function documentImageSettings(){const fm=$('.frontmatter',editor),src=fm&&fm.dataset.src||'',copy=(src.match(/^typora-copy-images-to:\s*(.+)$/mi)||[])[1];return Object.assign({},State.settings.image,copy?{mode:'copy',directory:copy.trim().replace(/^['"]|['"]$/g,'')}:{});}
export async function writeAssetFile(file){
  if((!State.workspaceRoot&&!State.dirHandle)||!State.workspaceWritable)return null;
  const cfg=documentImageSettings(),stem=(State.filename||'document').replace(/\.[^.]+$/,''),template=cfg.directory.replace(/\$\{filename\}/g,stem).replace(/^\.\//,'').replace(/\.\.(?:\/|\\)/g,''),parts=template.split(/[\\/]+/).filter(Boolean);let assets=await currentDocumentDir(false);
  for(const part of parts)assets=await assets.getDirectoryHandle(part,{create:true});
  const base=safeAssetName(file),dot=base.lastIndexOf('.'),nameStem=dot>0?base.slice(0,dot):base,ext=dot>0?base.slice(dot):'';let name=base,n=2;
  while(true){try{await assets.getFileHandle(name);name=nameStem+'-'+(n++)+ext;}catch(e){if(e.name==='NotFoundError')break;throw e;}}
  const handle=await assets.getFileHandle(name,{create:true}),writable=await handle.createWritable();await writable.write(file);await writable.close();const rel=parts.concat(encodeURI(name).replace(/#/g,'%23')).join('/');
  if(cfg.path==='absolute'&&State.workspaceRoot){const basePath=(State.currentPath||'').split('/').slice(0,-1);return '/'+basePath.concat(rel).join('/');}return rel;
}
export async function writeImageAsset(file){return writeAssetFile(file);}
export async function readImageInsert(file){
  if(!file)return;const imageSettings=documentImageSettings(),mode=imageSettings.mode;
  if(mode!=='base64'){
    if(mode==='keep')toast('浏览器无法取得本地文件稳定路径，将按复制策略处理',2500);
    try{const path=await writeImageAsset(file);if(path){editSource('!['+safeAssetName(file)+']('+path+')');toast('图片已写入 '+imageSettings.directory);return;}}
    catch(e){toast('无法写入图片目录，改为内嵌图片',2800);}
  }
  if(file.size>8*1024*1024){toast('图片过大且无法写入配置目录，请先保存到可写工作区');return;}
  const r=FileReader?new FileReader():null;if(!r)return;
  r.onload=()=>{const name=(file.name||'image').replace(/[\[\]()]/g,'');editSource('!['+name+']('+r.result+')');toast('图片已以内嵌方式插入');};
  r.onerror=()=>toast('图片读取失败');
  r.readAsDataURL(file);
}
/* 非图片附件：写入 assets 目录并插入 Markdown 链接；没有可写工作区时不伪造本地路径。 */
export async function readAssetInsert(file){
  if(!file)return false;
  if(/^image\//i.test(file.type||''))return readImageInsert(file);
  if((!State.workspaceRoot&&!State.dirHandle)||!State.workspaceWritable){toast('请先打开可写工作区，再拖入附件',3000);return false;}
  try{
    const path=await writeAssetFile(file);
    if(!path){toast('无法写入附件目录',3000);return false;}
    const label=String(file.name||'附件').replace(/[\[\]]/g,'');
    editSource('['+label+']('+path+')');
    toast('附件已写入 '+documentImageSettings().directory);
    return true;
  }catch(e){toast('附件写入失败：'+(e.message||e),3500);return false;}
}
/* 点击空白纸张区域：仅确保存在尾部段落（不自动跳到末尾） */

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_paste() {
editorHost.addEventListener('paste',e=>{
  // 源码模式由 textarea 原生粘贴处理；渲染模式的 paste 监听只负责块内富文本/图片。
  if(State.composing||State.sourceMode)return;
  e.preventDefault();
  const dt=e.clipboardData;
  const file=dt.files&&dt.files[0];
  if(file&&/^image\//.test(file.type)){readImageInsert(file);return;}
  const rich=dt.getData('text/html'),converted=rich&&!e.shiftKey?htmlToMarkdown(rich):'',text=converted||dt.getData('text/plain');
  if(!text)return;
  // 选中文本时粘贴 URL：直接变成 [选中文本](url)，而不是把链接追加到选区后面
  const urlText=text.trim();
  if(/^(?:https?:\/\/|mailto:)\S+$/i.test(urlText)){
    const block=activeBlock();
    if(block&&isTextBlock(block)){
      const c=getCaret(block);
      if(c&&c.e>c.s){
        const src=nodeToMd(block),sel=src.slice(c.s,c.e);
        const ns=src.slice(0,c.s)+'['+sel+']('+urlText+')'+src.slice(c.e);
        const pos=c.s+1+sel.length+2+urlText.length;
        rerenderBlock(block,ns,pos,pos);commitHistory('struct');return;
      }
    }
  }
  insertTextAtCaret(text);
});
document.addEventListener('dragenter',e=>{
  if(e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files')){
    _dragDepth++;$('#drop-overlay').classList.add('show');
  }
});
document.addEventListener('dragleave',()=>{
  _dragDepth=Math.max(0,_dragDepth-1);
  if(_dragDepth===0)$('#drop-overlay').classList.remove('show');
});
document.addEventListener('dragover',e=>{e.preventDefault();});
document.addEventListener('drop',async e=>{
  // 源码模式：交给 textarea 原生拖放，不要抢默认行为。
  if(State.sourceMode)return;
  if(!e.target||!e.target.closest('#editor,#paper-scroll'))return;
  e.preventDefault();_dragDepth=0;$('#drop-overlay').classList.remove('show');
  const dt=e.dataTransfer;
  const hasFiles=!!(dt&&dt.files&&dt.files.length);
  // 文本/URI 拖放：浏览器默认可能打开链接；编辑器内应插入内容而不是导航。
  if(!hasFiles&&dt){
    const text=dt.getData('text/plain')||'';
    const html=dt.getData('text/html')||'';
    const uri=(dt.getData('text/uri-list')||'').split(/\r?\n/).find(x=>x&&!x.startsWith('#'));
    if(uri){
      if(/^data:image\//i.test(uri)||/\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(uri))insertTextAtCaret('![]('+uri+')');
      else insertTextAtCaret(uri);
      return;
    }
    if(html){insertTextAtCaret(htmlToMarkdown(html));return;}
    if(text){insertTextAtCaret(text);return;}
  }
  const items=dt&&dt.items;
  if(items&&items.length&&window.DataTransferItem&&'webkitGetAsEntry' in DataTransferItem.prototype){
    for(const item of Array.from(items)){
      if(item.kind!=='file')continue;
      const entry=item.webkitGetAsEntry();
      if(!entry)continue;
      if(entry.isFile&&/\.(md|markdown|txt)$/i.test(entry.name)){
        if(!confirmDiscard())return;
        // 使用标准 item.getAsFile()（同步、可靠），而非遗留的 entry.file() —
        // 后者在 file:// 页面遇到非 ASCII 路径时常会失败。
        // entry 仅用于 getParent() 解析相对路径图片（失败不影响打开）。
        const file=item.getAsFile();
        if(!file){toast('读取文件失败');return;}
        if(file.size>50*1024*1024){toast('文件过大（'+(file.size/1024/1024).toFixed(1)+'MB），建议拆分后打开');return;}
        let text;
        try{text=(await readTextFile(file)).text;}
        catch(err){toast('读取文件内容失败: '+(err.message||err));return;}
        const hasRel=/!\[[^\]]*\]\((?!https?:|data:|\/|file:|#)[^)]+\)/.test(text);
        // 优先尝试遗留 getParent()（在 http:// 下可用，无需提示）。在 file:// 下
        // 遗留 FileEntry.file() 常以 "Data URL malformed" 失败，此时回退到
        // 现代 showDirectoryPicker 并用 startIn 自动定位文件夹。
        let dirHandle=null;
        try{const parent=await new Promise((res,rej)=>entry.getParent(res,rej));dirHandle=wrapDirEntry(parent);}catch(_){dirHandle=null;}
        let modernHandle=null;
        if(hasRel&&item.getAsFileSystemHandle){try{modernHandle=await item.getAsFileSystemHandle();}catch(_){}}
        snapshotBeforeLeave();
        releaseImageUrls();State.filename=file.name;State.currentPath=file.name;State.fileHandle=null;State.workspaceRoot=null;State.dirHandle=dirHandle;
        try{loadMarkdown(text);markSaved();}
        catch(err){
          const msg=err&&err.message?err.message:String(err);
          if(/Data URL|malformed|exceeded/i.test(msg)){
            toast('打开失败：文件可能包含超大内嵌图片，建议用相对路径引用图片');
          }else{
            toast('解析失败: '+msg);
          }
          return;
        }
        if(hasRel){
          // 给遗留解析器片刻时间，然后检查未解析的图片。
          setTimeout(async()=>{
            const unresolved=$$('.md-img').filter(isUnresolvedImageWrap);
            if(unresolved.length&&window.showDirectoryPicker){
              toast('检测到相对路径图片，请选择图片所在文件夹（已定位到文档同级目录）',3500);
              try{
                const dh=await window.showDirectoryPicker({mode:'read',startIn:modernHandle||undefined});
                State.dirHandle=dh;resolveRelativeImages();
                toast('相对路径图片已加载');
              }catch(e){}
            }
          },400);
        }
        toast(dirHandle?'已拖入 '+file.name+'（相对路径图片已自动加载）':'已拖入 '+file.name);
        return;
      }
      if(entry.isFile){
        const f=item.getAsFile();
        if(f&&/^image\//.test(f.type)){readImageInsert(f);return;}
        if(f&&!/\.(md|markdown|txt)$/i.test(entry.name)){readAssetInsert(f);return;}
      }
    }
  }
  // 回退：仅 File 对象（不支持 webkitGetAsEntry 的浏览器）
  const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(!f)return;
  if(/^image\//.test(f.type)){readImageInsert(f);}
  else if(!/\.(md|markdown|txt)$/i.test(f.name)){readAssetInsert(f);}
  else if(/\.(md|markdown|txt)$/i.test(f.name)){
    if(!confirmDiscard())return;
    if(f.size>50*1024*1024){toast('文件过大（'+(f.size/1024/1024).toFixed(1)+'MB），建议拆分后打开');return;}
    try{
      const {text}=await readTextFile(f);
      snapshotBeforeLeave();
      releaseImageUrls();State.filename=f.name;State.currentPath=f.name;State.fileHandle=null;State.workspaceRoot=null;State.dirHandle=null;
      loadMarkdown(text);markSaved();toast('已打开 '+f.name);
    }catch(err){toast('读取文件失败: '+(err.message||err));}
  }
});
$('#paper-scroll').addEventListener('mousedown',e=>{
  if(e.target.closest('.md-block'))return;
  setTimeout(()=>{ensureTrailingParagraph();},0);
});
}
