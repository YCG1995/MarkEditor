/* 版本快照的文档上下文薄层：把 State/持久化文本接到纯存储模块。
   单独拆出，避免 io.js 直接依赖 UI，也便于自动保存与手动保存共用同一入口。 */
import { APP_VERSION, State, persistedMd, warnLog } from '../core.js';
import { docKeyOf, latestVersion, putVersion } from '../version-history.js';

export const AUTO_SNAPSHOT_MS=10*60*1000;
const lastSnapAt=new Map();

export function currentDocKey(){
  const name=State.filename||'untitled.md';
  const path=State.currentPath||'';
  // 工作区路径用于区分同名文件；另存为后旧路径与新文件名不匹配，退回文件名
  const keyPath=path&&(path===name||path.endsWith('/'+name))?path:name;
  return docKeyOf(name,keyPath);
}
export function currentDocName(){return State.filename||'untitled.md';}

function noteSnapshot(key,ts){
  if(!ts)return;
  const prev=lastSnapAt.get(key)||0;
  if(ts>prev)lastSnapAt.set(key,ts);
}

export function forgetSnapshotClock(key){
  if(key)lastSnapAt.delete(key);else lastSnapAt.clear();
}

/* 手动保存/恢复前备份等明确时机使用；失败只记录，不阻断保存流程。 */
export async function snapshotVersion(label,md=persistedMd()){
  try{
    const key=currentDocKey();
    const res=await putVersion({
      docKey:key,
      docName:currentDocName(),
      label,
      md,
      appVersion:APP_VERSION
    });
    if(res&&res.ok&&!res.skipped)noteSnapshot(key,res.record.ts);
    return res;
  }catch(e){
    warnLog('版本快照写入失败:',e);
    return {ok:false,error:e};
  }
}

/* 切换文件前调用：必须在修改 State.filename/currentPath 之前同步捕获上下文。 */
export function snapshotBeforeLeave(){
  if(!State.dirty)return;
  try{
    const key=currentDocKey(),name=currentDocName(),md=persistedMd();
    putVersion({docKey:key,docName:name,label:'切换前备份',md,appVersion:APP_VERSION})
      .then(res=>{if(res&&res.ok&&!res.skipped)noteSnapshot(key,res.record.ts);})
      .catch(e=>warnLog('切换前版本备份失败:',e));
  }catch(e){warnLog('切换前版本备份捕获失败:',e);}
}

/* 自动保存成功后调用；同一文档 10 分钟内最多一个自动快照。 */
export async function maybeAutoSnapshot(md=persistedMd()){
  try{
    const key=currentDocKey();
    let ts=lastSnapAt.get(key);
    if(ts===undefined){
      const latest=await latestVersion(key);
      ts=latest?latest.ts:0;
      lastSnapAt.set(key,ts);
    }
    if(Date.now()-ts<AUTO_SNAPSHOT_MS)return null;
    const res=await snapshotVersion('自动快照',md);
    if(res&&res.ok&&res.record)noteSnapshot(key,res.record.ts);
    return res;
  }catch(e){
    warnLog('自动版本快照失败:',e);
    return null;
  }
}
