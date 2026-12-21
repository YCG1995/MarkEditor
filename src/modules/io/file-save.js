/* io/file-save.js — 保存句柄恢复与单文件写盘（保存锁、序号与外部修改检测保持原时序）。 */
import { State, persistedMd, nextSaveSeq, saveSeqStillCurrent, commitSaveSeq, withSaveLock, markSavedContent, toast, recentAll, ensureHandlePermission, idbDraftClear } from '../core.js';
import { encodeForSave } from './encoding.js';
import { saveDraft } from './drafts.js';
import { snapshotVersion } from './version-snapshots.js';
import { download } from '../export/shared.js';

/* 保存前恢复原文件句柄：刷新/会话恢复后 State.fileHandle 可能丢失，但 IndexedDB
   里仍保留最近文件句柄；按文件名/路径找回，避免 Ctrl+S 退化成下载。 */
export async function resolveSaveHandle(){
  if(State.fileHandle)return State.fileHandle;
  if(State.workspaceRoot&&State.currentPath){
    try{
      const parts=String(State.currentPath).split('/').filter(Boolean);
      const name=parts.pop();
      let dir=State.workspaceRoot;
      for(const part of parts)dir=await dir.getDirectoryHandle(part);
      const fh=await dir.getFileHandle(name);
      if(await ensureHandlePermission(fh,'readwrite',true)){State.fileHandle=fh;return fh;}
    }catch(e){/* 路径失效时继续尝试最近文件句柄 */}
  }
  const name=State.filename||'';
  if(!name)return null;
  const records=await recentAll('file');
  for(const rec of records){
    if(!rec.handle)continue;
    if(rec.name!==name&&rec.path!==State.currentPath)continue;
    try{
      if(await ensureHandlePermission(rec.handle,'readwrite',true)){
        State.fileHandle=rec.handle;
        State.lastSavedMtime=0;
        return rec.handle;
      }
    }catch(e){}
  }
  return null;
}
export async function fileSave(saveAs){
  const md=persistedMd();
  // 取号放在选择器之前：并发保存按“发起顺序”判定新旧，而不是按 createWritable 返回顺序。
  let seq=nextSaveSeq(),handle=saveAs?null:await resolveSaveHandle();
  if(window.showSaveFilePicker&&(!handle||saveAs)){
    try{
      handle=await window.showSaveFilePicker({suggestedName:State.filename,types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown','.txt']}}]});
    }catch(e){if(e&&e.name==='AbortError')return;handle=null;}
  }
  if(handle&&handle.createWritable){
    try{
      await withSaveLock(handle, async()=>{
        // 写入前检测外部修改，避免静默覆盖其他编辑器的改动
        if(!saveAs&&State.lastSavedMtime){
          try{
            const before=await handle.getFile();
            if(before.lastModified!==State.lastSavedMtime){
              const same=State.lastSavedMd!=null&&before.text?((await before.text()).replace(/\r\n/g,'\n')===State.lastSavedMd):false;
              if(!same&&!confirm('文件已被其他程序修改，继续保存会覆盖外部改动。\n确定覆盖吗？'))return;
            }
          }catch(e){}
        }
        const writable=await handle.createWritable();
        await writable.write(encodeForSave(md));
        // 新保存已完成时，旧写盘即使晚返回也不能 close 覆盖新内容。
        if(!saveSeqStillCurrent(seq)){try{if(writable.abort)await writable.abort();}catch(e){}return;}
        await writable.close();
        const mtime=(await handle.getFile()).lastModified;
        if(!commitSaveSeq(seq))return;
        State.fileHandle=handle;State.filename=handle.name||State.filename;
        State.lastSavedMtime=mtime;
        State.autosavePaused=false;
        markSavedContent(md);saveDraft();idbDraftClear();
        // 版本快照不阻塞保存关键路径：IDB 写入慢时不延长用户等待，也不影响 dirty 竞态判定
        void snapshotVersion('手动保存',md);
        if(State.encoding==='gb18030')toast('已保存 '+State.filename+'（编码已转为 UTF-8）',3200);
        else toast('已写入 '+State.filename);
        return;
      });
      return;
    }catch(e){
      // 旧保存失败/晚返回时不能回退下载旧内容，交给最新保存处理。
      if(!saveSeqStillCurrent(seq))return;
      toast('无法直接写入原文件，将改为下载保存',3000);
    }
  }
  let name=State.filename;
  if(saveAs&&!window.showSaveFilePicker){const v=prompt('文件名',name);if(v===null)return;name=/\.(md|markdown|txt)$/i.test(v)?v:v+'.md';State.filename=name;}
  if(!commitSaveSeq(seq))return;
  download(name,'text/markdown;charset=utf-8',encodeForSave(md));markSavedContent(md);saveDraft();idbDraftClear();toast('已下载 '+name);
  void snapshotVersion('手动保存',md);
}