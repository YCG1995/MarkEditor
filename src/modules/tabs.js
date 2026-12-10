/* v2.0 多标签：单编辑器 + 文档模型切换。
   文档正文、撤销栈、光标/滚动、模式、脏标记保存在 Doc；切换时把当前 editor 序列化回 Doc，
   再把目标 Doc 注入同一个 #editor。 */
import { $, $$, State, toast, updateFileStatus, log, warnLog, sourceArea, paper, editor, editorHost, setEditorRoot, lsSet, lsGet, idbDraftGet } from './core.js';
import {
  DocStore, activeDoc, docById, newDoc, addDoc, removeDoc,
  captureDocFields, applyDocFields, nextUntitledName,
} from './doc-model.js';
import { loadMarkdown } from './parser.js';
import { renderPendingMermaidBlocks, isCompactMd, setCompactMode } from './block-build.js';
import { offerCrashRecovery } from './recovery.js';
import { _blockMutations, bindBlockMutations } from './serialize.js';
import { emit } from './events.js';
import {
  History, currentMd, currentViewSnapshot, restoreEditorView, applyFrameSource, historyReset,
} from './history.js';
import { encodeImages } from './commands/image-codec.js';
import { focusBlock } from './caret.js';
import { MAX_EDITOR_ROOTS, selectEvictedRoots } from './editor-root-cache.js';
import { saveDraftForDoc, deferDraftForDoc, draftKeyFor } from './io/drafts.js';
import { copyText } from './line-type.js';

let switching=false;
let rootUseSeq=0;
/* 导出的可编辑 HTML 可能被用户在同一个浏览器里打开；它必须只显示自身正文，
   不能恢复主应用上次的标签会话，也不能在关闭时把导出文档写回主会话。 */
function isExportedDocument(){
  return !!document.querySelector('meta[name="me-exp'+'orted"]')||!!document.getElementById('me-export-doc');
}
let ctxTabId=null;
let tabMenuTrigger=null;
let tabPressTimer=null;
let tabPressTarget=null;
let tabPressX=0;
let tabPressY=0;
let tabSuppressClick=false;

// 非活动大文档的 md 用 UTF-8 字节保存：中文 1MB 字符串在 V8 里约 2MB，20 个标签就是几十 MB。
// 切换回来时再解码，CPU 成本只是一次 TextDecoder，不动 DOM/解析。
const MD_BYTES_MIN=200000;
export function compactDocString(doc){
  if(!doc||typeof doc.md!=='string'||doc.md.length<MD_BYTES_MIN||doc.mdBytes)return;
  const md=doc.md;
  doc.mdBytes=new TextEncoder().encode(md);
  doc.md='';
  if(doc.lastSavedMd===md)doc.lastSavedMd=null;
  if(doc.lastDraftMd===md)doc.lastDraftMd=null;
}
export function expandDocString(doc){
  if(!doc||!doc.mdBytes)return;
  doc.md=new TextDecoder().decode(doc.mdBytes);
  doc.mdBytes=null;
}

function touchEditorRoot(doc){
  if(doc)doc.rootLastUsed=++rootUseSeq;
}

function releaseEditorRoot(doc){
  if(!doc)return;
  const root=doc.editorRoot;
  if(root&&root.parentNode){try{root.remove();}catch(e){}}
  doc.editorRoot=null;
  doc.domCacheSize=0;
}

/* 只淘汰非活动文档的 DOM 根；正文、撤销栈、光标/滚动仍在 Doc 上。 */
function trimEditorRootCache(){
  const evicted=selectEvictedRoots(DocStore.docs,DocStore.activeId,MAX_EDITOR_ROOTS);
  for(const doc of evicted)releaseEditorRoot(doc);
  return evicted.length;
}

export function listTabs(){
  return DocStore.docs.map(d=>({
    id:d.id,filename:d.filename,path:d.currentPath||'',dirty:!!d.dirty,
    active:d.id===DocStore.activeId,
  }));
}

/* 会话只存标签元数据与草稿键，正文由 drafts 按 docId 保存；刷新后逐个恢复。 */
export function saveSession(opts={}){
  if(isExportedDocument())return null;
  const active=activeDoc();
  if(active&&!opts.metaOnly){
    if(!opts.skipActiveMd)active.md=currentMd();
    active.view=currentViewSnapshot(editor.children.length>800);captureDocFields(active);
    if(!opts.skipDraft)saveDraftForDoc(active);
  }
  const data={version:2,activeId:DocStore.activeId,tabs:DocStore.docs.map(d=>({
    id:d.id,filename:d.filename,currentPath:d.currentPath||'',draftKey:draftKeyFor(d),mode:d.mode,
  }))};
  try{lsSet('me-session-v2',JSON.stringify(data));}catch(e){warnLog('保存多标签会话失败:',e);}
  return data;
}

function readDraft(doc,key){
  try{
    const rec=JSON.parse(localStorage.getItem(key||draftKeyFor(doc))||'null');
    return rec&&typeof rec.md==='string'?rec:null;
  }catch(e){return null;}
}

async function recoverIdbDrafts(ids){
  let changed=false;
  for(const id of ids){
    const doc=docById(id);
    if(!doc)continue;
    const local=readDraft(doc);
    const rec=await idbDraftGet(id);
    if(!rec||typeof rec.md!=='string'||!rec.md.trim())continue;
    // localStorage 里可能还有配额失败前写入的旧草稿；IDB 记录更新时才覆盖。
    if(local&&Number(local.ts||0)>=Number(rec.ts||0))continue;
    doc.md=rec.md;
    doc.filename=rec.filename||doc.filename||'untitled.md';
    doc.currentPath=rec.currentPath||doc.currentPath||'';
    doc.dirty=!!rec.dirty;
    doc.lastSavedMd=doc.dirty?null:doc.md;
    doc.lastDraftMd=rec.md;
    doc.editorRoot=null;doc.domCacheSize=0;doc.welcome=false;
    changed=true;
  }
  if(!changed)return false;
  const active=activeDoc();
  if(active&&ids.includes(active.id)&&!State.dirty&&!State.sourceMode){
    applyAndLoad(active);
    historyReset();
  }
  renderTabbar();
  return true;
}

export function restoreTabsFromSession(){
  if(isExportedDocument())return false;
  let data=null;
  try{data=JSON.parse(lsGet('me-session-v2')||'null');}catch(e){return false;}
  if(!data||!Array.isArray(data.tabs)||!data.tabs.length)return false;
  const entries=data.tabs.slice(0,20);
  const docs=[];
  for(const t of entries){
    if(!t||!t.id)continue;
    let doc=docById(t.id);
    if(!doc)doc=newDoc({id:t.id,filename:t.filename||'untitled.md',currentPath:t.currentPath||'',mode:t.mode});
    const rec=readDraft(doc,t.draftKey);
    doc.filename=(rec&&rec.filename)||t.filename||doc.filename||'untitled.md';
    doc.currentPath=(rec&&rec.currentPath)||t.currentPath||doc.currentPath||'';
    doc.md=rec?rec.md:doc.md||'';
    // 恢复草稿后必须丢弃旧 DOM 缓存：同一页面内恢复会话时，旧 editorRoot 仍是
    // 恢复前的内容，attachEditorDom 会把过期 DOM 直接挂回去，正文看起来没有被恢复。
    doc.editorRoot=null;
    doc.domCacheSize=0;
    doc.lastDraftMd=rec?rec.md:null;
    doc.dirty=!!(rec&&rec.dirty);
    doc.lastSavedMd=doc.dirty?null:doc.md;
    doc.mode=(t.mode==='source'?'source':'render');
    doc.view=null;doc.welcome=false;
    doc.history.stack=[];doc.history.idx=-1;
    docs.push(doc);
  }
  if(!docs.length)return false;
  DocStore.docs.length=0;docs.forEach(d=>DocStore.docs.push(d));
  const wanted=docs.find(d=>d.id===data.activeId);
  DocStore.activeId=(wanted||docs[0]).id;
  const target=activeDoc();
  applyAndLoad(target);
  historyReset();
  renderTabbar();
  // localStorage 配额失败时草稿只写进了 IndexedDB；按 docId 异步补读，
  // 避免多标签中非第一个标签的兜底草稿在刷新后静默丢失。
  void recoverIdbDrafts(docs.map(d=>d.id));
  return true;
}

export function captureActiveDoc(){
  const doc=activeDoc();if(!doc)return null;
  const savedGap=typeof State.lastSavedMd==='string'&&State.lastSavedMd!==doc.md;
  if(!State.sourceMode&&!State.dirty&&savedGap&&!State._serDirty){
    // 保存后未再改动：上次保存的全文就是当前内容，直接复用，省掉一次整篇序列化。
    doc.md=State.lastSavedMd;
  }else if(State.sourceMode||State.dirty||!doc.md||State._serDirty||savedGap){
    doc.md=currentMd();
  }
  doc.view=currentViewSnapshot(editor.children.length>800);
  doc.welcome=document.body.classList.contains('welcome-doc');
  // 源码模式编辑只写 textarea，不保证回写了 #editor；切回渲染态时重新建树。
  if(State.sourceMode)doc.editorRoot=null;
  captureDocFields(doc);
  return doc;
}


function syncTabModeButtons(){
  const b=$('#st-source');if(b)b.classList.toggle('on',State.sourceMode);
}

let editorShell=null;
function makeEditorRoot(){
  if(!editorShell)editorShell=editor.cloneNode(false);
  return editorShell.cloneNode(false);
}

function stashEditorDom(doc){
  if(!doc)return;
  if(State.sourceMode){
    doc.editorRoot=null;
    if(editor&&editor.parentNode)editor.remove();
    return;
  }
  doc.editorRoot=editor;
  doc.domCacheSize=editor.children.length;
  touchEditorRoot(doc);
  _blockMutations.disconnect();
  if(editor&&editor.parentNode)editor.remove();
}

function attachEditorDom(doc){
  const root=doc.editorRoot;
  if(!root)return false;
  touchEditorRoot(doc);
  if(editor!==root){
    if(editor&&editor.parentNode)editor.remove();
    setEditorRoot(root);
    if(root.parentNode!==editorHost)editorHost.appendChild(root);
  }
  bindBlockMutations(root);
  root.classList.toggle('perf-large',root.children.length>800);
  emit('load:after-structure');
  emit('load:after',{silent:true});
  const large=root.children.length>800;
  const afterMount=()=>{
    if(editor!==root)return;
    try{root.dispatchEvent(new CustomEvent('me:content-loaded',{bubbles:true}));}catch(e){}
    try{renderPendingMermaidBlocks(root);}catch(e){}
  };
  // 大文档的折叠恢复/补渲染推迟到首屏之后，避免阻塞标签切换。
  if(large)setTimeout(afterMount,0);else afterMount();
  return true;
}

function focusNewDoc(doc){
  if(!doc)return;
  // 只读是上一标签的视图状态；新建空白标签必须回到可编辑，否则用户会看到
  // 光标/键盘都没有反应。旧标签的只读状态不持久化到新文档。
  if(State.view&&State.view.readOnly)State.view.readOnly=false;
  document.body.classList.remove('p0-readonly');
  if(editor){try{editor.contentEditable='true';}catch(e){}}
  if(sourceArea)sourceArea.readOnly=false;
  if(doc.mode==='source'){
    if(sourceArea){sourceArea.focus({preventScroll:true});try{sourceArea.setSelectionRange(0,0);}catch(e){}}
    return;
  }
  const first=editor&&editor.querySelector('.md-block');
  if(first){
    try{focusBlock(first,0);return;}catch(e){}
  }
  if(editor)try{editor.focus({preventScroll:true});}catch(e){}
}

function resetReadOnlyForNewDoc(){
  if(State.view&&State.view.readOnly)State.view.readOnly=false;
  document.body.classList.remove('p0-readonly');
}

function applyAndLoad(doc,opts={}){
  expandDocString(doc);
  applyDocFields(doc);
  // 已缓存的根沿用创建时的投影，避免文档跨过阈值后同一根里混用两种块结构。
  const compact=doc.editorRoot?doc.editorRoot.classList.contains('compact-projection'):isCompactMd(doc.md);
  setCompactMode(compact);
  doc.compact=compact;
  document.body.classList.toggle('welcome-doc',!!doc.welcome);
  if(!attachEditorDom(doc)){
    const root=makeEditorRoot();
    doc.editorRoot=root;
    touchEditorRoot(doc);
    if(editor&&editor.parentNode)editor.remove();
    setEditorRoot(root);
    editorHost.appendChild(root);
    bindBlockMutations(root);
    loadMarkdown(doc.md,true);
    root.classList.toggle('perf-large',root.children.length>800);
  }
  try{editor.classList.toggle('compact-projection',compact);}catch(e){}
  if(doc.mode==='source'){
    const display=encodeImages(doc.md);
    sourceArea.value=display;
    paper.classList.add('source');
    State.sourceMode=true;
    applyFrameSource(Object.assign({},doc.view||{},{md:doc.md,mode:'source'}),{preserveScroll:true});
  }else{
    paper.classList.remove('source');
    State.sourceMode=false;
    restoreEditorView(Object.assign({},doc.view||{},{md:doc.md,mode:'render'}),{fast:!!opts.fastView,preserveScroll:true});
  }
  syncTabModeButtons();
  updateFileStatus();
}

export function switchToDoc(id,opts={}){
  if(!id||id===DocStore.activeId)return true;
  const target=docById(id);if(!target)return false;
  if(switching&&!opts.force)return false;
  switching=true;
  try{
    const current=activeDoc();
    const wasLarge=editor.children.length>800;
    if(current&&current.id!==id){
      const currentDoc=captureActiveDoc();
      // 切换前把当前文档草稿落盘，后台标签不会因为随后 400ms 定时器被清掉而丢内容
      deferDraftForDoc(currentDoc,currentDoc&&currentDoc.md);
      compactDocString(currentDoc);
      stashEditorDom(current);
    }
    clearTimeout(State.autoSaveTimer);clearTimeout(State.savedTimer);
    DocStore.activeId=id;
    applyAndLoad(target,{fastView:wasLarge||(target.domCacheSize||0)>800});
    trimEditorRootCache();
    if(!target.history||target.history.idx<0)historyReset();
    renderTabbar();
    saveSession({metaOnly:true});
    log('切换标签:',target.filename,target.md.length,'字符');
    return true;
  }finally{
    switching=false;
  }
}

export function tabNew(){
  const doc=newDoc({filename:nextUntitledName(),lastSavedMd:''});
  addDoc(doc);
  resetReadOnlyForNewDoc();
  switchToDoc(doc.id);
  focusNewDoc(doc);
  return doc.id;
}

export function tabNext(delta=1){
  const docs=DocStore.docs;if(docs.length<2)return false;
  const i=docs.findIndex(d=>d.id===DocStore.activeId);
  if(i<0)return false;
  const next=docs[(i+(delta>=0?1:-1)+docs.length)%docs.length];
  return switchToDoc(next.id);
}

export function tabClose(id=DocStore.activeId){
  const doc=docById(id);if(!doc)return false;
  if(doc.dirty&&!confirm('“'+(doc.filename||'未命名')+'”有尚未保存到磁盘的修改，确定关闭吗？'))return false;
  const docs=DocStore.docs;
  if(docs.length===1){
    // 始终保留一个编辑区：关闭最后一个标签等价于新建空白文档
    const fresh=newDoc({filename:nextUntitledName(),lastSavedMd:''});
    addDoc(fresh);
    resetReadOnlyForNewDoc();
    switchToDoc(fresh.id);
    removeDoc(doc.id);
    releaseEditorRoot(doc);
    trimEditorRootCache();
    focusNewDoc(fresh);
    if(DocStore.docs.length===1){
      const only=DocStore.docs[0];
      only.filename=nextUntitledName();
      State.filename=only.filename;
      updateFileStatus();
    }
    renderTabbar();
    saveSession();
    return true;
  }
  const index=docs.indexOf(doc);
  if(doc.id===DocStore.activeId){
    const next=docs[index+1]||docs[index-1];
    if(!switchToDoc(next.id))return false;
  }
  removeDoc(doc.id);
  releaseEditorRoot(doc);
  trimEditorRootCache();
  renderTabbar();
  saveSession();
  return true;
}

export function tabCloseActive(){return tabClose(DocStore.activeId);}

/* 打开文件到标签。返回文档；若当前只有一个空白/欢迎页且未修改，则复用该标签，保持 v1 的“打开即进入文档”手感。 */
export function openInTab(opts={}){
  const filename=opts.filename||'untitled.md';
  const path=opts.path||filename;
  const md=opts.md==null?'':String(opts.md);
  const existing=DocStore.docs.find(d=>((path&&d.currentPath===path)||(opts.handle&&d.fileHandle===opts.handle)));
  if(existing){
    if(existing.id!==DocStore.activeId)switchToDoc(existing.id);
    return existing;
  }
  const active=activeDoc();
  const reuse=DocStore.docs.length===1&&active&&!active.dirty&&active.id===DocStore.activeId&&(!active.md.trim()||active.welcome);
  if(reuse){
    active.filename=filename;active.currentPath=path;active.fileHandle=opts.handle||null;
    active.dirHandle=opts.dirHandle||State.workspaceRoot||null;
    active.md=md;active.dirty=false;active.lastSavedMd=md;active.mode='render';active.view=null;active.welcome=false;
    active.eol=opts.eol||'lf';active.encoding=opts.encoding||'utf-8';
    active.lastSavedMtime=opts.lastSavedMtime||0;active.autosavePaused=false;
    active.history.stack=[];active.history.idx=-1;
    applyAndLoad(active);
    if(active.history.idx<0)historyReset();
    renderTabbar();
    saveSession();
    return active;
  }
  const doc=newDoc({
    filename,currentPath:path,fileHandle:opts.handle||null,dirHandle:opts.dirHandle||State.workspaceRoot||null,
    md,dirty:false,lastSavedMd:md,mode:'render',eol:opts.eol||'lf',encoding:opts.encoding||'utf-8',
    lastSavedMtime:opts.lastSavedMtime||0,
  });
  addDoc(doc);
  switchToDoc(doc.id);
  return doc;
}

function hideTabContextMenu(restoreFocus=false){
  const m=$('#tab-ctx-menu');
  if(m)m.classList.remove('show');
  ctxTabId=null;
  if(restoreFocus&&tabMenuTrigger&&document.contains(tabMenuTrigger)){
    try{tabMenuTrigger.focus({preventScroll:true});}catch(e){}
  }
  tabMenuTrigger=null;
}

function tabContextMenuHtml(doc){
  const idx=DocStore.docs.indexOf(doc),n=DocStore.docs.length;
  const item=(act,label,hint='')=>'<div class="ctx-item" role="menuitem" tabindex="-1" data-act="'+act+'"><span class="ctx-ico">'+(
    act==='new'?'＋':act==='close'?'×':act.startsWith('close')?'⊘':'⧉'
  )+'</span><span>'+label+'</span>'+(hint?'<span class="ctx-arrow">'+hint+'</span>':'')+'</div>';
  let html=item('new','新建标签','Ctrl+T')+'<div class="ctx-sep"></div>'+item('close','关闭当前标签','Ctrl+W');
  if(n>1)html+=item('close-others','关闭其他标签');
  if(idx>0)html+=item('close-left','关闭左侧标签');
  if(idx<n-1)html+=item('close-right','关闭右侧标签');
  if(n>1)html+='<div class="ctx-sep"></div>'+item('close-all','关闭全部标签');
  html+='<div class="ctx-sep"></div>'+(doc.currentPath?
    item('copy-path','复制文件路径'):
    item('copy-name','复制文件名'));
  return html;
}

function showTabContextMenu(id,x,y,trigger){
  const doc=docById(id),menu=$('#tab-ctx-menu');
  if(!doc||!menu)return;
  ctxTabId=id;tabMenuTrigger=trigger||null;
  menu.innerHTML=tabContextMenuHtml(doc);
  menu.classList.add('show');
  menu.style.left='0px';menu.style.top='0px';
  const r=menu.getBoundingClientRect();
  menu.style.left=Math.max(8,Math.min(x,window.innerWidth-r.width-8))+'px';
  menu.style.top=Math.max(8,Math.min(y,window.innerHeight-r.height-8))+'px';
  requestAnimationFrame(()=>{const first=$('.ctx-item',menu);if(first)first.focus({preventScroll:true});});
}

function closeTabs(ids){
  const wanted=new Set(ids||[]);
  const docs=DocStore.docs.filter(d=>wanted.has(d.id));
  if(!docs.length)return false;
  const dirty=docs.filter(d=>d.dirty);
  if(dirty.length&&!confirm('有 '+dirty.length+' 个标签尚未保存到磁盘，确定关闭吗？'))return false;
  const activeId=DocStore.activeId;
  const remaining=DocStore.docs.filter(d=>!wanted.has(d.id));
  if(!remaining.length){
    // 始终保留一个编辑区：关闭全部等价于新建一个空白标签。
    const fresh=newDoc({filename:nextUntitledName(),lastSavedMd:''});
    addDoc(fresh);
    DocStore.activeId=fresh.id;
    resetReadOnlyForNewDoc();
    applyAndLoad(fresh);
    if(fresh.history.idx<0)historyReset();
    focusNewDoc(fresh);
  }else if(wanted.has(activeId)){
    const activeIndex=DocStore.docs.findIndex(d=>d.id===activeId);
    let next=null;
    for(let i=activeIndex-1;i>=0;i--){if(!wanted.has(DocStore.docs[i].id)){next=DocStore.docs[i];break;}}
    if(!next)for(let i=activeIndex+1;i<DocStore.docs.length;i++){if(!wanted.has(DocStore.docs[i].id)){next=DocStore.docs[i];break;}}
    if(next)switchToDoc(next.id);
  }
  for(const doc of docs){removeDoc(doc.id);releaseEditorRoot(doc);}
  trimEditorRootCache();
  renderTabbar();
  saveSession();
  return true;
}

function handleTabMenuAction(act){
  const id=ctxTabId,doc=docById(id);
  const idx=doc?DocStore.docs.indexOf(doc):-1;
  hideTabContextMenu();
  if(!doc)return;
  if(act==='new'){tabNew();return;}
  if(act==='close'){tabClose(id);return;}
  if(act==='close-others'){
    closeTabs(DocStore.docs.filter(d=>d.id!==id).map(d=>d.id));return;
  }
  if(act==='close-left'){
    closeTabs(DocStore.docs.slice(0,idx).map(d=>d.id));return;
  }
  if(act==='close-right'){
    closeTabs(DocStore.docs.slice(idx+1).map(d=>d.id));return;
  }
  if(act==='close-all'){
    closeTabs(DocStore.docs.map(d=>d.id));return;
  }
  if(act==='copy-path'||act==='copy-name'){
    const text=act==='copy-path'?(doc.currentPath||doc.filename||''):(doc.filename||'');
    if(!text){toast('没有可复制的路径');return;}
    copyText(text).then(()=>toast(act==='copy-path'?'已复制文件路径':'已复制文件名')).catch(()=>toast('复制失败'));
  }
}

export function renderTabbar(){
  const list=$('#tab-list');if(!list)return;
  const frag=document.createDocumentFragment();
  for(const doc of DocStore.docs){
    const item=document.createElement('div');
    item.className='tab-item'+(doc.id===DocStore.activeId?' active':'')+(doc.dirty?' dirty':'');
    item.dataset.id=doc.id;
    item.setAttribute('role','tab');
    item.setAttribute('aria-selected',doc.id===DocStore.activeId?'true':'false');
    item.tabIndex=doc.id===DocStore.activeId?0:-1;
    item.title=(doc.currentPath||doc.filename||'untitled.md')+(doc.dirty?' · 未保存':'');
    const dot=document.createElement('span');dot.className='tab-dirty';dot.textContent='●';dot.setAttribute('aria-hidden','true');
    const name=document.createElement('span');name.className='tab-name';name.textContent=doc.filename||'untitled.md';
    const close=document.createElement('button');close.className='tab-close';close.type='button';close.title='关闭标签 (Ctrl+W)';close.setAttribute('aria-label','关闭 '+name.textContent);close.textContent='×';
    item.append(dot,name,close);frag.appendChild(item);
  }
  list.innerHTML='';list.appendChild(frag);
  const active=list.querySelector('.tab-item.active');
  if(active&&active.scrollIntoView)requestAnimationFrame(()=>{try{active.scrollIntoView({block:'nearest',inline:'nearest'});}catch(e){}});
}

export function bootstrapTabs(){
  if(!restoreTabsFromSession()){
    const doc=activeDoc();
    if(doc){
      doc.md=currentMd();doc.view=currentViewSnapshot();doc.welcome=document.body.classList.contains('welcome-doc');
      captureDocFields(doc);
    }
  }
  const list=$('#tab-list');
  if(list){
    // 触屏长按标签打开同一套右键菜单；移动 10px 以上视为滚动，取消长按。
    const cancelTabPress=()=>{if(tabPressTimer){clearTimeout(tabPressTimer);tabPressTimer=null;}tabPressTarget=null;};
    list.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse')return;
      const item=e.target.closest('.tab-item');
      if(!item||e.target.closest('.tab-close'))return;
      cancelTabPress();
      tabSuppressClick=false;
      tabPressTarget=item;tabPressX=e.clientX;tabPressY=e.clientY;
      tabPressTimer=setTimeout(()=>{
        tabPressTimer=null;
        if(!tabPressTarget)return;
        tabSuppressClick=true;
        showTabContextMenu(tabPressTarget.dataset.id,tabPressX,tabPressY+16,tabPressTarget);
        setTimeout(()=>{tabSuppressClick=false;},800);
      },480);
    });
    list.addEventListener('pointermove',e=>{
      if(!tabPressTarget)return;
      if(Math.abs(e.clientX-tabPressX)>10||Math.abs(e.clientY-tabPressY)>10)cancelTabPress();
    });
    list.addEventListener('pointerup',cancelTabPress);
    list.addEventListener('pointercancel',cancelTabPress);
    list.addEventListener('pointerleave',cancelTabPress);
    list.addEventListener('click',e=>{
      if(tabSuppressClick){tabSuppressClick=false;e.preventDefault();e.stopPropagation();return;}
      const close=e.target.closest('.tab-close');
      if(close){e.stopPropagation();const item=close.closest('.tab-item');if(item)tabClose(item.dataset.id);return;}
      const item=e.target.closest('.tab-item');if(item)switchToDoc(item.dataset.id);
    });
    list.addEventListener('auxclick',e=>{
      if(e.button!==1)return;
      const item=e.target.closest('.tab-item');if(item){e.preventDefault();tabClose(item.dataset.id);}
    });
    list.addEventListener('contextmenu',e=>{
      const item=e.target.closest('.tab-item');if(!item)return;
      e.preventDefault();e.stopPropagation();
      showTabContextMenu(item.dataset.id,e.clientX,e.clientY,item);
    });
    // WAI-ARIA tabs 键盘模型：左右/Home/End 切换，Enter/Space 激活，Delete 关闭。
    list.addEventListener('keydown',e=>{
      const item=e.target.closest('.tab-item');if(!item)return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'||e.key==='End'){
        e.preventDefault();
        const docs=DocStore.docs;if(docs.length<2)return;
        let i=docs.findIndex(d=>d.id===DocStore.activeId);if(i<0)i=0;
        if(e.key==='Home')i=0;
        else if(e.key==='End')i=docs.length-1;
        else i=(i+(e.key==='ArrowRight'?1:-1)+docs.length)%docs.length;
        const target=docs[i];
        switchToDoc(target.id);
        requestAnimationFrame(()=>{
          const next=$('#tab-list .tab-item[data-id="'+target.id+'"]');
          if(next){next.focus({preventScroll:true});next.scrollIntoView({block:'nearest',inline:'nearest'});}
        });
      }else if(e.key==='Enter'||e.key===' '){
        e.preventDefault();switchToDoc(item.dataset.id);
      }else if(e.key==='Delete'){
        e.preventDefault();tabClose(item.dataset.id);
      }
    });
  }
  const menu=$('#tab-ctx-menu');
  if(menu){
    menu.addEventListener('mousedown',e=>e.preventDefault());
    menu.addEventListener('click',e=>{
      const item=e.target.closest('.ctx-item');if(!item)return;
      e.stopPropagation();handleTabMenuAction(item.dataset.act);
    });
    menu.addEventListener('keydown',e=>{
      const items=$$('.ctx-item',menu);if(!items.length)return;
      const i=items.indexOf(document.activeElement);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        const n=(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
        items[n].focus();
      }else if(e.key==='Escape'){
        e.preventDefault();hideTabContextMenu(true);
      }
    });
  }
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest||!e.target.closest('#tab-ctx-menu'))hideTabContextMenu();
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')hideTabContextMenu(true);
  });
  window.addEventListener('resize',()=>hideTabContextMenu());
  const add=$('#tab-new');if(add)add.addEventListener('click',()=>tabNew());
  document.addEventListener('me:doc-status',()=>{
    const d=activeDoc();
    if(d){d.filename=State.filename;d.currentPath=State.currentPath;d.dirty=State.dirty;d.dirHandle=State.dirHandle;d.fileHandle=State.fileHandle;}
    renderTabbar();
  });
  window.addEventListener('beforeunload',()=>{try{saveSession();}catch(e){}});
  renderTabbar();
  if(!isExportedDocument())offerCrashRecovery();
}

export { DocStore };
