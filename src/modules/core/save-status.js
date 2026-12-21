/* core/save-status.js — dirty/保存序号/写盘锁与文件状态栏更新。 */
import { State, persistedMd } from './state.js';
import { $, $$ } from './dom.js';

// 已处于 dirty 状态时只失效序列化缓存，避免每次按键都做状态栏/文件树 DOM 查询
export function markDirty(){State._astSource=null;State._serDirty=true;State.rev++;if(State.dirty)return;State.dirty=true;updateFileStatus();}
/* rev 用于保存竞态：只有写盘期间没有新修改（rev 未变）才清除 dirty。旧调用不传 rev 时按当前值处理。 */
export function markSaved(md=persistedMd(),rev=State.rev){State.lastSavedMd=md;if(rev===State.rev)State.dirty=false;updateFileStatus();}
/* 同一个文件句柄的写盘串行化：避免两个 createWritable 同时关闭时旧内容后来居上。
   不同句柄互不阻塞，保存到不同文件仍可并行。 */
const _saveLocks=new WeakMap();
export function withSaveLock(handle,task){
  if(!handle||typeof task!=='function')return Promise.resolve().then(task);
  const prev=_saveLocks.get(handle)||Promise.resolve();
  const run=prev.catch(()=>{}).then(task);
  _saveLocks.set(handle,run);
  run.catch(()=>{}).finally(()=>{if(_saveLocks.get(handle)===run)_saveLocks.delete(handle);});
  return run;
}
/* 写盘完成后按“当前内容是否仍等于写入内容”判定 dirty：
   后台重排/重绘可能只增加 rev 而不改内容，不能因此误报未保存；真正的新编辑仍保持 dirty。 */
export function markSavedContent(md=persistedMd()){State.lastSavedMd=md;State.dirty=persistedMd()!==md;updateFileStatus();}
export function updateFileStatus(){
  const el=$('#st-file');if(!el)return;
  el.textContent=(State.dirty?'● ':'')+State.filename;
  el.title=(State.currentPath?State.currentPath+' · ':'')+(State.dirty?'有尚未写入磁盘的修改':'已保存到磁盘；点击重命名');
  const eol=$('#st-eol');
  if(eol){const name=State.eol==='crlf'?'CRLF':'LF';eol.textContent=name;eol.title='当前文档换行符：'+name+'；点击切换';}
  $$('#file-tree .tree-row.file.active').forEach(row=>row.classList.toggle('dirty',State.dirty));
  try{document.dispatchEvent(new CustomEvent('me:doc-status'));}catch(e){}
}
export function confirmDiscard(){return !State.dirty||confirm('当前文档有尚未保存到磁盘的修改，确定继续吗？');}