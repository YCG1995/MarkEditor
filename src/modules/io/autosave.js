/* 自动保存到磁盘：只负责防抖、权限检查与写入，不处理草稿工作区。 */
import { State, toast, ensureHandlePermission, persistedMd, markSavedContent, updateFileStatus, log, warnLog, $, nextSaveSeq, saveSeqStillCurrent, commitSaveSeq, withSaveLock } from '../core.js';
import { activeDoc } from '../doc-model.js';
import { encodeForSave } from './encoding.js';
import { maybeAutoSnapshot } from './version-snapshots.js';
/* ---------- 自动保存到磁盘 ----------
   仅在已有可写文件句柄、设置开启、且存在真实修改时触发；静默写入，不打断输入。
   写入前比对 lastModified：文件被外部编辑器改过则暂停自动保存，避免无声覆盖。 */
export function scheduleAutoSave(){
  if(!State.fileHandle||!State.dirty)return;
  if(State.autosavePaused)return;
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoSave===false)return;
  const docId=activeDoc()&&activeDoc().id;
  clearTimeout(State.autoSaveTimer);
  State.autoSaveTimer=setTimeout(()=>{
    if(!activeDoc()||activeDoc().id!==docId)return;
    autoSaveToDisk(docId);
  },6000);
}
export async function autoSaveToDisk(expectedDocId){
  if(expectedDocId&&(!activeDoc()||activeDoc().id!==expectedDocId))return false;
  if(!State.fileHandle||!State.dirty||State.autosavePaused)return false;
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoSave===false)return false;
  const doc=activeDoc();
  const handle=State.fileHandle;
  // 自动保存按触发顺序取号；即使写盘被延后，也不会覆盖更晚发起的手动保存。
  const seq=nextSaveSeq();
  try{
    return await withSaveLock(handle, async()=>{
      // 等锁期间可能已被手动保存清掉 dirty，不能再用旧内容覆盖。
      if(!State.dirty||State.autosavePaused||State.fileHandle!==handle)return false;
      if(!(await ensureHandlePermission(handle,'readwrite',false)))return false;
      if(activeDoc()!==doc)return false;
      const before=await handle.getFile();
      if(State.lastSavedMtime&&before.lastModified!==State.lastSavedMtime){
        State.autosavePaused=true;
        toast('检测到文件已被其他程序修改，已暂停自动保存；请手动保存并确认保留哪个版本',6500);
        return false;
      }
      const md=persistedMd();
      if(md===State.lastSavedMd){State.dirty=false;updateFileStatus();return false;}
      const writable=await handle.createWritable();
      await writable.write(encodeForSave(md));
      // 过期自动保存不能 close 覆盖更新的手动保存。
      if(!saveSeqStillCurrent(seq)){try{if(writable.abort)await writable.abort();}catch(e){}return false;}
      await writable.close();
      const mtime=(await handle.getFile()).lastModified;
      if(!commitSaveSeq(seq))return false;
      if(activeDoc()!==doc){
        // 写盘期间切换了标签：文件内容已正确落盘，但不能再改活动文档的 dirty/rev
        doc.lastSavedMtime=mtime;
        doc.dirty=md!==doc.lastSavedMd;return true;
      }
      State.lastSavedMtime=mtime;
      State.lastAutoSaveAt=Date.now();
      markSavedContent(md);
      // 自动快照独立节流（10 分钟），不阻塞磁盘写入后的状态更新
      void maybeAutoSnapshot(md);
      // 状态栏短暂显示保存成功，让用户确认自动保存确实生效（不弹 toast 打断写作）
      const se=$('#st-file');
      if(se){se.textContent='✓ 已自动保存';setTimeout(()=>{updateFileStatus();},1600);}
      log('自动保存完成:',State.filename,md.length,'字符');
      return true;
    });
  }catch(e){warnLog('自动保存失败:',e);return false;}
}