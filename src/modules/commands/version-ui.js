/* 版本历史面板：列表、预览、恢复、删除。UI 只操作当前 State 对应文档。 */
import { $, State, toast, persistedMd, markDirty } from '../core.js';
import { loadMarkdown } from '../parser.js';
import { contentHash, listVersions, getVersion, deleteVersion, clearVersions } from '../version-history.js';
import { currentDocKey, snapshotVersion, forgetSnapshotClock } from '../io/version-snapshots.js';

let currentItems=[];
let selectedId='';

function pad(n){return String(n).padStart(2,'0');}
export function formatVersionTime(ts){
  const d=new Date(ts||0);
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes());
}
export function formatVersionBytes(n){
  const v=Number(n)||0;
  if(v<1024)return v+' B';
  if(v<1024*1024)return (v/1024).toFixed(1)+' KB';
  return (v/1024/1024).toFixed(1)+' MB';
}

function emptyState(){
  const div=document.createElement('div');div.className='version-empty';
  div.innerHTML='当前文档还没有历史版本。<br>保存文件后会自动记录，也可点击“立即创建快照”。';
  return div;
}

function renderList(items){
  const box=$('#version-list');if(!box)return;
  box.innerHTML='';
  if(!items.length){box.appendChild(emptyState());return;}
  items.forEach(item=>{
    const row=document.createElement('div');
    row.className='version-item'+(item.id===selectedId?' active':'');
    row.dataset.id=item.id;

    const main=document.createElement('button');main.className='version-main';main.type='button';
    const time=document.createElement('span');time.className='version-time';time.textContent=formatVersionTime(item.ts);
    const label=document.createElement('span');label.className='version-label';label.textContent=item.label||'快照';
    const size=document.createElement('span');size.className='version-size';size.textContent=formatVersionBytes(item.bytes);
    main.append(time,label,size);main.addEventListener('click',()=>previewVersion(item.id));

    const actions=document.createElement('span');actions.className='version-actions';
    const restore=document.createElement('button');restore.className='btn btn-sm';restore.type='button';restore.textContent='恢复';restore.dataset.act='restore';restore.dataset.id=item.id;
    const del=document.createElement('button');del.className='btn btn-sm';del.type='button';del.textContent='删除';del.dataset.act='delete';del.dataset.id=item.id;
    actions.append(restore,del);
    row.append(main,actions);
    box.appendChild(row);
  });
}

export async function refreshVersionList(){
  const items=await listVersions(currentDocKey());
  currentItems=items;
  if(selectedId&&!items.some(v=>v.id===selectedId)){
    selectedId='';clearPreview();
  }
  renderList(items);
  const name=$('#version-doc-name');if(name)name.textContent=State.filename||'untitled.md';
  return items;
}

function clearPreview(){
  const pre=$('#version-preview');if(pre)pre.textContent='';
  const meta=$('#version-preview-meta');if(meta)meta.textContent='选择左侧版本查看内容';
}

export async function previewVersion(id){
  let rec=null;
  try{rec=await getVersion(id);}catch(e){toast('版本读取失败：'+(e&&e.message?e.message:e));return null;}
  if(!rec)return null;
  selectedId=id;
  document.querySelectorAll('#version-list .version-item').forEach(el=>el.classList.toggle('active',el.dataset.id===id));
  const meta=$('#version-preview-meta');
  if(meta)meta.textContent=formatVersionTime(rec.ts)+' · '+rec.label+' · '+formatVersionBytes(rec.bytes);
  const pre=$('#version-preview');
  if(pre){
    const limit=200000;
    pre.textContent=rec.md.length>limit?rec.md.slice(0,limit)+'\n\n…（预览已截断，恢复仍使用完整内容）':rec.md;
    pre.scrollTop=0;
  }
  return rec;
}

export async function restoreVersion(id){
  let rec=null;
  try{rec=await getVersion(id);}catch(e){toast('版本读取失败，原正文未改变：'+(e&&e.message?e.message:e));return false;}
  if(!rec){toast('版本不存在或已损坏');return false;}
  const current=persistedMd();
  if(contentHash(current)===rec.hash){
    toast('当前内容与该版本一致，无需恢复');return false;
  }
  if(!confirm('恢复将覆盖当前编辑区内容。\n恢复前会自动保存一份“恢复前备份”，确定继续吗？'))return false;
  try{
    await snapshotVersion('恢复前备份',current);
    loadMarkdown(rec.md);
  }catch(e){
    toast('版本恢复失败，原正文未改变：'+(e&&e.message?e.message:e));
    return false;
  }
  markDirty();
  $('#version-modal').classList.remove('show');
  toast('已恢复 '+formatVersionTime(rec.ts)+' 的版本，按 Ctrl+S 保存到磁盘',4200);
  return true;
}

export async function deleteVersionById(id){
  if(!confirm('确定删除这个版本快照吗？此操作不可撤销。'))return false;
  const ok=await deleteVersion(id);
  if(ok){
    if(selectedId===id){selectedId='';clearPreview();}
    await refreshVersionList();
    toast('已删除版本');
  }
  return ok;
}

export async function clearVersionHistory(){
  const key=currentDocKey();
  const items=await listVersions(key);
  if(!items.length){toast('当前文档没有历史版本');return 0;}
  if(!confirm('确定清空当前文档的全部 '+items.length+' 个版本吗？此操作不可撤销。'))return 0;
  const n=await clearVersions(key);
  forgetSnapshotClock(key);
  selectedId='';clearPreview();await refreshVersionList();
  toast('已清空 '+n+' 个版本');
  return n;
}

export async function createSnapshotNow(){
  const res=await snapshotVersion('手动快照',persistedMd());
  if(!res||!res.ok){toast('快照创建失败，请检查浏览器存储空间');return false;}
  if(res.skipped){toast('内容与最新版本一致，未重复创建');return false;}
  await refreshVersionList();
  toast('已创建版本快照');
  return true;
}

export async function openVersionHistory(){
  const modal=$('#version-modal');if(!modal)return;
  bindVersionUi();
  selectedId='';clearPreview();
  const name=$('#version-doc-name');if(name)name.textContent=State.filename||'untitled.md';
  modal.classList.add('show');
  await refreshVersionList();
}

export function closeVersionHistory(){
  const modal=$('#version-modal');if(modal)modal.classList.remove('show');
}

/* 事件绑定保持幂等：每次打开时重设 onclick，避免模块重复初始化叠加监听。 */
export function bindVersionUi(){
  const list=$('#version-list');
  if(list)list.onclick=e=>{
    const btn=e.target.closest('button[data-act]');if(!btn)return;
    if(btn.dataset.act==='restore')restoreVersion(btn.dataset.id);
    else if(btn.dataset.act==='delete')deleteVersionById(btn.dataset.id);
  };
  const snap=$('#version-snapshot');
  if(snap)snap.onclick=()=>createSnapshotNow();
  const clear=$('#version-clear');
  if(clear)clear.onclick=()=>clearVersionHistory();
}
