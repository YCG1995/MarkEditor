/* 自动保存到磁盘：只负责防抖、权限检查与写入，不处理草稿工作区。 */
import { State, toast, ensureHandlePermission, persistedMd, markSaved, updateFileStatus, log, warnLog, $ } from '../core.js';
import { encodeForSave } from './encoding.js';
import { maybeAutoSnapshot } from './version-snapshots.js';
/* ---------- 自动保存到磁盘 ----------
   仅在已有可写文件句柄、设置开启、且存在真实修改时触发；静默写入，不打断输入。
   写入前比对 lastModified：文件被外部编辑器改过则暂停自动保存，避免无声覆盖。 */
export function scheduleAutoSave(){
  if(!State.fileHandle||!State.dirty)return;
  if(State.autosavePaused)return;
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoSave===false)return;
  clearTimeout(State.autoSaveTimer);
  State.autoSaveTimer=setTimeout(()=>{autoSaveToDisk();},6000);
}
export async function autoSaveToDisk(){
  if(!State.fileHandle||!State.dirty||State.autosavePaused)return false;
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoSave===false)return false;
  try{
    if(!(await ensureHandlePermission(State.fileHandle,'readwrite',false)))return false;
    const before=await State.fileHandle.getFile();
    if(State.lastSavedMtime&&before.lastModified!==State.lastSavedMtime){
      State.autosavePaused=true;
      toast('检测到文件已被其他程序修改，已暂停自动保存；请手动保存并确认保留哪个版本',6500);
      return false;
    }
    const md=persistedMd();
    const rev=State.rev;
    if(md===State.lastSavedMd){State.dirty=false;updateFileStatus();return false;}
    const writable=await State.fileHandle.createWritable();
    await writable.write(encodeForSave(md));await writable.close();
    State.lastSavedMtime=(await State.fileHandle.getFile()).lastModified;
    State.lastAutoSaveAt=Date.now();
    markSaved(md,rev);
    // 自动快照独立节流（10 分钟），不阻塞磁盘写入后的状态更新
    void maybeAutoSnapshot(md);
    // 状态栏短暂显示保存成功，让用户确认自动保存确实生效（不弹 toast 打断写作）
    const se=$('#st-file');
    if(se){se.textContent='✓ 已自动保存';setTimeout(()=>{updateFileStatus();},1600);}
    log('自动保存完成:',State.filename,md.length,'字符');
    return true;
  }catch(e){warnLog('自动保存失败:',e);return false;}
}