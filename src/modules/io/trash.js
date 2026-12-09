/* 工作区回收站：删除前把文件/目录快照写入 IndexedDB，恢复时按原路径写回。
   快照体积受 workspace-snapshot 限制；超限时拒绝删除，避免“进了回收站却恢复不了”。 */
import { State } from '../core.js';
import {
  createDirectoryPath,restoreWorkspaceSnapshot,snapshotHandle,writeWorkspaceEntry,
} from '../workspace-snapshot.js';

export const TRASH_DB_NAME='markeditor-trash';
export const TRASH_DB_VERSION=1;
export const TRASH_STORE='items';
export const TRASH_MAX_ITEMS=50;
export const TRASH_MAX_BYTES=128*1024*1024;

let _dbPromise=null;
export function resetTrashDb(){_dbPromise=null;}
export function openTrashDb(){
  if(!globalThis.indexedDB)return Promise.reject(new Error('IndexedDB unavailable'));
  if(_dbPromise)return _dbPromise;
  _dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(TRASH_DB_NAME,TRASH_DB_VERSION);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(TRASH_STORE)){
        const store=db.createObjectStore(TRASH_STORE,{keyPath:'id'});
        store.createIndex('ts','ts',{unique:false});
      }
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>{_dbPromise=null;reject(req.error);};
    req.onblocked=()=>{_dbPromise=null;reject(new Error('回收站数据库被其他窗口占用'));};
  });
  return _dbPromise;
}
function txDone(tx){
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||new Error('transaction aborted'));
  });
}
export function buildTrashRecord({name='',path='',kind='file',files=[],bytes=0,now=Date.now(),workspace=''}={}){
  return {
    id:'trash-'+now.toString(36)+'-'+Math.random().toString(36).slice(2,7),
    name:String(name||'未命名'),path:String(path||name||''),kind:kind==='directory'?'directory':'file',
    ts:now,files:Array.isArray(files)?files:[],fileCount:Array.isArray(files)?files.length:0,
    bytes:Number(bytes)||0,workspace:String(workspace||''),
  };
}
export async function putTrashRecord(rec){
  const db=await openTrashDb();
  const tx=db.transaction(TRASH_STORE,'readwrite');
  tx.objectStore(TRASH_STORE).put(rec);
  await txDone(tx);
  return rec;
}
export async function listTrashRecords(){
  try{
    const db=await openTrashDb();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(TRASH_STORE,'readonly');
      const req=tx.objectStore(TRASH_STORE).index('ts').openCursor(null,'prev');
      const out=[];
      req.onsuccess=()=>{
        const cur=req.result;
        if(cur){out.push(cur.value);cur.continue();}
        else resolve(out);
      };
      req.onerror=()=>reject(req.error);
    });
  }catch(e){return [];}
}
export async function getTrashRecord(id){
  try{
    const db=await openTrashDb();
    return await new Promise((resolve,reject)=>{
      const req=db.transaction(TRASH_STORE,'readonly').objectStore(TRASH_STORE).get(id);
      req.onsuccess=()=>resolve(req.result||null);
      req.onerror=()=>reject(req.error);
    });
  }catch(e){return null;}
}
export async function deleteTrashRecord(id){
  const db=await openTrashDb();
  const tx=db.transaction(TRASH_STORE,'readwrite');
  tx.objectStore(TRASH_STORE).delete(id);
  await txDone(tx);
}
export async function clearTrashRecords(){
  const db=await openTrashDb();
  const tx=db.transaction(TRASH_STORE,'readwrite');
  tx.objectStore(TRASH_STORE).clear();
  await txDone(tx);
}
export async function pruneTrashRecords(records){
  let total=0;
  for(const r of records)total+=Number(r.bytes)||0;
  const remove=[];
  for(let i=0;i<records.length;i++){
    const overCount=i>=TRASH_MAX_ITEMS;
    const overBytes=total>TRASH_MAX_BYTES&&i>=1;
    if(overCount||overBytes){remove.push(records[i]);total-=Number(records[i].bytes)||0;}
  }
  for(const r of remove)await deleteTrashRecord(r.id);
  return remove.map(r=>r.id);
}

export async function moveToTrash(handle,path,kind='file'){
  if(!handle)throw new Error('没有可删除的文件');
  const rel=String(path||'').trim();
  if(!rel)throw new Error('删除路径为空，已取消删除');
  const snap=await snapshotHandle(handle,{skipDirs:new Set()});
  if(snap.truncated)throw new Error('文件或目录超过回收站容量，已取消删除');
  const rec=buildTrashRecord({
    name:handle.name||rel.split('/').pop(),path:rel,kind,files:snap.files,bytes:snap.bytes,
    workspace:State&&State.workspaceRoot?State.workspaceRoot.name:'',
  });
  await putTrashRecord(rec);
  await pruneTrashRecords(await listTrashRecords());
  return rec;
}

export async function restoreTrashRecord(root,rec,mode='overwrite'){
  if(!root)throw new Error('请先打开工作区');
  if(!rec||!Array.isArray(rec.files))throw new Error('回收站记录损坏');
  // 回收站是跨工作区共享存储；禁止把 A 工作区的删除记录恢复到 B 工作区，避免同名文件被静默覆盖。
  if(rec.workspace&&root.name&&rec.workspace!==root.name){
    throw new Error(`该记录来自工作区“${rec.workspace}”，请打开原工作区后恢复`);
  }
  if(rec.kind==='directory'){
    await createDirectoryPath(root,rec.path);
    if(!rec.files.length)return {written:0,skipped:0,conflict:0,failed:0};
    return await restoreWorkspaceSnapshot(root,rec.files,{basePath:rec.path,mode});
  }
  if(!rec.files.length)throw new Error('回收站记录没有文件内容');
  await writeWorkspaceEntry(root,rec.path,rec.files[0]);
  return {written:1,skipped:0,conflict:0,failed:0};
}
