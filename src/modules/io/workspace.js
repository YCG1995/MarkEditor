/* 工作区：目录树、文件打开/重命名/删除、工作区索引与相对图片解析。 */
import { State, $, $$, toast, markSaved, escapeHtml, ensureHandlePermission, getRecent, lsGet, recentPut, recordRecent, updateFileStatus, saveSettings } from '../core.js';
import { loadMarkdown } from '../parser.js';
import { copyText } from '../line-type.js';
import { readTextFile } from './encoding.js';
import { resolveRelativeImages } from './images.js';
import { snapshotBeforeLeave } from './version-snapshots.js';
import { openInTab } from '../tabs.js';
import { moveToTrash } from './trash.js';
import { isMarkdownName, workspaceFileKind, workspaceFileIcon } from '../p1e-utils.js';
import { sidebarOrderFor, sortSidebarEntries, moveSidebarEntry, sidebarOrderKey } from '../sidebar-order.js';
import { contextMenuItems, getContextMenuItem } from '../menu-registry.js';
import { DocStore } from '../doc-model.js';
let pendingRestore=null;
let pendingRestoreMode='full';
let pendingRestoreCleanup=null;
let treeDrag=null;
export async function openMdFile(fileHandle,path='',skipConfirm=false){
  cancelPendingWorkspaceRestore();
  let file,read;
  const prevEncoding=State.encoding,prevEol=State.eol;
  try{file=await fileHandle.getFile();if(file.size>50*1024*1024){toast('文件过大（'+(file.size/1024/1024).toFixed(1)+'MB），建议拆分后打开');return false;}read=await readTextFile(file);}
  catch(e){toast('读取文件失败: '+(e.message||e));return false;}
  finally{State.encoding=prevEncoding;State.eol=prevEol;}
  const text=read.text,dirHandle=State.workspaceRoot||State.dirHandle;
  snapshotBeforeLeave();
  openInTab({filename:file.name,path:path||file.name,handle:fileHandle,dirHandle,md:text,encoding:read.encoding,eol:read.eol,lastSavedMtime:file.lastModified});
  refreshFileTreeActive();
  await recordRecent('file',fileHandle,{path:State.currentPath,dirHandle:State.workspaceRoot||State.dirHandle,workspace:!!State.workspaceRoot});
  if(State.workspaceRoot){const id=lsGet('me-last-workspace'),rec=id&&await getRecent(id);if(rec){rec.currentPath=State.currentPath;rec.expanded=Array.from(State.expandedDirs);rec.ts=Date.now();await recentPut(rec);}}
  const hasRel=/!\[[^\]]*\]\((?!https?:|data:|\/|file:|#)[^)]+\)/.test(text);
  toast(hasRel?'已打开 '+file.name+'（正在加载相对路径图片）':'已打开 '+file.name);return true;
}
/* ---------- 文件树右键菜单 ---------- */
export let ctxFileInfo=null;
export async function parentDirHandle(path){
  if(!State.workspaceRoot)return null;
  const parts=String(path||'').split('/').filter(Boolean).slice(0,-1);
  let dir=State.workspaceRoot;
  for(const p of parts){try{dir=await dir.getDirectoryHandle(p);}catch(e){return null;}}
  return dir;
}
export async function openWorkspaceAsset(entry,path){
  try{
    const file=await entry.getFile();
    const url=URL.createObjectURL(file);
    const win=window.open(url,'_blank');
    if(!win)toast('浏览器阻止了新窗口，请允许弹窗后重试');
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('已打开 '+entry.name);
    return true;
  }catch(e){toast('打开文件失败：'+(e.message||e));return false;}
}
export function showFileContextMenu(row,entry,path,kind,x,y){
  $$('#file-tree .tree-row.context-target').forEach(r=>r.classList.remove('context-target'));
  row.classList.add('context-target');
  ctxFileInfo={row,entry,path,kind};
  const menu=$('#file-ctx-menu');
  const items=[];
  const it=(ico,label,act,extra='')=>'<div class="ctx-item" data-act="'+act+'" '+extra+'><span class="ctx-ico">'+ico+'</span><span>'+escapeHtml(label)+'</span></div>';
  const sep='<div class="ctx-sep"></div>';
  if(kind==='file'){
    items.push(it('📄','打开','open'));
    items.push(it('🗔','在新窗口中打开','open-new'));
    items.push(sep);
    items.push(it('✏️','重命名','rename'));
    items.push(it('📋','创建副本','duplicate'));
    items.push(it('🗑','删除','delete','class="ctx-item danger"'));
    items.push(sep);
    items.push(it('🔗','复制文件路径','copy-path'));
    items.push(it('📂','打开文件位置','open-location'));
    items.push(it('↑','上移显示','move-up'));
    items.push(it('↓','下移显示','move-down'));
    items.push(it('ℹ️','属性','properties'));
  }else if(kind==='asset'){
    items.push(it('📄','打开','open'));
    items.push(it('🗔','在新窗口中打开','open-new'));
    items.push(sep);
    items.push(it('✏️','重命名','rename'));
    items.push(it('📋','创建副本','duplicate'));
    items.push(it('🗑','删除','delete','class="ctx-item danger"'));
    items.push(sep);
    items.push(it('🔗','复制文件路径','copy-path'));
    items.push(it('📂','打开文件位置','open-location'));
    items.push(it('↑','上移显示','move-up'));
    items.push(it('↓','下移显示','move-down'));
    items.push(it('ℹ️','属性','properties'));
  }else{
    items.push(it('📁','打开','open'));
    items.push(sep);
    items.push(it('📄','新建文件','new-file'));
    items.push(it('📁','新建文件夹','new-folder'));
    items.push(sep);
    items.push(it('✏️','重命名','rename'));
    items.push(it('🗑','删除','delete','class="ctx-item danger"'));
    items.push(sep);
    items.push(it('🔗','复制路径','copy-path'));
    items.push(it('📂','打开位置','open-location'));
    items.push(it('↑','上移显示','move-up'));
    items.push(it('↓','下移显示','move-down'));
    items.push(it('ℹ️','属性','properties'));
  }
  const extra=contextMenuItems(kind,[]);
  if(extra.length){items.push(sep);extra.forEach(item=>items.push(it(escapeHtml(item.icon||'•'),item.label,'plugin:'+item.id,item.danger?'class="ctx-item danger"':'')));}
  menu.innerHTML=items.join('');
  menu.classList.add('show');
  const mw=menu.offsetWidth||200,mh=menu.offsetHeight||300;
  menu.style.left=Math.min(x,window.innerWidth-mw-4)+'px';
  menu.style.top=Math.min(y,window.innerHeight-mh-4)+'px';
}
export function hideFileContextMenu(){
  $('#file-ctx-menu').classList.remove('show');
  $$('#file-tree .tree-row.context-target').forEach(r=>r.classList.remove('context-target'));
  ctxFileInfo=null;
}
async function ctxOpen({entry,path,kind,row}){
  hideFileContextMenu();
  if(kind==='file')openMdFile(entry,path);
  else if(kind==='asset')openWorkspaceAsset(entry,path);
  else row.click();
}
async function ctxOpenNew({entry}){
  const file=await entry.getFile();const url=URL.createObjectURL(file);
  window.open(url,'_blank');setTimeout(()=>URL.revokeObjectURL(url),60000);
  hideFileContextMenu();
}
async function resolveEntryAt(dir,path,kind){
  const parts=String(path||'').split('/').filter(Boolean);
  if(!parts.length)return null;
  let parent=dir;
  for(let i=0;i<parts.length-1;i++)parent=await parent.getDirectoryHandle(parts[i]);
  const name=parts[parts.length-1];
  return kind==='directory'?parent.getDirectoryHandle(name):parent.getFileHandle(name);
}
async function remapRenamedEntry(path,newName,kind,newHandle){
  const parent=String(path||'').split('/').filter(Boolean).slice(0,-1).join('/');
  const nextPath=parent?parent+'/'+newName:newName;
  const isDir=kind==='directory';
  const remap=(doc)=>{
    const old=String(doc.currentPath||'');
    if(!old)return;
    if(!isDir&&old!==path)return;
    if(isDir&&old!==path&&!old.startsWith(path+'/'))return;
    const suffix=isDir?old.slice(path.length):'';
    doc.currentPath=nextPath+suffix;
    doc.filename=doc.currentPath.split('/').filter(Boolean).pop()||newName;
    if(newHandle){
      if(isDir&&suffix)resolveEntryAt(newHandle,suffix.replace(/^\//,''),'file').then(h=>{doc.fileHandle=h;}).catch(()=>{});
      else if(!isDir)doc.fileHandle=newHandle;
    }
  };
  for(const doc of (DocStore.docs||[]))remap(doc);
  const active=DocStore.docs&&DocStore.docs.find(d=>d.id===DocStore.activeId);
  const oldStatePath=String(State.currentPath||'');
  const activeChanged=!isDir?oldStatePath===path:(oldStatePath===path||oldStatePath.startsWith(path+'/'));
  if(activeChanged){
    const suffix=isDir?oldStatePath.slice(path.length):'';
    State.currentPath=nextPath+suffix;
    State.filename=State.currentPath.split('/').filter(Boolean).pop()||newName;
    if(newHandle){
      if(isDir&&suffix){try{State.fileHandle=await resolveEntryAt(newHandle,suffix.replace(/^\//,''),'file');}catch(e){State.fileHandle=null;}}
      else if(!isDir)State.fileHandle=newHandle;
      State.lastSavedMtime=0;
    }
  }
  if(active){
    // 活动文档可能尚未 capture；显式同步，避免下一次标签切换用旧路径覆盖。
    if(activeChanged){active.currentPath=State.currentPath;active.filename=State.filename;active.fileHandle=State.fileHandle;}
  }
  updateFileStatus();
}
async function ctxRename({entry,path,kind}){
  const oldName=entry.name;
  const newName=prompt('重命名为：',oldName);
  if(!newName||newName===oldName){hideFileContextMenu();return;}
  if(!/^[\w\u4e00-\u9fa5.\- ]+$/.test(newName)||newName.startsWith('.')){toast('文件名包含非法字符');return;}
  if(kind!=='directory'&&!/\.(md|markdown|txt)$/i.test(newName)){toast('仅支持 .md / .markdown / .txt 文件');return;}
  let newHandle=null;
  if(entry.move){try{await entry.move(newName);const dir=await parentDirHandle(path);if(dir)newHandle=kind==='directory'?await dir.getDirectoryHandle(newName):await dir.getFileHandle(newName);}catch(e){newHandle=await renameViaCopy(entry,path,newName,kind);}}
  else newHandle=await renameViaCopy(entry,path,newName,kind);
  await remapRenamedEntry(path,newName,kind,newHandle);
  toast('已重命名为 '+newName);await refreshFileTree();hideFileContextMenu();
}
async function ctxDuplicate({entry,path}){
  const file=await entry.getFile();
  const dir=await parentDirHandle(path);if(!dir){toast('无法定位父目录');return;}
  const dot=entry.name.lastIndexOf('.');
  const base=dot>0?entry.name.slice(0,dot):entry.name;
  const ext=dot>0?entry.name.slice(dot):'';
  let name=base+' 副本'+ext,i=2;
  while(true){try{await dir.getFileHandle(name);name=base+' 副本 ('+i+')'+ext;i++;}catch(e){break;}}
  const fh=await dir.getFileHandle(name,{create:true});const w=await fh.createWritable();await w.write(file);await w.close();
  toast('已创建副本：'+name);await refreshFileTree();hideFileContextMenu();
}
async function ctxDelete({entry,path,kind}){
  const label=kind==='file'?'文件':'文件夹及其中的文件';
  if(!confirm('将'+label+' "'+entry.name+'" 移入回收站？\n可在“文件 → 回收站”中恢复。')){hideFileContextMenu();return;}
  try{
    await moveToTrash(entry,path,kind);
  }catch(e){toast('移入回收站失败：'+(e.message||e));hideFileContextMenu();return;}
  try{
    if(kind==='file')await entry.remove();
    else await entry.remove({recursive:true});
  }catch(e){toast('删除失败（回收站已保留副本）：'+(e.message||e));hideFileContextMenu();return;}
  if(kind==='file'&&State.currentPath===path){State.currentPath='';State.filename='untitled.md';State.fileHandle=null;loadMarkdown('');markSaved('');}
  else if(kind==='directory'&&String(State.currentPath||'').startsWith(path+'/')){State.currentPath='';State.filename='untitled.md';State.fileHandle=null;loadMarkdown('');markSaved('');}
  toast('已移入回收站：'+entry.name);await refreshFileTree();hideFileContextMenu();
}
async function ctxCreateEntry({entry,path},isFolder){
  const label=isFolder?'文件夹名':'文件名（含扩展名）';
  const def=isFolder?'新建文件夹':'untitled.md';
  const name=prompt(label+'：',def);
  if(!name){hideFileContextMenu();return;}
  if(!/^[\w\u4e00-\u9fa5.\- ]+$/.test(name)||name.startsWith('.')){toast('名称包含非法字符');return;}
  if(!isFolder&&!/\.(md|markdown|txt)$/i.test(name)){toast('仅支持 .md / .markdown / .txt 文件');return;}
  try{
    if(isFolder)await entry.getDirectoryHandle(name,{create:true});
    else{const fh=await entry.getFileHandle(name,{create:true});const w=await fh.createWritable();await w.write('');await w.close();}
    State.expandedDirs.add(path);
    toast('已创建 '+name);await refreshFileTree();
  }catch(e){toast('创建失败：'+(e.message||e));}
  hideFileContextMenu();
}
async function ctxCopyPath({path}){
  const full=State.workspaceRoot?(State.workspaceRoot.name+'/'+path):path;
  try{await copyText(full);toast('已复制路径：'+full);}catch(e){toast('复制失败：'+(e.message||e));}
  hideFileContextMenu();
}
async function ctxOpenLocation({path}){
  const parent=path.split('/').filter(Boolean).slice(0,-1).join('/');
  const full=State.workspaceRoot?(State.workspaceRoot.name+(parent?'/'+parent:'')):(parent||'/');
  try{await copyText(full);toast('已复制所在目录路径：'+full+'（浏览器无法直接打开资源管理器）');}catch(e){toast(full);}
  hideFileContextMenu();
}
async function ctxProperties({entry,path,kind}){
  let info='名称：'+entry.name+'\n类型：'+(kind==='file'?'Markdown 文件':kind==='asset'?'资源文件':'文件夹')+'\n路径：'+(State.workspaceRoot?State.workspaceRoot.name+'/':'')+path;
  if(kind==='file'||kind==='asset'){try{const f=await entry.getFile();info+='\n大小：'+(f.size<1024?f.size+' B':(f.size/1024).toFixed(1)+' KB')+'\n修改时间：'+new Date(f.lastModified).toLocaleString();}catch(e){}}
  else{let count=0;try{for await(const e of entry.values())count++;}catch(err){}info+='\n项目数：'+count;}
  alert(info);hideFileContextMenu();
}
async function ctxMoveEntry({path,kind},dir){
  hideFileContextMenu();
  const parent=sidebarParent(path);
  const rows=$$('#file-tree .tree-row').filter(row=>sidebarParent(row.dataset.path)===parent&&(row.dataset.kind===kind||(kind==='file'&&row.dataset.kind==='markdown')));
  const names=rows.map(row=>row.dataset.path.split('/').pop());
  const source=String(path||'').split('/').pop();
  const index=names.indexOf(source);
  const target=names[index+dir];
  if(index<0||!target){toast(dir<0?'已经是第一个':'已经是最后一个');return;}
  const next=moveSidebarEntry(names,names,source,target,dir>0);
  saveTreeOrder(parent,next);
  await refreshFileTree();
  toast(dir<0?'已上移显示顺序':'已下移显示顺序');
}
const FILE_CTX_ACTIONS={
  open:ctxOpen,
  'open-new':ctxOpenNew,
  rename:ctxRename,
  duplicate:ctxDuplicate,
  delete:ctxDelete,
  'new-file':info=>ctxCreateEntry(info,false),
  'new-folder':info=>ctxCreateEntry(info,true),
  'copy-path':ctxCopyPath,
  'open-location':ctxOpenLocation,
  'move-up':info=>ctxMoveEntry(info,-1),
  'move-down':info=>ctxMoveEntry(info,1),
  properties:ctxProperties,
};
export async function fileCtxAction(act){
  const info=ctxFileInfo;if(!info)return;
  if(String(act||'').startsWith('plugin:')){
    const item=getContextMenuItem(String(act).slice(7));
    if(!item||!item.run)return;
    try{await item.run(info);hideFileContextMenu();}
    catch(e){toast('插件操作失败：'+(e.message||e));hideFileContextMenu();}
    return;
  }
  const handler=FILE_CTX_ACTIONS[act];if(!handler)return;
  try{await handler(info);}
  catch(e){toast('操作失败：'+(e.message||e));hideFileContextMenu();}
}async function copyDirectoryContents(source,target){
  for await(const child of source.values()){
    if(child.kind==='file'){
      const f=await child.getFile();
      const nfh=await target.getFileHandle(child.name,{create:true});
      const w=await nfh.createWritable();await w.write(f);await w.close();
    }else{
      const nd=await target.getDirectoryHandle(child.name,{create:true});
      await copyDirectoryContents(child,nd);
    }
  }
}
export async function renameViaCopy(entry,path,newName,kind){
  const dir=await parentDirHandle(path);if(!dir)throw new Error('无法定位父目录');
  if(kind!=='directory'){
    const file=await entry.getFile();
    const fh=await dir.getFileHandle(newName,{create:true});const w=await fh.createWritable();await w.write(file);await w.close();
    await entry.remove();
    return fh;
  }
  const nd=await dir.getDirectoryHandle(newName,{create:true});
  await copyDirectoryContents(entry,nd);
  await entry.remove({recursive:true});
  return nd;
}
function sidebarParent(path){return String(path||'').split('/').slice(0,-1).join('/');}
function saveTreeOrder(parent,names){
  if(!State.settings.sidebar)State.settings.sidebar={allFiles:false};
  if(!State.settings.sidebar.order||typeof State.settings.sidebar.order!=='object')State.settings.sidebar.order={};
  const rootName=State.workspaceRoot?.name||State.dirHandle?.name||'workspace';
  State.settings.sidebar.order[sidebarOrderKey(rootName,parent)]=names;
  saveSettings();
}
function clearTreeDrag(){
  $$('#file-tree .tree-row.dragging,#file-tree .tree-row.drop-target,#file-tree .tree-row.drop-after').forEach(row=>row.classList.remove('dragging','drop-target','drop-after'));
  treeDrag=null;
}
function attachTreeDrag(row,entry,path,kind,siblingNames){
  row.draggable=true;
  row.addEventListener('dragstart',e=>{
    if(kind==='directory'&&$('.tree-caret',row)?.contains(e.target)){e.preventDefault();return;}
    treeDrag={path,kind,name:entry.name,parent:sidebarParent(path),names:siblingNames.slice()};
    row.classList.add('dragging');
    try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',path);}catch(err){}
  });
  row.addEventListener('dragend',()=>clearTreeDrag());
  row.addEventListener('dragover',e=>{
    if(!treeDrag||treeDrag.path===path)return;
    if(treeDrag.parent!==sidebarParent(path)||treeDrag.kind!==kind)return;
    e.preventDefault();
    try{e.dataTransfer.dropEffect='move';}catch(err){}
    const rect=row.getBoundingClientRect();
    const after=e.clientY>rect.top+rect.height/2;
    $$('#file-tree .tree-row.drop-target').forEach(r=>{if(r!==row)r.classList.remove('drop-target','drop-after');});
    row.classList.add('drop-target');
    row.classList.toggle('drop-after',after);
  });
  row.addEventListener('dragleave',e=>{
    if(e.relatedTarget&&row.contains(e.relatedTarget))return;
    row.classList.remove('drop-target','drop-after');
  });
  row.addEventListener('drop',async e=>{
    if(!treeDrag||treeDrag.path===path)return;
    if(treeDrag.parent!==sidebarParent(path)||treeDrag.kind!==kind)return;
    e.preventDefault();e.stopPropagation();
    const rect=row.getBoundingClientRect();
    const after=e.clientY>rect.top+rect.height/2;
    const next=moveSidebarEntry(treeDrag.names,siblingNames,treeDrag.name,entry.name,after);
    const parent=treeDrag.parent;
    clearTreeDrag();
    saveTreeOrder(parent,next);
    await refreshFileTree();
    toast('已调整显示顺序');
  });
}
export async function listDirectory(handle,path,host,depth){
  host.innerHTML='';const entries=[];
  const allFiles=!!(State.settings&&State.settings.sidebar&&State.settings.sidebar.allFiles);
  try{for await(const entry of handle.values())if(entry.kind==='directory'||allFiles||isMarkdownName(entry.name))entries.push(entry);}
  catch(e){host.innerHTML='<div class="file-empty">无法读取目录：'+escapeHtml(e.message||e)+'</div>';return;}
  const rootName=State.workspaceRoot?.name||State.dirHandle?.name||'workspace';
  const order=sidebarOrderFor(State.settings,rootName,path);
  const sorted=sortSidebarEntries(entries,order);
  const siblingNames=sorted.map(e=>e.name);
  for(const entry of sorted){
    const childPath=path?path+'/'+entry.name:entry.name;
    const kind=entry.kind==='directory'?'directory':workspaceFileKind(entry.name);
    const isMd=kind==='markdown';
    const node=document.createElement('div');node.className='tree-node';
    const row=document.createElement('div');row.className='tree-row '+(kind==='directory'?'dir':isMd?'file':'asset');row.style.paddingLeft=(7+depth*14)+'px';row.dataset.path=childPath;row.dataset.kind=kind;
    row.innerHTML='<span class="tree-caret">'+(kind==='directory'?'▸':'')+'</span><span class="tree-icon">'+workspaceFileIcon(kind)+'</span><span class="tree-name">'+escapeHtml(entry.name)+'</span>';
    node.appendChild(row);host.appendChild(node);
    attachTreeDrag(row,entry,childPath,kind,siblingNames);
    if(kind==='directory'){
      const children=document.createElement('div');children.className='tree-children';node.appendChild(children);
      row.addEventListener('click',async()=>{const open=node.classList.toggle('open');$('.tree-caret',row).textContent=open?'▾':'▸';if(open){State.expandedDirs.add(childPath);await listDirectory(entry,childPath,children,depth+1);}else State.expandedDirs.delete(childPath);saveWorkspaceState();});
      row.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showFileContextMenu(row,entry,childPath,'directory',e.clientX,e.clientY);});
      if(State.expandedDirs.has(childPath)){node.classList.add('open');$('.tree-caret',row).textContent='▾';await listDirectory(entry,childPath,children,depth+1);}
    }else if(isMd){row.addEventListener('click',()=>openMdFile(entry,childPath));
      row.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showFileContextMenu(row,entry,childPath,'file',e.clientX,e.clientY);});}
    else{row.addEventListener('click',()=>openWorkspaceAsset(entry,childPath));
      row.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showFileContextMenu(row,entry,childPath,'asset',e.clientX,e.clientY);});}
  }
  if(!entries.length)host.innerHTML='<div class="file-empty">'+(allFiles?'此目录没有文件。':'此目录没有 Markdown 文件。')+'</div>';
}
export const WORKSPACE_FILE_LIMIT=2000;
export async function collectWorkspaceFiles(dir=State.workspaceRoot,path='',out=[]){
  if(!dir)return out;
  if(out.length>=WORKSPACE_FILE_LIMIT){State.workspaceIndexTruncated=true;return out;}
  const entries=[];try{for await(const entry of dir.values())entries.push(entry);}catch(e){return out;}
  entries.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  for(const entry of entries){
    if(out.length>=WORKSPACE_FILE_LIMIT){State.workspaceIndexTruncated=true;break;}
    const p=path?path+'/'+entry.name:entry.name;
    if(entry.kind==='directory')await collectWorkspaceFiles(entry,p,out);
    else if(/\.(md|markdown|txt)$/i.test(entry.name))out.push({path:p,name:entry.name,handle:entry});
  }
  return out;
}
export async function refreshWorkspaceIndex(){
  State.workspaceIndexTruncated=false;
  State.workspaceFiles=await collectWorkspaceFiles();
  if(State.workspaceIndexTruncated){
    toast('工作区文件超过 '+WORKSPACE_FILE_LIMIT+' 个，搜索/索引仅覆盖前 '+WORKSPACE_FILE_LIMIT+' 个 Markdown 文件；文件树仍可浏览，建议缩小工作区或使用快速打开',6500);
  }
  return State.workspaceFiles;
}
export async function refreshFileTree(){
  const tree=$('#file-tree');if(!State.workspaceRoot){tree.innerHTML='<div class="file-empty">打开文件夹后可在这里浏览 Markdown 文件。</div>';State.workspaceFiles=[];return;}
  await listDirectory(State.workspaceRoot,'',tree,0);refreshFileTreeActive();refreshWorkspaceIndex();
}
export function refreshFileTreeActive(){
  $$('#file-tree .tree-row.file').forEach(row=>{const active=!!State.currentPath&&row.dataset.path===State.currentPath;row.classList.toggle('active',active);row.classList.toggle('dirty',active&&State.dirty);});
}
export async function saveWorkspaceState(){const id=lsGet('me-last-workspace'),rec=id&&await getRecent(id);if(rec){rec.currentPath=State.currentPath;rec.expanded=Array.from(State.expandedDirs);rec.ts=Date.now();await recentPut(rec);}}
function workspaceNameEl(){return $('#workspace-name');}
function setWorkspaceName(text,title=''){
  const el=workspaceNameEl();if(!el)return;
  el.textContent=text;el.title=title;
}
function clearPendingRestoreUi(){
  const el=workspaceNameEl();if(!el)return;
  el.classList.remove('needs-auth');
  el.removeAttribute('role');
  el.removeAttribute('tabindex');
  el.onclick=null;el.onkeydown=null;
}
function stopPendingRestore(){
  if(pendingRestoreCleanup){pendingRestoreCleanup();pendingRestoreCleanup=null;}
  pendingRestore=null;pendingRestoreMode='full';clearPendingRestoreUi();
}
export function cancelPendingWorkspaceRestore(){
  const had=!!pendingRestore;stopPendingRestore();
  if(had&&!State.workspaceRoot)setWorkspaceName('未打开工作区','');
}
async function applyWorkspaceRecord(rec,writable){
  State.workspaceRoot=rec.handle;State.dirHandle=rec.handle;State.workspaceWritable=!!writable;
  State.expandedDirs=new Set(rec.expanded||['']);
  if(!State.currentPath)State.currentPath=rec.currentPath||'';
  setWorkspaceName(rec.name,'');clearPendingRestoreUi();
  await refreshFileTree();
  if(State.currentPath)resolveRelativeImages();
}
async function tryPendingWorkspaceRestore(){
  if(!pendingRestore)return false;
  const rec=pendingRestore,mode=pendingRestoreMode;
  stopPendingRestore();
  const granted=await ensureHandlePermission(rec.handle,'readwrite',true);
  if(mode==='full'){
    if(!granted){
      toast('未获得工作区访问权限');
      if(!State.workspaceRoot)setWorkspaceName('未打开工作区','');
      return false;
    }
    await applyWorkspaceRecord(rec,true);
    toast('已恢复工作区 '+rec.name);
    return true;
  }
  if(granted){State.workspaceWritable=true;toast('已获得工作区写入权限');}
  else toast('未获得写入权限，工作区保持只读');
  return granted;
}
function queuePendingWorkspaceRestore(rec,mode='full'){
  pendingRestore=rec;pendingRestoreMode=mode;
  if(pendingRestoreCleanup){pendingRestoreCleanup();pendingRestoreCleanup=null;}
  const el=workspaceNameEl();
  if(el){
    el.classList.add('needs-auth');
    el.setAttribute('role','button');
    el.tabIndex=0;
    el.title=mode==='full'?'上次工作区需要重新授权，点击恢复':'当前工作区为只读，点击授权写入';
    el.onclick=()=>{void tryPendingWorkspaceRestore();};
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();void tryPendingWorkspaceRestore();}};
    if(mode==='full')el.textContent=rec.name+'（待授权）';
  }
  toast(mode==='full'
    ?'上次工作区「'+rec.name+'」需要重新授权，点击编辑区或左侧工作区名称恢复'
    :'工作区「'+rec.name+'」已恢复为只读，点击编辑区或左侧工作区名称授权写入',8000);
  const onPointer=e=>{
    if(e.button!==0)return;
    const target=e.target instanceof Element?e.target:null;
    if(!target||!target.closest('#editor,#paper-scroll'))return;
    void tryPendingWorkspaceRestore();
  };
  document.addEventListener('pointerdown',onPointer,true);
  pendingRestoreCleanup=()=>document.removeEventListener('pointerdown',onPointer,true);
}
export async function restoreWorkspaceRecord(rec,opts={}){
  if(!rec||!rec.handle)return false;
  const canRead=await ensureHandlePermission(rec.handle,'read',false);
  if(!canRead){
    // 启动时先尝试主动 requestPermission；浏览器若因缺少用户手势拒绝，转为首次点击恢复。
    if(opts.autoAsk&&await ensureHandlePermission(rec.handle,'readwrite',true)){
      await applyWorkspaceRecord(rec,true);return true;
    }
    queuePendingWorkspaceRestore(rec,'full');return false;
  }
  let writable=await ensureHandlePermission(rec.handle,'readwrite',false);
  if(!writable&&opts.autoAsk&&await ensureHandlePermission(rec.handle,'readwrite',true))writable=true;
  await applyWorkspaceRecord(rec,writable);
  if(!writable)queuePendingWorkspaceRestore(rec,'write');
  return true;
}
export async function restoreLastWorkspace(){
  const id=lsGet('me-last-workspace');if(!id)return false;
  const rec=await getRecent(id);if(!rec)return false;
  return restoreWorkspaceRecord(rec,{autoAsk:true});
}

