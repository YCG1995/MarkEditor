/* 表格 DOM 基础操作：不依赖 table.js，供 history/caret/table 共用。 */
import { $, $$ } from './core.js';
export function activeCell(){
  const sel=getSelection();if(!sel||!sel.rangeCount)return null;
  const n=sel.anchorNode;const el=n&&n.nodeType===3?n.parentElement:n;
  return el&&el.closest&&el.closest('.table-block th,.table-block td');
}
export function tableInsertRowBelow(){
  const cell=activeCell();if(!cell)return null;
  const block=cell.closest('.table-block');if(!block)return null;
  const tr=cell.parentElement,col=cell.cellIndex;
  if(tr.parentElement.tagName!=='THEAD'&&tr.parentElement.tagName!=='TBODY')return null;
  const cols=$$('th,td',block.querySelector('tr')).length;
  const nr=document.createElement('tr');
  for(let i=0;i<cols;i++){const td=document.createElement('td');td.setAttribute('contenteditable','true');nr.appendChild(td);}
  if(tr.parentElement.tagName==='THEAD')$('tbody',block).prepend(nr);else tr.after(nr);
  return {row:nr,target:$$('td',nr)[Math.min(col,cols-1)]||null};
}
