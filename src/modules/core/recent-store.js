/* core/recent-store.js — IndexedDB 最近文件与草稿存储。 */
import { log, warnLog } from './constants.js';
import { lsSet } from './settings.js';
import { uid } from './text.js';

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