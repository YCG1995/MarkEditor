/* io/file-open.js — 新建、欢迎文档、工作区/单文件打开与惰性文件选择器。 */
import { confirmDiscard, markSaved, editor, toast, recordRecent, lsSet, $, $$, State, ensureHandlePermission, findRecentHandle } from '../core.js';
import { loadMarkdown } from '../parser.js';
import { focusBlock } from '../caret.js';
import { readTextFile } from './encoding.js';
import { cancelPendingWorkspaceRestore, refreshFileTree, refreshFileTreeActive } from './workspace.js';
import { releaseImageUrls, resolveRelativeImages } from './images.js';
import { snapshotBeforeLeave } from './version-snapshots.js';
import { openInTab } from '../tabs.js';
import { WELCOME } from '../welcome.js';
import { restoreExportImages } from './file-export.js';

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
export function ensureFileInput(){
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