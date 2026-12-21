/* features/lightbox.js — 图片灯箱状态、渲染与交互事件绑定。 */
import { $ } from '../core.js';

/* 灯箱 */
export const Lightbox={scale:1,x:0,y:0,drag:false,px:0,py:0};
export function renderLightbox(){const img=$('#lightbox-img');img.style.transform='translate('+Lightbox.x+'px,'+Lightbox.y+'px) scale('+Lightbox.scale+')';$('#lightbox-zoom').textContent=Math.round(Lightbox.scale*100)+'%';}
export function resetLightbox(){Lightbox.scale=1;Lightbox.x=0;Lightbox.y=0;renderLightbox();}
export function openLightbox(src){$('#lightbox-img').src=src;resetLightbox();$('#lightbox').classList.add('show');}
export function closeLightbox(){$('#lightbox').classList.remove('show');Lightbox.drag=false;}

export function bindLightboxEvents(){
  $('#lightbox').addEventListener('click',e=>{if(e.target.id==='lightbox')closeLightbox();});
  $('#lightbox').addEventListener('dblclick',e=>{if(e.target.id==='lightbox-img'){e.preventDefault();resetLightbox();}});
  $('#lightbox').addEventListener('wheel',e=>{
    e.preventDefault();const old=Lightbox.scale,next=Math.max(.1,Math.min(8,old*Math.exp(-e.deltaY*.0015)));if(next===old)return;
    const cx=window.innerWidth/2,cy=window.innerHeight/2,rx=e.clientX-cx,ry=e.clientY-cy;
    Lightbox.x=rx-(rx-Lightbox.x)*(next/old);Lightbox.y=ry-(ry-Lightbox.y)*(next/old);Lightbox.scale=next;renderLightbox();
  },{passive:false});
  $('#lightbox-img').addEventListener('pointerdown',e=>{e.preventDefault();Lightbox.drag=true;Lightbox.px=e.clientX;Lightbox.py=e.clientY;$('#lightbox').classList.add('dragging');e.target.setPointerCapture(e.pointerId);});
  $('#lightbox-img').addEventListener('pointermove',e=>{if(!Lightbox.drag)return;Lightbox.x+=e.clientX-Lightbox.px;Lightbox.y+=e.clientY-Lightbox.py;Lightbox.px=e.clientX;Lightbox.py=e.clientY;renderLightbox();});
  $('#lightbox-img').addEventListener('pointerup',e=>{Lightbox.drag=false;$('#lightbox').classList.remove('dragging');try{e.target.releasePointerCapture(e.pointerId);}catch(err){}});
}