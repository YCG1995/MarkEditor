/* 草稿：localStorage 快速兜底 + IndexedDB 版本化存储。
   v2.0 起按文档 id 分键；第一个文档继续使用 me-draft，兼容旧版草稿恢复。 */
import { persistedMd, State, idbDraftPut, toast } from '../core.js';
import { activeDoc } from '../doc-model.js';
import { scheduleAutoSave } from './autosave.js';

export function draftKeyFor(doc){
  const id=(doc&&doc.id)||'doc-1';
  return id==='doc-1'?'me-draft':'me-draft:'+id;
}
function draftBase(doc,md,ts,fromState){
  return {
    md,
    filename:fromState?State.filename:(doc&&doc.filename)||State.filename,
    currentPath:fromState?State.currentPath:(doc&&doc.currentPath)||'',
    dirty:fromState?!!State.dirty:!!(doc&&doc.dirty),
    spellcheck:State.spellcheck,theme:State.theme,zoom:State.zoom,pageWidth:State.pageWidth,pageWidthPx:State.pageWidthPx,
    view:State.view,hn:State.hn,ts,
  };
}
function draftId(doc){return doc&&doc.id&&doc.id!=='doc-1'?doc.id:'current';}

function writeDraft(doc,md,fromState){
  const dirty=fromState?!!State.dirty:!!(doc&&doc.dirty);
  // 干净且内容未变：草稿已经是最新，跳过同步 localStorage 写入（大文档切标签关键路径）
  if(!dirty&&doc&&doc.lastDraftMd===md)return true;
  const base=draftBase(doc,md,Date.now(),fromState),key=draftKeyFor(doc);
  let stored=false;
  try{
    localStorage.setItem(key,JSON.stringify(base));stored=true;
    if(doc)doc.lastDraftMd=md;
  }catch(e){
    // 配额溢出：先尝试降级保存（移除 base64 图片，只保留文本和图片引用）
    const isQuota=e&&(e.name==='QuotaExceededError'||e.code===22||/quota/i.test(e.message||''));
    if(isQuota){
      try{
        const slim=md.replace(/!\[([^\]]*)\]\(data:[^)]+\)/g,'![$1](图片已省略-请保存到磁盘)');
        localStorage.setItem(key,JSON.stringify(Object.assign({},base,{md:slim})));stored=true;
        if(!State.draftErrorShown){State.draftErrorShown=true;toast('文档较大，草稿已省略内嵌图片，请尽快保存到磁盘',5000);}
      }catch(e2){}
    }
  }
  if(!stored){
    // localStorage 彻底写不进时，转存 IndexedDB：大文档（含内嵌图片）也能完整保住
    // 降级标记同步置位，避免异步 IDB 回调较慢时重复触发同一轮写入告警
    const alreadyShown=State.draftErrorShown;
    State.draftErrorShown=true;
    void idbDraftPut(Object.assign({id:draftId(doc)},base)).then(ok=>{
      if(!alreadyShown)toast(ok?'浏览器存储空间不足，草稿已转存到本地数据库，不会丢失':'草稿保存失败，请立即保存到磁盘',ok?5000:6000);
    });
  }else if(md.length>1024*1024){
    // 大文档在 localStorage 里随时可能因下一次增长而溢出，额外保留一份完整 IDB 副本
    void idbDraftPut(Object.assign({id:draftId(doc)},base));
  }
  return stored;
}

export function saveDraftNow(md){
  const doc=activeDoc();if(!doc)return false;
  clearTimeout(State.savedTimer);
  return writeDraft(doc,md==null?persistedMd():md,true);
}

/* 切换标签时先把 UI 切过去，大文档草稿写入延后到下一轮事件循环。 */
export function deferDraftForDoc(doc,md){
  if(!doc)return;
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoDraft===false)return;
  setTimeout(()=>{try{writeDraft(doc,md==null?doc.md:md,false);}catch(e){}},0);
}

/* 保存非活动标签的草稿：使用 Doc 自身字段，不读取当前 State 的 filename/path。 */
export function saveDraftForDoc(doc){
  if(!doc)return false;
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoDraft===false)return false;
  return writeDraft(doc,doc.md==null?'':String(doc.md),false);
}

export function saveDraft(){
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoDraft===false)return;
  scheduleAutoSave();
  const doc=activeDoc();if(!doc)return;
  clearTimeout(State.savedTimer);
  State.savedTimer=setTimeout(()=>{
    // 切标签后旧定时器不得把新文档内容写进旧文档草稿
    if(!activeDoc()||activeDoc().id!==doc.id)return;
    saveDraftNow();
  },400);
}
// 注：editor 不再单独绑定 saveDraft——rerenderBlock/rerenderCode/rerenderCell 均会
// scheduleMutate()/afterImmediate()，其中已包含 saveDraft()，重复绑定会让每次输入多调度一次
