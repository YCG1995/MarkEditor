/* 本地数据备份：导出会话/草稿/版本历史，导入时追加标签并合并版本。
   导入不删除当前标签，也不覆盖偏好设置；真正的磁盘文件仍应由用户自行保存。 */
import { APP_VERSION, State, toast, warnLog, updateFileStatus } from './core.js';
import { download } from './export/shared.js';
import { activeDoc } from './doc-model.js';
import { listTabs, openInTab, saveSession } from './tabs.js';
import { saveDraftForDoc } from './io/drafts.js';
import { exportAllVersions, importVersions } from './version-history.js';
import { backupFilename, buildBackupPayload, collectDrafts, parseBackupText, sanitizeSession } from './backup-format.js';

export async function exportBackup(){
  try{
    const session=saveSession();
    const payload=buildBackupPayload({
      appVersion:APP_VERSION,
      session,
      drafts:collectDrafts(),
      versions:await exportAllVersions(),
    });
    const text=JSON.stringify(payload,null,2);
    download(backupFilename(),'application/json;charset=utf-8',text);
    const tabs=payload.session?payload.session.tabs.length:0;
    toast(`已导出备份：${tabs} 个标签、${payload.drafts.length} 份草稿、${payload.versions.length} 个版本`,6000);
    return payload;
  }catch(e){
    warnLog('导出备份失败:',e);
    toast('导出备份失败，请查看控制台',5000);
    return null;
  }
}

function draftMapOf(data){
  const map=new Map();
  for(const entry of data&&Array.isArray(data.drafts)?data.drafts:[]){
    if(entry&&entry.key&&entry.record)map.set(entry.key,entry.record);
  }
  return map;
}

function tabDraft(data,tab,map,index){
  const byKey=map.get(tab.draftKey);
  if(byKey)return byKey;
  const byId=map.get('me-draft:'+tab.id);
  if(byId)return byId;
  if(index===0&&(!tab.draftKey||tab.draftKey==='me-draft'))return map.get('me-draft')||null;
  return null;
}

function uniquePath(path,taken){
  if(!path)return '';
  if(!taken.has(path))return path;
  return '';
}

/* 把备份数据落到当前应用：标签追加、草稿写回、版本合并。返回统计；失败不抛出。 */
export async function applyBackupData(data,opts={}){
  const result={tabs:0,skippedTabs:0,versions:0,versionSkipped:0,versionFailed:0};
  const map=draftMapOf(data);
  const taken=new Set(listTabs().map(t=>t.path).filter(Boolean));
  const session=sanitizeSession(data&&data.session);
  const tabs=session&&session.tabs.length?session.tabs:[];
  const maxTabs=opts.maxTabs||20;
  for(let i=0;i<tabs.length&&i<maxTabs;i++){
    const tab=tabs[i];
    const draft=tabDraft(data,tab,map,i);
    const md=draft&&typeof draft.md==='string'?draft.md:'';
    if(!md&&!tab.filename){result.skippedTabs++;continue;}
    const path=uniquePath(tab.currentPath,taken);
    const doc=openInTab({filename:tab.filename||'导入的文档.md',path,md});
    if(!doc){result.skippedTabs++;continue;}
    doc.mode='render';
    doc.dirty=!!(draft&&draft.dirty);
    doc.lastSavedMd=doc.dirty?null:md;
    doc.view=null;doc.welcome=false;
    if(draft&&draft.eol)doc.eol=draft.eol;
    if(draft&&draft.encoding)doc.encoding=draft.encoding;
    saveDraftForDoc(doc);
    if(activeDoc()&&activeDoc().id===doc.id){
      State.dirty=doc.dirty;State.lastSavedMd=doc.lastSavedMd;updateFileStatus();
    }
    taken.add(path||doc.currentPath||'');
    result.tabs++;
  }
  const versions=await importVersions(data&&data.versions);
  result.versions=versions.imported;
  result.versionSkipped=versions.skipped;
  result.versionFailed=versions.failed;
  saveSession();
  return result;
}

export async function importBackupText(text,opts={}){
  const parsed=parseBackupText(text);
  if(!parsed.ok){
    toast('备份文件无效：'+(parsed.errors[0]||'未知错误'),6000);
    return {ok:false,errors:parsed.errors,stats:parsed.stats};
  }
  const stats=parsed.stats;
  const message=`将导入 ${stats.tabs} 个标签、${stats.drafts} 份草稿、${stats.versions} 个版本。\n\n当前标签不会被删除；同名路径会作为新标签打开，偏好设置不会被覆盖。继续吗？`;
  if(!opts.skipConfirm&&typeof confirm==='function'&&!confirm(message))return {ok:false,cancelled:true,stats};
  const result=await applyBackupData(parsed.data,opts);
  toast(`备份导入完成：新增 ${result.tabs} 个标签，合并 ${result.versions} 个版本${result.versionFailed?'（'+result.versionFailed+' 个版本失败）':''}`,6500);
  return {ok:true,stats,result};
}

export function pickBackupFile(){
  const input=document.createElement('input');
  input.type='file';input.accept='.json,application/json';input.style.display='none';
  input.onchange=async()=>{
    const file=input.files&&input.files[0];
    try{
      if(file)await importBackupText(await file.text());
    }catch(e){
      warnLog('读取备份失败:',e);toast('读取备份失败，请重试',5000);
    }finally{input.remove();}
  };
  document.body.appendChild(input);input.click();
}
