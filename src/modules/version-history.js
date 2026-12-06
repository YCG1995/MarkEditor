/* 本地版本历史：IndexedDB 快照存储、内容去重、gzip 压缩与数量/体积淘汰。
   本模块不依赖 DOM/State，便于 Node 单测；文档上下文由调用方传入。 */
export const VERSION_DB_NAME='markeditor-versions';
export const VERSION_DB_VERSION=1;
export const VERSION_STORE='versions';
export const DEFAULT_LIMITS=Object.freeze({maxCount:50,maxBytes:20*1024*1024,keepRecent:5,keepManual:10});

/* 文档标识：优先工作区路径，避免不同目录下同名文件互相覆盖；无路径时退回文件名。 */
export function docKeyOf(filename,path){
  const name=String(filename||'untitled.md').trim()||'untitled.md';
  const p=String(path||'').trim();
  return p||name;
}

/* 双 32 位哈希拼成 16 位十六进制；比 SHA-256 更适合每次保存同步计算。 */
export function contentHash(md){
  const s=String(md==null?'':md);
  let h1=0x811c9dc5,h2=0x9e3779b9;
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    h1^=c;h1=Math.imul(h1,0x01000193);
    h2^=c+0x9e3779b9;h2=Math.imul(h2,0x85ebca6b);
  }
  return (h1>>>0).toString(16).padStart(8,'0')+(h2>>>0).toString(16).padStart(8,'0');
}

/* 纯函数：给定版本元数据列表，算出保留/删除集合。列表项至少含 {id,ts,bytes,label}。
   规则：最新 5 个永久保留；其余手动保存最多再保 10 个；剩余名额按新到旧填满，
   并受总字节上限约束。极端情况下最新 5 个可超过字节上限。 */
export function planRetention(versions,limits={}){
  const cfg=Object.assign({},DEFAULT_LIMITS,limits);
  const sorted=[...versions].sort((a,b)=>(b.ts||0)-(a.ts||0));
  const keep=new Set();
  for(const v of sorted.slice(0,cfg.keepRecent))keep.add(v.id);
  let manual=0;
  for(const v of sorted.slice(cfg.keepRecent)){
    if(v.label==='手动保存'&&manual<cfg.keepManual){keep.add(v.id);manual++;}
  }
  let bytes=0,count=0;
  for(const v of sorted){
    if(!keep.has(v.id))continue;
    bytes+=Number(v.bytes)||0;count++;
  }
  for(const v of sorted){
    if(keep.has(v.id))continue;
    if(count>=cfg.maxCount)continue;
    const size=Number(v.bytes)||0;
    if(count>=cfg.keepRecent&&bytes+size>cfg.maxBytes)continue;
    keep.add(v.id);bytes+=size;count++;
  }
  return {
    keepIds:sorted.filter(v=>keep.has(v.id)).map(v=>v.id),
    deleteIds:sorted.filter(v=>!keep.has(v.id)).map(v=>v.id),
    count:keep.size,
    bytes
  };
}

export function gzipAvailable(){return typeof globalThis.CompressionStream!=='undefined'&&typeof globalThis.DecompressionStream!=='undefined';}

async function encodeBody(md){
  const text=String(md==null?'':md);
  const bytes=new TextEncoder().encode(text);
  if(!gzipAvailable())return {data:text,encoding:'raw',bytes:bytes.byteLength,storedBytes:bytes.byteLength};
  const stream=new Blob([bytes]).stream().pipeThrough(new globalThis.CompressionStream('gzip'));
  const data=await new Response(stream).arrayBuffer();
  return {data,encoding:'gzip',bytes:bytes.byteLength,storedBytes:data.byteLength};
}

async function decodeBody(rec){
  if(rec.encoding==='gzip'){
    if(typeof globalThis.DecompressionStream==='undefined')throw new Error('当前浏览器不支持解压版本快照');
    const stream=new Blob([rec.data]).stream().pipeThrough(new globalThis.DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  return String(rec.data==null?'':rec.data);
}

let _dbPromise=null;
export function resetVersionDb(){_dbPromise=null;}
export function openVersionDb(){
  if(!globalThis.indexedDB)return Promise.reject(new Error('IndexedDB unavailable'));
  if(_dbPromise)return _dbPromise;
  _dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(VERSION_DB_NAME,VERSION_DB_VERSION);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(VERSION_STORE)){
        const store=db.createObjectStore(VERSION_STORE,{keyPath:'id'});
        store.createIndex('docKey', 'docKey', {unique:false});
        store.createIndex('docKeyTs', ['docKey','ts'], {unique:false});
      }
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>{_dbPromise=null;reject(req.error);};
    req.onblocked=()=>{_dbPromise=null;reject(new Error('版本数据库被其他窗口占用'));};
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

function metaOf(rec){
  return {
    id:rec.id,docKey:rec.docKey,docName:rec.docName,ts:rec.ts,label:rec.label,
    encoding:rec.encoding,bytes:rec.bytes,storedBytes:rec.storedBytes,hash:rec.hash,appVersion:rec.appVersion
  };
}

async function addRecord(rec){
  const db=await openVersionDb();
  const tx=db.transaction(VERSION_STORE,'readwrite');
  tx.objectStore(VERSION_STORE).put(rec);
  await txDone(tx);
}

async function latestRecord(docKey){
  const db=await openVersionDb();
  return await new Promise((resolve,reject)=>{
    const tx=db.transaction(VERSION_STORE,'readonly');
    const idx=tx.objectStore(VERSION_STORE).index('docKeyTs');
    const range=IDBKeyRange.bound([docKey,0],[docKey,Number.MAX_SAFE_INTEGER]);
    const req=idx.openCursor(range,'prev');
    req.onsuccess=()=>resolve(req.result?req.result.value:null);
    req.onerror=()=>reject(req.error);
  });
}

export async function latestVersion(docKey){
  try{const rec=await latestRecord(docKey);return rec?metaOf(rec):null;}catch(e){return null;}
}

export async function listVersions(docKey){
  try{
    const db=await openVersionDb();
    const recs=await new Promise((resolve,reject)=>{
      const tx=db.transaction(VERSION_STORE,'readonly');
      const req=tx.objectStore(VERSION_STORE).index('docKey').getAll(docKey);
      req.onsuccess=()=>resolve(req.result||[]);
      req.onerror=()=>reject(req.error);
    });
    return recs.sort((a,b)=>b.ts-a.ts).map(metaOf);
  }catch(e){return [];}
}

export async function getVersion(id){
  const db=await openVersionDb();
  const rec=await new Promise((resolve,reject)=>{
    const tx=db.transaction(VERSION_STORE,'readonly');
    const req=tx.objectStore(VERSION_STORE).get(id);
    req.onsuccess=()=>resolve(req.result||null);
    req.onerror=()=>reject(req.error);
  });
  if(!rec)return null;
  const md=await decodeBody(rec);
  return Object.assign(metaOf(rec),{md});
}

async function recordExists(id){
  const db=await openVersionDb();
  return await new Promise((resolve,reject)=>{
    const tx=db.transaction(VERSION_STORE,'readonly');
    const req=tx.objectStore(VERSION_STORE).get(id);
    req.onsuccess=()=>resolve(!!req.result);
    req.onerror=()=>reject(req.error);
  });
}

async function deleteIds(ids){
  if(!ids.length)return 0;
  const db=await openVersionDb();
  const tx=db.transaction(VERSION_STORE,'readwrite');
  const store=tx.objectStore(VERSION_STORE);
  ids.forEach(id=>store.delete(id));
  await txDone(tx);
  return ids.length;
}

export async function deleteVersion(id){if(!(await recordExists(id)))return false;return (await deleteIds([id]))>0;}

export async function clearVersions(docKey){
  const list=await listVersions(docKey);
  return deleteIds(list.map(v=>v.id));
}

export async function pruneVersions(docKey,limits){
  const list=await listVersions(docKey);
  const plan=planRetention(list,limits);
  await deleteIds(plan.deleteIds);
  return plan;
}

/* 备份导出：读取所有文档的版本并解压正文。损坏的单条记录跳过，不阻断其余数据。 */
export async function exportAllVersions(){
  try{
    const db=await openVersionDb();
    const recs=await new Promise((resolve,reject)=>{
      const tx=db.transaction(VERSION_STORE,'readonly');
      const req=tx.objectStore(VERSION_STORE).getAll();
      req.onsuccess=()=>resolve(req.result||[]);
      req.onerror=()=>reject(req.error);
    });
    const out=[];
    for(const rec of recs.sort((a,b)=>(a.ts||0)-(b.ts||0))){
      try{
        out.push({
          docKey:rec.docKey,docName:rec.docName,ts:rec.ts,label:rec.label,
          appVersion:rec.appVersion,md:await decodeBody(rec)
        });
      }catch(e){}
    }
    return out;
  }catch(e){return [];}
}

/* 备份导入：按原时间戳合并；putVersion 内部仍会去重与执行保留策略。 */
export async function importVersions(list){
  let imported=0,skipped=0,failed=0;
  for(const item of Array.isArray(list)?list:[]){
    if(!item||typeof item.md!=='string')continue;
    try{
      const result=await putVersion({
        docKey:item.docKey,docName:item.docName,ts:item.ts,label:item.label,
        appVersion:item.appVersion,md:item.md
      });
      if(result&&result.skipped)skipped++;else imported++;
    }catch(e){failed++;}
  }
  return {imported,skipped,failed};
}

/* 写入快照。同内容跳过；同一文档的写入串行化，避免手动保存与自动快照并发产生重复版本。
   配额不足时先删到只剩最新 3 个再重试一次。 */
const writeQueues=new Map();
export function putVersion(input,limits){
  const key=String(input&&input.docKey||'untitled.md');
  const prev=writeQueues.get(key)||Promise.resolve();
  const task=prev.then(()=>putVersionNow(input,limits),()=>putVersionNow(input,limits));
  const settled=task.catch(()=>{}).finally(()=>{if(writeQueues.get(key)===settled)writeQueues.delete(key);});
  writeQueues.set(key,settled);
  return task;
}

async function putVersionNow(input,limits){
  const md=String(input&&input.md!=null?input.md:'');
  const docKey=String(input&&input.docKey||'untitled.md');
  const hash=contentHash(md);
  const latest=await latestRecord(docKey);
  if(latest&&latest.hash===hash)return {ok:true,skipped:true,record:metaOf(latest)};
  const body=await encodeBody(md);
  const ts=(input&&input.ts)||Date.now();
  const rec={
    id:'v_'+ts+'_'+Math.random().toString(36).slice(2,8),
    docKey,
    docName:String(input&&input.docName||''),
    ts,
    label:String(input&&input.label||'快照'),
    encoding:body.encoding,
    data:body.data,
    bytes:body.bytes,
    storedBytes:body.storedBytes,
    hash,
    appVersion:String(input&&input.appVersion||'')
  };
  try{
    await addRecord(rec);
  }catch(e){
    if(!/quota|storage|full/i.test(String(e&&e.name||'')+String(e&&e.message||'')))throw e;
    const all=await listVersions(docKey);
    await deleteIds(all.slice(3).map(v=>v.id));
    await addRecord(rec);
  }
  await pruneVersions(docKey,limits);
  return {ok:true,skipped:false,record:metaOf(rec)};
}
