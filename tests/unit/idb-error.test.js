import test from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
import * as core from '../../src/modules/core.js';
import * as vh from '../../src/modules/version-history.js';

globalThis.IDBKeyRange={bound:()=>({})};

function failingReq(msg='boom'){
  const req={error:new Error(msg)};
  setTimeout(()=>{ if(req.onerror) req.onerror(); },0);
  return req;
}
function failingDb(){
  return {transaction(){return {objectStore(){return {
    put:failingReq,get:failingReq,delete:failingReq,getAll:failingReq,
    index(){return {getAll:failingReq,openCursor:failingReq,get:failingReq};}
  };}};}};
}

test('core IndexedDB 请求错误回调全部走安全降级', async () => {
  const oldDB=globalThis.indexedDB, oldWin=window.indexedDB;
  core.RecentStore.db=failingDb();
  globalThis.indexedDB=window.indexedDB={open:()=>failingReq()};
  try{
    assert.equal(await core.idbDraftPut({id:'current'}),false);
    assert.equal(await core.idbDraftGet(),null);
    await core.idbDraftClear();
    assert.deepEqual(await core.recentAll(),[]);
    assert.equal(await core.recentPut({id:'x'}),false);
    await core.recentDelete('x');
    assert.equal(await core.recordRecent('file',{name:'x'}),null);
    assert.equal(await core.getRecent('x'),null);
    core.RecentStore.db=null;
    await assert.rejects(()=>core.openRecentDb(),/boom/);
  }finally{
    globalThis.indexedDB=oldDB; window.indexedDB=oldWin; core.RecentStore.db=null;
  }
});

function versionDb(mode){
  return {transaction(){
    const tx={error:mode==='tx-abort-null'?null:new Error('tx-'+mode)};
    tx.objectStore=function(){return {
      put(){setTimeout(()=>{if(mode==='tx-error'&&tx.onerror)tx.onerror();if((mode==='tx-abort'||mode==='tx-abort-null')&&tx.onabort)tx.onabort();},0);return {};},
      get(){
        const req={result:null};
        setTimeout(()=>{
          if(mode==='get-error'){req.error=new Error('get-error');req.onerror&&req.onerror();}
          else req.onsuccess&&req.onsuccess();
        },0);
        return req;
      },
      getAll(){
        if(mode==='list-fallback'){const req={result:undefined};setTimeout(()=>req.onsuccess&&req.onsuccess(),0);return req;}
        return failingReq('getAll-error');
      },
      index(){return {openCursor(){
        const req={result:null};
        setTimeout(()=>{
          if(mode==='cursor-error'){req.error=new Error('cursor-error');req.onerror&&req.onerror();}
          else req.onsuccess&&req.onsuccess();
        },0);
        return req;
      }};}
    };};
    return tx;
  }};
}

async function withDb(db,fn){
  const oldDB=globalThis.indexedDB;
  globalThis.indexedDB={open(){const req={result:db};setTimeout(()=>req.onsuccess&&req.onsuccess(),0);return req;}};
  vh.resetVersionDb();
  try{return await fn();}finally{globalThis.indexedDB=oldDB;vh.resetVersionDb();}
}

test('version-history 打开数据库失败与阻塞', async () => {
  const oldDB=globalThis.indexedDB;
  try{
    vh.resetVersionDb();
    globalThis.indexedDB={open(){const req={error:new Error('open-error')};setTimeout(()=>req.onerror&&req.onerror(),0);return req;}};
    await assert.rejects(()=>vh.openVersionDb(),/open-error/);
    vh.resetVersionDb();
    globalThis.indexedDB={open(){const req={};setTimeout(()=>req.onblocked&&req.onblocked(),0);return req;}};
    await assert.rejects(()=>vh.openVersionDb(),/占用/);
  }finally{globalThis.indexedDB=oldDB;vh.resetVersionDb();}
});

test('version-history 事务错误与 abort 回调', async () => {
  await withDb(versionDb('tx-error'),async()=>{
    await assert.rejects(()=>vh.putVersion({docKey:'tx',md:'a'}),/tx-error/);
  });
  await withDb(versionDb('tx-abort'),async()=>{
    await assert.rejects(()=>vh.putVersion({docKey:'abort',md:'a'}),/tx-abort/);
  });
});

test('version-history 请求错误回调', async () => {
  await withDb(versionDb('cursor-error'),async()=>{
    assert.equal(await vh.latestVersion('d'),null);
  });
  await withDb(versionDb('get-error'),async()=>{
    assert.deepEqual(await vh.listVersions('d'),[]);
    await assert.rejects(()=>vh.getVersion('x'),/get-error/);
    await assert.rejects(()=>vh.deleteVersion('x'),/get-error/);
  });
});


function quotaDb(){
  let puts=0;
  return {transaction(){
    const tx={error:null};
    tx.objectStore=function(){return {
      put(){
        puts++;
        setTimeout(()=>{
          if(puts===1){tx.error=Object.assign(new Error('quota'),{name:'QuotaExceededError'});tx.onerror&&tx.onerror();}
          else tx.oncomplete&&tx.oncomplete();
        },0);
        return {};
      },
      delete(){setTimeout(()=>tx.oncomplete&&tx.oncomplete(),0);return {};},
      index(){return {
        openCursor(){const req={result:null};setTimeout(()=>req.onsuccess&&req.onsuccess(),0);return req;},
        getAll(){const req={result:[]};setTimeout(()=>req.onsuccess&&req.onsuccess(),0);return req;},
      };}
    };};
    return tx;
  }};
}

test('version-history 配额错误先裁剪再重试', async () => {
  await withDb(quotaDb(),async()=>{
    const r=await vh.putVersion({docKey:'quota',md:'x'});
    assert.equal(r.ok,true);
    assert.equal(r.skipped,false);
  });
  await withDb(versionDb('tx-abort-null'),async()=>{
    await assert.rejects(()=>vh.putVersion({docKey:'abort-null',md:'x'}),/transaction aborted/);
  });
  await withDb(versionDb('list-fallback'),async()=>{
    assert.deepEqual(await vh.listVersions('empty'),[]);
  });
});
