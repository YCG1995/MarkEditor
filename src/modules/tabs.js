/* v2.0 多标签：单编辑器 + 文档模型切换。
   文档正文、撤销栈、光标/滚动、模式、脏标记保存在 Doc；切换时把当前 editor 序列化回 Doc，
   再把目标 Doc 注入同一个 #editor。 */
import { $, $$, State, toast, updateFileStatus, log, warnLog, sourceArea, paper, editor, lsSet, lsGet } from './core.js';
import {
  DocStore, activeDoc, docById, newDoc, addDoc, removeDoc,
  captureDocFields, applyDocFields, nextUntitledName,
} from './doc-model.js';
import { loadMarkdown } from './parser.js';
import { renderPendingMermaidBlocks } from './block-build.js';
import { _blockMutations } from './serialize.js';
import { emit } from './events.js';
import {
  History, currentMd, currentViewSnapshot, restoreEditorView, applyFrameSource, historyReset,
} from './history.js';
import { encodeImages } from './commands/image-codec.js';
import { saveDraftNow, saveDraftForDoc, draftKeyFor } from './io/drafts.js';

let switching=false;

export function listTabs(){
  return DocStore.docs.map(d=>({
    id:d.id,filename:d.filename,path:d.currentPath||'',dirty:!!d.dirty,
    active:d.id===DocStore.activeId,
  }));
}

/* 会话只存标签元数据与草稿键，正文由 drafts 按 docId 保存；刷新后逐个恢复。 */
export function saveSession(){
  const active=activeDoc();
  if(active){active.md=currentMd();active.view=currentViewSnapshot(editor.children.length>800);captureDocFields(active);saveDraftForDoc(active);}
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

export function restoreTabsFromSession(){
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
  return true;
}

export function captureActiveDoc(){
  const doc=activeDoc();if(!doc)return null;
  doc.md=currentMd();
  doc.view=currentViewSnapshot(true);
  doc.welcome=document.body.classList.contains('welcome-doc');
  // 源码模式编辑只写 textarea，不保证回写了 #editor，DOM 缓存必然过期。
  if(State.sourceMode)doc.domCache=null;
  captureDocFields(doc);
  return doc;
}


function syncTabModeButtons(){
  const b=$('#st-source');if(b)b.classList.toggle('on',State.sourceMode);
}

function stashEditorDom(doc){
  if(!doc||State.sourceMode)return;
  const count=editor.children.length;
  const frag=document.createDocumentFragment();
  while(editor.firstChild)frag.appendChild(editor.firstChild);
  doc.domCache=frag;
  doc.domCacheSize=count;
  _blockMutations.takeRecords();
}

function attachEditorDom(doc){
  const frag=doc.domCache;
  if(!frag)return false;
  editor.classList.toggle('perf-large',frag.childElementCount>800);
  editor.replaceChildren(frag);
  doc.domCache=null;
  _blockMutations.takeRecords();
  emit('load:after-structure');
  emit('load:after',{silent:true});
  try{editor.dispatchEvent(new CustomEvent('me:content-loaded'));}catch(e){}
  // 首次渲染在切换瞬间被移出 DOM 时，异步结果会被丢弃；重挂后补渲染。
  try{renderPendingMermaidBlocks(editor);}catch(e){}
  return true;
}

function applyAndLoad(doc,opts={}){
  applyDocFields(doc);
  document.body.classList.toggle('welcome-doc',!!doc.welcome);
  if(!attachEditorDom(doc)){loadMarkdown(doc.md,true);editor.classList.toggle('perf-large',editor.children.length>800);}
  if(doc.mode==='source'){
    const display=encodeImages(doc.md);
    sourceArea.value=display;
    paper.classList.add('source');
    State.sourceMode=true;
    applyFrameSource(Object.assign({},doc.view||{},{md:doc.md,mode:'source'}));
  }else{
    paper.classList.remove('source');
    State.sourceMode=false;
    restoreEditorView(Object.assign({},doc.view||{},{md:doc.md,mode:'render'}),{fast:!!opts.fastView});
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
      captureActiveDoc();
      // 切换前把当前文档草稿落盘，后台标签不会因为随后 400ms 定时器被清掉而丢内容
      try{saveDraftNow();}catch(e){warnLog('切换标签前保存草稿失败:',e);}
      stashEditorDom(current);
    }
    clearTimeout(State.autoSaveTimer);clearTimeout(State.savedTimer);
    DocStore.activeId=id;
    applyAndLoad(target,{fastView:wasLarge||(target.domCacheSize||0)>800});
    if(!target.history||target.history.idx<0)historyReset();
    renderTabbar();
    saveSession();
    log('切换标签:',target.filename,target.md.length,'字符');
    return true;
  }finally{
    switching=false;
  }
}

export function tabNew(){
  const doc=newDoc({filename:nextUntitledName(),lastSavedMd:''});
  addDoc(doc);
  switchToDoc(doc.id);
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
    switchToDoc(fresh.id);
    removeDoc(doc.id);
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

export function renderTabbar(){
  const list=$('#tab-list');if(!list)return;
  const frag=document.createDocumentFragment();
  for(const doc of DocStore.docs){
    const item=document.createElement('div');
    item.className='tab-item'+(doc.id===DocStore.activeId?' active':'')+(doc.dirty?' dirty':'');
    item.dataset.id=doc.id;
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
    list.addEventListener('click',e=>{
      const close=e.target.closest('.tab-close');
      if(close){e.stopPropagation();const item=close.closest('.tab-item');if(item)tabClose(item.dataset.id);return;}
      const item=e.target.closest('.tab-item');if(item)switchToDoc(item.dataset.id);
    });
    list.addEventListener('auxclick',e=>{
      if(e.button!==1)return;
      const item=e.target.closest('.tab-item');if(item){e.preventDefault();tabClose(item.dataset.id);}
    });
  }
  const add=$('#tab-new');if(add)add.addEventListener('click',()=>tabNew());
  document.addEventListener('me:doc-status',()=>{
    const d=activeDoc();
    if(d){d.filename=State.filename;d.currentPath=State.currentPath;d.dirty=State.dirty;d.dirHandle=State.dirHandle;d.fileHandle=State.fileHandle;}
    renderTabbar();
  });
  window.addEventListener('beforeunload',()=>{try{saveSession();}catch(e){}});
  renderTabbar();
}

export { DocStore };

