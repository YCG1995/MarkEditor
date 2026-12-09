/* 本地数据备份：导出会话/草稿/版本历史/工作区文件，导入时追加标签、合并版本，
   并在恢复工作区前预览冲突（新增/冲突/相同）。偏好设置不会被覆盖。 */
import { APP_VERSION, $, State, escapeHtml, toast, warnLog, updateFileStatus } from './core.js';
import { download } from './export/shared.js';
import { activeDoc } from './doc-model.js';
import { listTabs, openInTab, saveSession } from './tabs.js';
import { saveDraftForDoc } from './io/drafts.js';
import { refreshFileTree } from './io/workspace.js';
import { exportAllVersions, importVersions } from './version-history.js';
import {
  backupFilename, buildBackupPayload, collectDrafts, parseBackupText, sanitizeSession, sanitizeWorkspace,
} from './backup-format.js';
import {
  previewWorkspaceRestore, restoreWorkspaceSnapshot, snapshotWorkspace,
} from './workspace-snapshot.js';

export async function collectWorkspaceBackup(){
  if(!State.workspaceRoot)return null;
  try{
    const snapshot=await snapshotWorkspace(State.workspaceRoot);
    if(snapshot.truncated)toast('工作区文件较多，备份包已截断；请检查文件数量/体积',7000);
    return snapshot;
  }catch(e){warnLog('读取工作区备份失败:',e);toast('读取工作区文件失败，备份将不包含工作区',6000);return null;}
}

export async function exportBackup(){
  try{
    const session=saveSession();
    const workspace=await collectWorkspaceBackup();
    const payload=buildBackupPayload({
      appVersion:APP_VERSION,
      session,
      drafts:collectDrafts(),
      versions:await exportAllVersions(),
      workspace,
    });
    const text=JSON.stringify(payload,null,2);
    download(backupFilename(),'application/json;charset=utf-8',text);
    const tabs=payload.session?payload.session.tabs.length:0;
    const files=payload.workspace?payload.workspace.files.length:0;
    toast(`已导出备份：${tabs} 个标签、${payload.drafts.length} 份草稿、${payload.versions.length} 个版本、${files} 个工作区文件`,7000);
    return payload;
  }catch(e){
    warnLog('导出备份失败:',e);
    toast('导出备份失败，请查看控制台',5000);
    return null;
  }
}

function restoreLabel(status){
  return status==='new'?'新增':status==='conflict'?'冲突':'相同';
}
export function renderWorkspaceRestorePreview(preview){
  const host=$('#workspace-restore-list');
  const summary=$('#workspace-restore-summary');
  if(summary){
    const c=preview&&preview.counts||{};
    summary.textContent=`新增 ${c.new||0} 个，冲突 ${c.conflict||0} 个，内容相同 ${c.same||0} 个（共 ${preview?preview.total:0} 个文件）。冲突文件选择“跳过”时保留磁盘现有版本。`;
  }
  if(!host)return;
  const list=(preview&&preview.plan||[]).filter(p=>p.status!=='same').slice(0,100);
  host.innerHTML=list.length?list.map(p=>{
    return '<div class="restore-row"><span class="restore-status '+p.status+'">'+restoreLabel(p.status)+'</span><span class="restore-path" title="'+escapeHtml(p.path)+'">'+escapeHtml(p.path)+'</span></div>';
  }).join(''):'<div class="restore-empty">没有需要写入的文件。</div>';
}
function askRestoreMode(preview){
  const modal=$('#workspace-restore-modal');
  if(!modal)return Promise.resolve(null);
  renderWorkspaceRestorePreview(preview);
  return new Promise(resolve=>{
    const finish=mode=>{
      modal.classList.remove('show');
      modal.onclick=null;
      modal.querySelectorAll('[data-restore-mode]').forEach(b=>b.onclick=null);
      resolve(mode);
    };
    modal.querySelectorAll('[data-restore-mode]').forEach(b=>{b.onclick=()=>finish(b.getAttribute('data-restore-mode'));});
    modal.onclick=e=>{if(e.target===modal||e.target.closest('[data-restore-cancel]'))finish(null);};
    modal.classList.add('show');
  });
}
export async function restoreWorkspaceBackup(workspace,mode='skip'){
  if(!State.workspaceRoot)throw new Error('请先打开工作区');
  const snap=sanitizeWorkspace(workspace);
  if(!snap||!snap.files.length)return {written:0,skipped:0,conflict:0,failed:0,total:0};
  const res=await restoreWorkspaceSnapshot(State.workspaceRoot,snap.files,{mode});
  await refreshFileTree();
  return res;
}
export async function offerWorkspaceRestore(workspace){
  if(!State.workspaceRoot)return {skipped:true,reason:'no-workspace'};
  const snap=sanitizeWorkspace(workspace);
  if(!snap||!snap.files.length)return {skipped:true,reason:'empty'};
  const preview=await previewWorkspaceRestore(State.workspaceRoot,snap.files);
  const mode=await askRestoreMode(preview);
  if(!mode)return {cancelled:true,preview};
  const res=await restoreWorkspaceBackup(snap,mode);
  toast(`工作区恢复完成：写入 ${res.written} 个，跳过 ${res.skipped} 个${res.failed?'，失败 '+res.failed+' 个':''}`,7000);
  return {...res,preview};
}

function draftMapOf(data){  const map=new Map();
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
  const result={tabs:0,skippedTabs:0,versions:0,versionSkipped:0,versionFailed:0,workspaceFiles:0};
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
  const message=`将导入 ${stats.tabs} 个标签、${stats.drafts} 份草稿、${stats.versions} 个版本${stats.files?`、${stats.files} 个工作区文件`:''}。\n\n当前标签不会被删除；同名路径会作为新标签打开，偏好设置不会被覆盖。继续吗？`;
  if(!opts.skipConfirm&&typeof confirm==='function'&&!confirm(message))return {ok:false,cancelled:true,stats};
  const result=await applyBackupData(parsed.data,opts);
  let workspaceResult=null;
  const workspace=sanitizeWorkspace(parsed.data&&parsed.data.workspace);
  if(workspace&&workspace.files.length){
    if(workspace.truncated)toast('备份中的工作区文件列表曾被截断，仅能恢复已包含的文件',7000);
    if(opts.skipWorkspaceRestore)workspaceResult={skipped:true,reason:'option'};
    else if(!State.workspaceRoot)toast(`备份包含 ${workspace.files.length} 个工作区文件；打开工作区后可再次导入恢复`,7000);
    else{
      try{workspaceResult=await offerWorkspaceRestore(workspace);}
      catch(e){warnLog('恢复工作区失败:',e);toast('工作区文件恢复失败：'+(e.message||e),7000);}
    }
    result.workspaceFiles=workspaceResult&&workspaceResult.written||0;
  }
  toast(`备份导入完成：新增 ${result.tabs} 个标签，合并 ${result.versions} 个版本${result.versionFailed?'（'+result.versionFailed+' 个版本失败）':''}`,6500);
  return {ok:true,stats,result,workspace:workspaceResult};
}

export function pickBackupFile(){
  const input=document.createElement('input');
  input.type='file';input.accept='.json,application/json';input.style.display='none';
  let settled=false;
  const cleanup=()=>{if(settled)return;settled=true;input.remove();};
  // 用户取消系统文件选择器时浏览器不会触发 change；监听 cancel 清理隐藏 input，避免反复取消后 DOM 泄漏。
  input.addEventListener('cancel',cleanup,{once:true});
  input.onchange=async()=>{
    const file=input.files&&input.files[0];
    try{
      if(file)await importBackupText(await file.text());
    }catch(e){
      warnLog('读取备份失败:',e);toast('读取备份失败，请重试',5000);
    }finally{cleanup();}
  };
  document.body.appendChild(input);input.click();
}
