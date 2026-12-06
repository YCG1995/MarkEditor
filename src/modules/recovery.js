/* 异常退出检测：启动时读取上次是否留下运行标记；如果有未保存内容，
   在标签恢复完成后给出“保留内容 / 查看版本历史”的恢复入口，而不是静默加载。 */
import { $, State, lsGet, lsSet, lsRemove, escapeHtml, toast } from './core.js';
import { DocStore, activeDoc } from './doc-model.js';

export const RUNNING_KEY='me-running';
let crashSuspected=false;
let shown=false;

export function beginSession(){
  const previous=lsGet(RUNNING_KEY);
  crashSuspected=previous==='1';
  lsSet(RUNNING_KEY,'1');
  return crashSuspected;
}
export function endSession(){lsRemove(RUNNING_KEY);}
export function crashRecoverySuspected(){return crashSuspected;}
export function bindRecoveryLifecycle(){
  window.addEventListener('pagehide',endSession);
}
export function recoveryCandidates(){
  const docs=(DocStore.docs||[]).filter(d=>d&&d.dirty&&String(d.md||'').trim());
  if(!docs.length){
    const d=activeDoc();
    if(d&&State.dirty&&String(d.md||'').trim())docs.push(d);
  }
  return docs.map(d=>({id:d.id,filename:d.filename||State.filename||'untitled.md',path:d.currentPath||'',chars:String(d.md||'').length}));
}
export function renderRecoverySummary(docs){
  const host=$('#recovery-summary');
  if(!host)return;
  host.innerHTML=docs.length?docs.slice(0,8).map(d=>{
    return '<div class="recovery-row"><span class="recovery-name">'+escapeHtml(d.filename)+'</span>'+
      '<span class="recovery-meta">'+escapeHtml(d.path||'未保存到磁盘')+' · '+d.chars+' 字符</span></div>';
  }).join(''):'<div class="recovery-empty">没有检测到未保存的正文。</div>';
}
export function offerCrashRecovery(){
  if(!crashSuspected||shown)return false;
  const docs=recoveryCandidates();
  if(!docs.length){endSession();return false;}
  const modal=$('#recovery-modal');
  if(!modal){endSession();return false;}
  shown=true;
  renderRecoverySummary(docs);
  const keep=$('#recovery-keep');
  if(keep)keep.onclick=()=>{modal.classList.remove('show');toast('已保留当前标签内容，请尽快保存到磁盘',4000);};
  const history=$('#recovery-history');
  if(history)history.onclick=()=>{modal.classList.remove('show');window.dispatchEvent(new CustomEvent('me:recovery-history'));};
  modal.onclick=e=>{if(e.target===modal||e.target.closest('[data-recovery-close]'))modal.classList.remove('show');};
  modal.classList.add('show');
  return true;
}
