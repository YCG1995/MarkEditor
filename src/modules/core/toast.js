/* core/toast.js — 轻量提示条。 */
import { $ } from './dom.js';

export function toast(msg,ms=1800){
  const w=$('#toast-wrap');const t=document.createElement('div');t.className='toast';t.textContent=msg;w.appendChild(t);
  setTimeout(()=>{t.style.opacity='0';t.style.transition='opacity .3s';setTimeout(()=>t.remove(),320)},ms);
}