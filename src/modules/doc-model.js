/* v2.0 文档模型：每个标签一份文档态，State 仍然承载“当前活动文档”的运行时字段。
   切换标签时把 State 中属于文档的字段捕获到 Doc，再把目标 Doc 的字段写回 State；
   这样现有模块无需一次性改写，M1 可以保持单标签行为完全不变。 */
import { State } from './core.js';

export const DOC_FIELDS=[
  'filename','currentPath','fileHandle','dirHandle',
  'dirty','rev','lastSavedMd',
  'eol','encoding','lastSavedMtime','autosavePaused','lastAutoSaveAt','draftErrorShown',
  '_serCache','_serDirty','_astSource','_astExport','_astEngine','referenceDefinitions',
  'imageUrls','imageUrlCache',
];

export const DocStore={docs:[],activeId:null,seq:0};

function emptyHistory(){
  return {stack:[],idx:-1,locked:false,undoKeyHandled:false};
}

export function newDoc(init={}){
  const id=init.id||('doc-'+(++DocStore.seq));
  const n=Number(String(id).replace(/^doc-/,''))||DocStore.seq;
  if(n>DocStore.seq)DocStore.seq=n;
  const doc={
    id,
    filename:init.filename||'untitled.md',
    currentPath:init.currentPath||'',
    fileHandle:init.fileHandle||null,
    dirHandle:init.dirHandle||null,
    md:init.md==null?'':String(init.md),
    dirty:!!init.dirty,
    lastDraftMd:Object.prototype.hasOwnProperty.call(init,'lastDraftMd')?init.lastDraftMd:null,
    rev:init.rev||0,
    lastSavedMd:Object.prototype.hasOwnProperty.call(init,'lastSavedMd')?init.lastSavedMd:null,
    mode:init.mode==='source'?'source':'render',
    view:init.view||null,
    editorRoot:init.editorRoot||null,
    domCacheSize:init.domCacheSize||0,
    rootLastUsed:init.rootLastUsed||0,
    history:init.history||emptyHistory(),
    draftKey:init.draftKey||('me-draft:'+id),
    lastSavedAt:init.lastSavedAt||0,
    lastSnapshotAt:init.lastSnapshotAt||0,
    eol:init.eol||'lf',
    encoding:init.encoding||'utf-8',
    lastSavedMtime:init.lastSavedMtime||0,
    autosavePaused:!!init.autosavePaused,
    lastAutoSaveAt:init.lastAutoSaveAt||0,
    draftErrorShown:!!init.draftErrorShown,
    _serCache:init._serCache==null?null:init._serCache,
    _serDirty:init._serDirty!==false,
    _astSource:init._astSource==null?null:init._astSource,
    _astExport:!!init._astExport,
    _astEngine:!!init._astEngine,
    referenceDefinitions:Array.isArray(init.referenceDefinitions)?init.referenceDefinitions:[],
    imageUrls:init.imageUrls||new Set(),
    imageUrlCache:init.imageUrlCache||new Map(),
  };
  return doc;
}

const firstDoc=newDoc({filename:State.filename||'untitled.md',lastSavedMd:null});
DocStore.docs.push(firstDoc);
DocStore.activeId=firstDoc.id;

export function activeDoc(){
  return DocStore.docs.find(d=>d.id===DocStore.activeId)||DocStore.docs[0]||null;
}
export function docById(id){
  return DocStore.docs.find(d=>d.id===id)||null;
}
export function hasDoc(id){
  return !!docById(id);
}
export function addDoc(doc){
  if(!doc)return null;
  if(docById(doc.id))return docById(doc.id);
  DocStore.docs.push(doc);
  return doc;
}
export function removeDoc(id){
  const i=DocStore.docs.findIndex(d=>d.id===id);
  if(i<0)return null;
  const [doc]=DocStore.docs.splice(i,1);
  return doc;
}
export function captureDocFields(doc=activeDoc()){
  if(!doc)return null;
  for(const key of DOC_FIELDS)doc[key]=State[key];
  doc.mode=State.sourceMode?'source':'render';
  return doc;
}
export function applyDocFields(doc){
  if(!doc)return null;
  for(const key of DOC_FIELDS)State[key]=doc[key];
  State.sourceMode=doc.mode==='source';
  return doc;
}
export function nextUntitledName(){
  const used=new Set(DocStore.docs.map(d=>String(d.filename||'').toLowerCase()));
  if(!used.has('untitled.md'))return 'untitled.md';
  let i=2;while(used.has(('untitled-'+i+'.md').toLowerCase()))i++;
  return 'untitled-'+i+'.md';
}
