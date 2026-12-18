/* ============================================================
   第 1 部分 — 状态 · 工具 · Markdown 引擎
   ============================================================ */
export const $=(s,r=document)=>r.querySelector(s);
export const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
/* 版本号宏：发版时与 neutralino.config.json 的 version 一同修改；下载地址由版本号推导 */
export const APP_VERSION='2.9.62';
export const APP_REPO='https://github.com/YCG1995/MarkEditor',APP_SITE='https://md.ycgi.top';
export const APP_RELEASE=APP_REPO+'/releases/tag/v'+APP_VERSION;
/* 调试日志开关：生产环境保持 false，需要诊断时本地改为 true */
export const DEBUG=false;
export const log=(...a)=>{if(DEBUG)console.info('[MarkEditor]',...a);};
export const warnLog=(...a)=>{if(DEBUG)console.warn('[MarkEditor]',...a);};
export const isMac=navigator.userAgentData?.platform?/mac/i.test(navigator.userAgentData.platform):/Mac|iPhone|iPad/.test(navigator.platform);
export const paper=$('#paper'),paperScroll=$('#paper-scroll'),sourceArea=$('#source-area');
/* 稳定宿主：每篇文档的 #editor 根节点在它内部换入换出，事件监听只绑一次。 */
const initialEditor=$('#editor');
let host=initialEditor;
if(initialEditor&&initialEditor.parentNode){
  host=document.createElement('div');host.id='editor-host';
  initialEditor.parentNode.insertBefore(host,initialEditor);host.appendChild(initialEditor);
}
export let editor=initialEditor;
export const editorHost=host;
export function setEditorRoot(el){
  editor=el;
  if(globalThis.ME)globalThis.ME.editor=el;
}

export const State={
  composing:false, pending:null, activeBlock:null, lastCaret:null, handledEnterInBeforeInput:false, editingMath:null, editingImg:null,
  theme:'github-light', zoom:1, filename:'untitled.md',
  tabSize:4, lineNumbers:true,
  sourceMode:false, focusMode:false, typewriter:false,
  // P0 阅读视图：只读、隐藏图片、非当前块模糊、右侧大纲、页面宽度像素值
  view:{readOnly:false,noImage:false,blur:false,rightOutline:false,rightTab:'headings'},
  pageWidthPx:null,
  savedTimer:null, pageWidth:'standard',
  hn:{enabled:false,startLevel:1},
  dirty:false, rev:0, lastSavedMd:null, draftErrorShown:false, imageUrls:new Set(), imageUrlCache:new Map(),
  // P2 保存序号：并发保存时，只有最新完成的写盘可以更新 lastSavedMd/dirty
  saveSeq:0, saveCompletedSeq:0,
  referenceDefinitions:[],
  workspaceRoot:null, dirHandle:null, fileHandle:null, currentPath:'', expandedDirs:new Set(), workspaceWritable:false, workspaceFiles:[], workspaceIndexTruncated:false,
  imageClipboard:'',cellClipboard:null,spellcheck:false,outlineMaxLevel:6,outlineCollapsed:new Set(),outlineDefaultCollapsed:null,
  _serCache:null, _serDirty:true,
  _astSource:null, _astExport:false, _astEngine:false,
  // 数据安全：磁盘自动保存与外部修改检测
  autoSaveTimer:null, autosavePaused:false, lastSavedMtime:0, lastAutoSaveAt:0,
  // 文件编码/换行：打开时记录，保存时原样还原
  eol:'lf', encoding:'utf-8',
};
export const DEFAULT_SETTINGS={
  image:{mode:'copy',directory:'assets',path:'relative'},
  markdown:{emoji:true,autoDraft:true,autoSave:true,staticMarkers:false,eol:'lf'},
  sidebar:{allFiles:false,order:{}},
  appearance:{fontSize:16,lineHeight:1.7,fontFamily:'',pageWidth:null},
  export:{paper:'A4',orientation:'portrait',fontSize:10.5,imageWidth:100,margin:64,frontMatter:false,header:'',footer:''},
  ai:{provider:'zhipu',baseUrl:'',model:''},
  plugins:{}
};
export function loadSettings(){try{const saved=JSON.parse(lsGet('me-settings')||'null')||{};State.settings={
  image:Object.assign({},DEFAULT_SETTINGS.image,saved.image),
  markdown:Object.assign({},DEFAULT_SETTINGS.markdown,saved.markdown),
  sidebar:Object.assign({},DEFAULT_SETTINGS.sidebar,saved.sidebar),
  appearance:Object.assign({},DEFAULT_SETTINGS.appearance,saved.appearance),
  export:Object.assign({},DEFAULT_SETTINGS.export,saved.export),
  ai:Object.assign({},DEFAULT_SETTINGS.ai,saved.ai),
  plugins:Object.assign({},DEFAULT_SETTINGS.plugins,saved.plugins)};}catch(e){State.settings=JSON.parse(JSON.stringify(DEFAULT_SETTINGS));}}
// 外观设置：字号与缩放相乘，保持 Ctrl+/- 的缩放语义；行高/字体直接覆盖 CSS 变量
export function applyAppearance(){
  const a=(State.settings&&State.settings.appearance)||{};
  const root=document.documentElement;
  const fs=Number(a.fontSize)||16,lh=Number(a.lineHeight)||1.7;
  root.style.setProperty('--editor-fs',(fs*(State.zoom||1)).toFixed(1)+'px');
  root.style.setProperty('--editor-lh',String(lh));
  if(a.fontFamily)root.style.setProperty('--editor-font',a.fontFamily);else root.style.removeProperty('--editor-font');
}
export function lsSet(k,v){try{localStorage.setItem(k,v);}catch(e){warnLog('localStorage write failed:',k,e);}}
export function lsGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
export function lsRemove(k){try{localStorage.removeItem(k);}catch(e){}}
export function saveSettings(){lsSet('me-settings',JSON.stringify(State.settings));}
// 已处于 dirty 状态时只失效序列化缓存，避免每次按键都做状态栏/文件树 DOM 查询
export function markDirty(){State._astSource=null;State._serDirty=true;State.rev++;if(State.dirty)return;State.dirty=true;updateFileStatus();}
let _persistedMd=()=>'';
export function bindPersistedMd(fn){_persistedMd=fn;}
export function persistedMd(){return _persistedMd();}
/* rev 用于保存竞态：只有写盘期间没有新修改（rev 未变）才清除 dirty。旧调用不传 rev 时按当前值处理。 */
export function markSaved(md=persistedMd(),rev=State.rev){State.lastSavedMd=md;if(rev===State.rev)State.dirty=false;updateFileStatus();}
/* P2 保存乱序：每次真正开始写盘前取号；写盘完成时只有序号不小于已提交序号才允许更新状态。
   旧保存晚完成时不会覆盖新保存的 lastSavedMd，也不会把新输入误标为已保存。 */
export function nextSaveSeq(){State.saveSeq=(State.saveSeq||0)+1;return State.saveSeq;}
export function saveSeqStillCurrent(seq){return seq==null||seq>=(State.saveCompletedSeq||0);}
export function commitSaveSeq(seq){
  if(seq==null)return true;
  if(seq<=(State.saveCompletedSeq||0))return seq===(State.saveCompletedSeq||0);
  State.saveCompletedSeq=seq;return true;
}
/* 同一个文件句柄的写盘串行化：避免两个 createWritable 同时关闭时旧内容后来居上。
   不同句柄互不阻塞，保存到不同文件仍可并行。 */
const _saveLocks=new WeakMap();
export function withSaveLock(handle,task){
  if(!handle||typeof task!=='function')return Promise.resolve().then(task);
  const prev=_saveLocks.get(handle)||Promise.resolve();
  const run=prev.catch(()=>{}).then(task);
  _saveLocks.set(handle,run);
  run.catch(()=>{}).finally(()=>{if(_saveLocks.get(handle)===run)_saveLocks.delete(handle);});
  return run;
}
/* 写盘完成后按“当前内容是否仍等于写入内容”判定 dirty：
   后台重排/重绘可能只增加 rev 而不改内容，不能因此误报未保存；真正的新编辑仍保持 dirty。 */
export function markSavedContent(md=persistedMd()){State.lastSavedMd=md;State.dirty=persistedMd()!==md;updateFileStatus();}
export function updateFileStatus(){
  const el=$('#st-file');if(!el)return;
  el.textContent=(State.dirty?'● ':'')+State.filename;
  el.title=(State.currentPath?State.currentPath+' · ':'')+(State.dirty?'有尚未写入磁盘的修改':'已保存到磁盘；点击重命名');
  const eol=$('#st-eol');
  if(eol){const name=State.eol==='crlf'?'CRLF':'LF';eol.textContent=name;eol.title='当前文档换行符：'+name+'；点击切换';}
  $$('#file-tree .tree-row.file.active').forEach(row=>row.classList.toggle('dirty',State.dirty));
  try{document.dispatchEvent(new CustomEvent('me:doc-status'));}catch(e){}
}
export function confirmDiscard(){return !State.dirty||confirm('当前文档有尚未保存到磁盘的修改，确定继续吗？');}

/* ---------- 小工具 ---------- */
export function debounce(fn,ms){let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),typeof ms==='function'?ms():ms);}}
export function escapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
export function escapeAttr(s){return escapeHtml(s).replace(/'/g,'&#39;');}
export function unescapeHtml(s){return String(s).replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&amp;/g,'&');}
export function safeHref(url){
  const value=String(url||'').trim();
  return /^(?:https?:|mailto:|#|\/|\.\.?\/)/i.test(value)||!/^\s*[a-z][a-z0-9+.-]*:/i.test(value)?value:'#';
}
export const EMPTY_IMAGE_SRC='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
export function imagePreviewSrc(url){
  const value=String(url||'').trim();
  if((State.dirHandle||State.workspaceRoot)&&(!/^(?:https?:|data:|blob:|file:|#)/i.test(value)))return EMPTY_IMAGE_SRC;
  return value;
}
// 判断是否有图片仍需 resolveRelativeImages 处理（相对路径 -> object URL）。
// EMPTY_IMAGE_SRC 本身是 data: URL，简单的 /^data:/ 测试会误判其已解析。
export function isUnresolvedImageWrap(w){
  const im=$('img',w);if(!im)return false;
  const src=im.getAttribute('src')||'';
  if(src===EMPTY_IMAGE_SRC)return true;
  return !/^(?:blob:|data:|https?:|file:|#)/i.test(src);
}
export function hasUnresolvedImages(){return $$('.md-img').some(isUnresolvedImageWrap);}
export function toast(msg,ms=1800){
  const w=$('#toast-wrap');const t=document.createElement('div');t.className='toast';t.textContent=msg;w.appendChild(t);
  setTimeout(()=>{t.style.opacity='0';t.style.transition='opacity .3s';setTimeout(()=>t.remove(),320)},ms);
}
export function uid(){return 'b'+Math.random().toString(36).slice(2,9)}
export const RecentStore={db:null};
export function openRecentDb(){
  if(!window.indexedDB)return Promise.reject(new Error('IndexedDB unavailable'));
  if(RecentStore.db)return Promise.resolve(RecentStore.db);
  return new Promise((resolve,reject)=>{const req=indexedDB.open('markeditor-history',2);
    req.onupgradeneeded=()=>{const db=req.result;
      if(!db.objectStoreNames.contains('handles'))db.createObjectStore('handles',{keyPath:'id'});
      // 草稿兜底存储：localStorage 配额溢出时写这里，避免大文档（含内嵌图片）直接丢失
      if(!db.objectStoreNames.contains('drafts'))db.createObjectStore('drafts',{keyPath:'id'});
    };
    req.onsuccess=()=>{RecentStore.db=req.result;resolve(req.result);};req.onerror=()=>reject(req.error);
  });
}
export async function idbDraftPut(record){
  try{
    const db=await openRecentDb();
    await new Promise((resolve,reject)=>{const req=db.transaction('drafts','readwrite').objectStore('drafts').put(record);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error);});
    return true;
  }catch(e){warnLog('IndexedDB 草稿写入失败:',e);return false;}
}
export async function idbDraftGet(id='current'){
  try{
    const db=await openRecentDb();
    return await new Promise((resolve,reject)=>{const req=db.transaction('drafts').objectStore('drafts').get(id||'current');req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);});
  }catch(e){return null;}
}
export async function idbDraftClear(){
  try{const db=await openRecentDb();await new Promise((resolve,reject)=>{const req=db.transaction('drafts','readwrite').objectStore('drafts').delete('current');req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error);});}catch(e){}
}
export async function recentAll(kind){
  try{const db=await openRecentDb();return await new Promise((resolve,reject)=>{const req=db.transaction('handles').objectStore('handles').getAll();req.onsuccess=()=>resolve(req.result.filter(x=>!kind||x.kind===kind).sort((a,b)=>b.ts-a.ts));req.onerror=()=>reject(req.error);});}catch(e){return [];}
}
export async function recentPut(record){
  try{const db=await openRecentDb();await new Promise((resolve,reject)=>{const req=db.transaction('handles','readwrite').objectStore('handles').put(record);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error);});return true;}catch(e){return false;}
}
export async function recentDelete(id){try{const db=await openRecentDb();await new Promise((resolve,reject)=>{const req=db.transaction('handles','readwrite').objectStore('handles').delete(id);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error);});}catch(e){}}
export async function recordRecent(kind,handle,extra={}){
  if(!handle)return null;const list=await recentAll(kind);let old=null;
  for(const item of list){try{if(handle.isSameEntry&&await handle.isSameEntry(item.handle)){old=item;break;}}catch(e){}}
  const record=Object.assign({},old||{id:kind+'-'+uid()},extra,{kind,handle,name:handle.name||extra.name||'未命名',ts:Date.now()});
  if(!await recentPut(record))return null;
  const fresh=await recentAll(kind);for(const item of fresh.slice(10))await recentDelete(item.id);
  if(kind==='workspace')lsSet('me-last-workspace',record.id);return record;
}
export async function getRecent(id){return (await recentAll()).find(x=>x.id===id)||null;}
export async function findRecentHandle(kind,handle){for(const item of await recentAll(kind)){try{if(handle.isSameEntry&&await handle.isSameEntry(item.handle))return item;}catch(e){}}return null;}
export async function ensureHandlePermission(handle,mode='read',ask=false){
  if(!handle){warnLog('权限检查失败：句柄为空');return false;}
  if(!handle.queryPermission){log('句柄不支持权限查询，按兼容模式继续:',handle.name||'');return true;}
  const opt={mode};
  try{
    const state=ask&&handle.requestPermission?await handle.requestPermission(opt):await handle.queryPermission(opt);
    log('文件权限:',handle.name||'',mode,state);return state==='granted';
  }catch(e){
    if(e&&e.name==='SecurityError')log('文件权限请求需要用户手势:',handle.name||'',mode);
    else console.error('[MarkEditor] 文件权限请求异常:',handle.name||'',mode,e);
    return false;
  }
}
export function countWords(md){
  // 单遍扫描：遍历一次字符串，同时统计 CJK 数量、拉丁单词边界、非空白字符数
  // 用 charCode 区间判断代替逐字符正则，大文档下快一个数量级
  let cjk=0,words=0,chars=0,inWord=false;
  for(let i=0;i<md.length;i++){
    const c=md.charCodeAt(i);
    const ws=c===32||(c>=9&&c<=13)||c===0xA0||c===0x3000||c===0xFEFF||(c>=0x2000&&c<=0x200A)||c===0x2028||c===0x2029||c===0x202F||c===0x205F;
    if(ws){if(inWord){words++;inWord=false;}continue;}
    chars++;
    if((c>=0x4E00&&c<=0x9FFF)||(c>=0x3400&&c<=0x4DBF)){cjk++;if(inWord){words++;inWord=false;}}
    else if((c>=48&&c<=57)||(c>=65&&c<=90)||(c>=97&&c<=122)||c===95||c===39||c===45){inWord=true;}
    else{if(inWord){words++;inWord=false;}}
  }
  if(inWord)words++;
  return {cjk,words,chars};
}

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_core() {
loadSettings();
applyAppearance();
}
