/* 回收站 UI：列表、恢复、彻底删除。真正的工作区读写由 io/trash.js 负责。 */
import { $, escapeHtml, State, toast } from '../core.js';
import { showModal, closeModal } from './menus.js';
import { refreshFileTree } from '../io/workspace.js';
import {
  clearTrashRecords, deleteTrashRecord, getTrashRecord, listTrashRecords, restoreTrashRecord,
} from '../io/trash.js';

let bound=false;
function fmtBytes(n){
  const v=Number(n)||0;
  if(v<1024)return v+' B';
  if(v<1024*1024)return (v/1024).toFixed(1)+' KB';
  return (v/1024/1024).toFixed(1)+' MB';
}
function fmtTime(ts){try{return new Date(Number(ts)||Date.now()).toLocaleString('zh-CN',{hour12:false});}catch(e){return '';}}
function iconOf(item){return item.kind==='directory'?'📁':'📄';}
export function renderTrashList(items){
  const host=$('#trash-list');
  if(!host)return;
  if(!items||!items.length){host.innerHTML='<div class="trash-empty">回收站是空的。删除的文件会先放在这里。</div>';return;}
  host.innerHTML=items.map(item=>{
    const meta=[item.path||item.name,fmtTime(item.ts),(item.fileCount||0)+' 个文件',fmtBytes(item.bytes)].filter(Boolean).join(' · ');
    return '<div class="trash-item" data-id="'+escapeHtml(item.id)+'">'+
      '<div class="trash-main"><div class="trash-name">'+iconOf(item)+' '+escapeHtml(item.name)+'</div>'+
      '<div class="trash-meta" title="'+escapeHtml(item.path||'')+'">'+escapeHtml(meta)+'</div></div>'+
      '<div class="trash-actions"><button class="btn" data-trash-act="restore">恢复</button>'+
      '<button class="btn danger" data-trash-act="delete">彻底删除</button></div></div>';
  }).join('');
}
export async function refreshTrashUi(){
  renderTrashList(await listTrashRecords());
}
export async function openTrash(){
  await refreshTrashUi();
  showModal('#trash-modal');
}
async function restoreOne(id){
  if(!State.workspaceRoot){toast('请先打开工作区，再恢复文件');return;}
  const item=await getTrashRecord(id);
  if(!item){toast('回收站记录不存在');await refreshTrashUi();return;}
  if(!confirm('恢复 "'+item.name+'"？\n若原位置已有同名文件，将被覆盖。'))return;
  try{
    const res=await restoreTrashRecord(State.workspaceRoot,item,'overwrite');
    await deleteTrashRecord(id);
    toast('已恢复 '+item.name+(res.failed?'（部分文件失败）':''));
    await refreshFileTree();await refreshTrashUi();
  }catch(e){toast('恢复失败：'+(e.message||e));}
}
async function deleteOne(id){
  const item=await getTrashRecord(id);
  if(!item)return;
  if(!confirm('彻底删除 "'+item.name+'"？此操作不可撤销。'))return;
  try{await deleteTrashRecord(id);toast('已彻底删除');await refreshTrashUi();}
  catch(e){toast('删除失败：'+(e.message||e));}
}
export async function clearTrashWithConfirm(){
  if(!confirm('清空回收站？所有文件将无法恢复。'))return;
  try{await clearTrashRecords();toast('回收站已清空');await refreshTrashUi();}
  catch(e){toast('清空失败：'+(e.message||e));}
}
export function bindTrashUi(){
  if(bound)return;
  bound=true;
  const open=$('#trash-open');if(open)open.addEventListener('click',()=>openTrash());
  const close=$('#trash-close');if(close)close.addEventListener('click',()=>closeModal('#trash-modal'));
  const clear=$('#trash-clear');if(clear)clear.addEventListener('click',()=>clearTrashWithConfirm());
  const list=$('#trash-list');
  if(list)list.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-trash-act]');if(!btn)return;
    const row=btn.closest('[data-id]');if(!row)return;
    const id=row.getAttribute('data-id');
    if(btn.getAttribute('data-trash-act')==='restore')await restoreOne(id);
    else await deleteOne(id);
  });
  const mask=$('#trash-modal');
  if(mask)mask.addEventListener('click',e=>{if(e.target===mask)closeModal('#trash-modal');});
}
