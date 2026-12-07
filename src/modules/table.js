import { editor, editorHost, $$, State, toast, $, markDirty } from './core.js';
import { cellText } from './serialize.js';
import { copyText } from './line-type.js';
import { buildTable, buildTextBlock } from './block-build.js';
import { activeCell, tableInsertRowBelow } from './table-dom.js';
import { emit } from './events.js';
import { saveDraft } from './io/drafts.js';
import { rerenderCell, cellRender, invalidateTextNodes, ensureColResizer, scheduleMutate, setCaret, focusBlock, activeBlock } from './caret.js';
import { download } from './export/shared.js';
import { csvToMarkdownTable } from './csv.js';
import { moveTableRowElement, moveTableColumnElement } from './table-move.js';

export { activeCell, tableInsertRowBelow } from './table-dom.js';

/* ============================================================
   表格交互
   ============================================================ */
/* ---- 表格单元格范围选择（拖选、Ctrl+C/V） ---- */
export let cellSel={active:false,anchor:null,table:null};
export function cellIndexInTable(cell){
  const tr=cell.parentElement;
  return {row:$$('tr',cell.closest('table')).indexOf(tr),col:cell.cellIndex};
}
export function paintCellRangeTo(targetCell){
  if(!cellSel.anchor||!cellSel.table)return;
  $$('.cell-selected',editor).forEach(c=>c.classList.remove('cell-selected'));
  const a=cellIndexInTable(cellSel.anchor),b=cellIndexInTable(targetCell);
  const trs=$$('tr',cellSel.table);
  const r1=Math.min(a.row,b.row),r2=Math.max(a.row,b.row);
  const c1=Math.min(a.col,b.col),c2=Math.max(a.col,b.col);
  for(let r=r1;r<=r2;r++){
    const cells=$$('th,td',trs[r]);
    for(let c=c1;c<=c2;c++)if(cells[c])cells[c].classList.add('cell-selected');
  }
}
export function getSelectedCells(){
  if(!cellSel.table)return [];
  return $$('.cell-selected',cellSel.table);
}
export function clearCellSelection(){
  $$('.cell-selected', editor).forEach(c=>c.classList.remove('cell-selected'));
  // 原地清空，避免 ME_TEST.cellSel 仍指向旧对象（测试/调试端看到的是快照引用）
  cellSel.active=false;cellSel.anchor=null;cellSel.table=null;
  document.body.classList.remove('cell-range-dragging');
}
function escapeClipboardHtml(s){
  return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/\n/g,'<br>');
}
function collectCopyGrid(){
  let cells=getSelectedCells();
  const hasRange=cells.length>0;
  if(!hasRange){
    const one=activeCell();
    if(!one)return null;
    cells=[one];
  }
  const table=hasRange?(cellSel.table||cells[0].closest('table')):cells[0].closest('table');
  if(!table)return null;
  const trs=$$('tr',table),selSet=new Set(cells);
  let minR=Infinity,maxR=-1,minC=Infinity,maxC=-1;
  trs.forEach((tr,ri)=>{
    $$('th,td',tr).forEach((td,ci)=>{
      if(selSet.has(td)){minR=Math.min(minR,ri);maxR=Math.max(maxR,ri);minC=Math.min(minC,ci);maxC=Math.max(maxC,ci);}
    });
  });
  if(minR===Infinity)return null;
  const grid=[],htmlRows=[];
  for(let r=minR;r<=maxR;r++){
    const row=[];const rowHtml=[];const cellsRow=$$('th,td',trs[r]);
    for(let c=minC;c<=maxC;c++){
      const cell=cellsRow[c];
      const value=cell?cellText(cell):'';
      row.push(value);
      const tag=cell&&cell.tagName==='TH'?'th':'td';
      const align=cell&&cell.dataset.align;
      rowHtml.push('<'+tag+(align?' style="text-align:'+align+'"':'')+'>'+escapeClipboardHtml(value)+'</'+tag+'>');
    }
    grid.push(row);htmlRows.push('<tr>'+rowHtml.join('')+'</tr>');
  }
  return {grid,html:'<table><tbody>'+htmlRows.join('')+'</tbody></table>'};
}
export function copyCellRange(clipboardEvent){
  const data=collectCopyGrid();
  if(!data)return false;
  const txt=data.grid.map(row=>row.join('\t')).join('\n');
  State.cellClipboard=data.grid;
  if(clipboardEvent&&clipboardEvent.clipboardData){
    clipboardEvent.clipboardData.setData('text/plain',txt);
    clipboardEvent.clipboardData.setData('text/html',data.html);
  }else{
    // 系统剪贴板同时放 TSV 与 HTML table：Excel/WPS 得到网格，网页/Word 得到表格。
    try{
      const CI=window.ClipboardItem;
      if(navigator.clipboard&&navigator.clipboard.write&&typeof CI==='function'){
        navigator.clipboard.write([new CI({
          'text/plain':new Blob([txt],{type:'text/plain'}),
          'text/html':new Blob([data.html],{type:'text/html'}),
        })]).catch(()=>copyText(txt).catch(()=>{}));
      }else copyText(txt).catch(()=>{});
    }catch(e){copyText(txt).catch(()=>{});}
  }
  toast('已复制 '+data.grid.length+' 行 × '+data.grid[0].length+' 列');
  return true;
}
function newTableRowCell(tag,align){
  const c=document.createElement(tag);c.setAttribute('contenteditable','true');c.dataset.align=align||'';
  if(tag==='th'){const h=document.createElement('span');h.className='col-resizer';h.contentEditable='false';c.appendChild(h);}
  return c;
}
function ensureTableColumns(table,needed){
  const trs=$$('tr',table);
  if(!trs.length)return;
  const header=trs[0],headerCells=$$('th,td',header);
  const current=headerCells.length;
  if(needed<=current)return;
  trs.forEach(tr=>{
    const head=tr.parentElement&&tr.parentElement.tagName==='THEAD';
    const cells=$$('th,td',tr);
    for(let i=cells.length;i<needed;i++){
      const align=headerCells[i]&&headerCells[i].dataset.align||'';
      tr.appendChild(newTableRowCell(head?'th':'td',align));
    }
  });
}
function ensureTableRows(table,needed){
  let trs=$$('tr',table);
  if(trs.length>=needed)return;
  let tbody=$('tbody',table);
  if(!tbody){tbody=document.createElement('tbody');table.appendChild(tbody);}
  const cols=$$('th,td',trs[0]).length;
  while($$('tr',table).length<needed){
    const tr=document.createElement('tr');
    for(let i=0;i<cols;i++)tr.appendChild(newTableRowCell('td',''));
    tbody.appendChild(tr);
  }
}
export function pasteCellRange(targetCell,externalGrid){
  const raw=externalGrid||State.cellClipboard;
  if(!raw||!raw.length)return false;
  const grid=raw.map(row=>(Array.isArray(row)?row:[row]).map(v=>String(v==null?'':v)));
  const table=targetCell.closest('table');
  if(!table)return false;
  const block=targetCell.closest('.table-block');
  const trs=$$('tr',table);
  const startRow=trs.indexOf(targetCell.parentElement),startCol=targetCell.cellIndex;
  if(startRow<0||startCol<0)return false;
  const width=Math.max(...grid.map(row=>row.length));
  ensureTableColumns(table,startCol+width);
  ensureTableRows(table,startRow+grid.length);
  const allRows=$$('tr',table);
  let lastCell=targetCell;
  for(let r=0;r<grid.length;r++){
    const row=allRows[startRow+r];if(!row)continue;
    const cells=$$('th,td',row);
    for(let c=0;c<grid[r].length;c++){
      const cell=cells[startCol+c];if(!cell)continue;
      cell.innerHTML=cellRender(grid[r][c]);
      invalidateTextNodes(cell);
      if(cell.tagName==='TH')ensureColResizer(cell);
      lastCell=cell;
    }
  }
  State.cellClipboard=grid;
  clearCellSelection();
  markDirty();scheduleMutate();emit('history:commit','struct');saveDraft();
  setCaret(lastCell,lastCell.textContent.length);
  toast('已粘贴 '+grid.length+' 行 × '+width+' 列');
  return true;
}
function parseTsv(text){
  const rows=[];let row=[],cell='',quoted=false;
  const s=String(text||'').replace(/\r\n?/g,'\n');
  for(let i=0;i<s.length;i++){
    const ch=s[i];
    if(quoted){
      if(ch==='"'){
        if(s[i+1]==='"'){cell+='"';i++;}
        else quoted=false;
      }else cell+=ch;
    }else if(ch==='"'&&cell==='')quoted=true;
    else if(ch==='\t'){row.push(cell);cell='';}
    else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';}
    else cell+=ch;
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row);}
  return rows;
}
function parseHtmlTable(html){
  if(!html)return null;
  const doc=new DOMParser().parseFromString(html,'text/html');
  const table=doc.querySelector('table');if(!table)return null;
  const rows=[];
  for(const tr of Array.from(table.querySelectorAll('tr'))){
    const row=[];
    for(const cell of Array.from(tr.children)){
      if(cell.tagName!=='TH'&&cell.tagName!=='TD')continue;
      const text=(cell.textContent||'').replace(/\r\n?/g,'\n');
      const span=Math.max(1,parseInt(cell.getAttribute('colspan')||'1',10)||1);
      row.push(text);
      for(let i=1;i<span;i++)row.push('');
    }
    if(row.length)rows.push(row);
  }
  return rows.length?rows:null;
}
function clipboardGrid(dt){
  const html=dt.getData('text/html');
  const fromHtml=parseHtmlTable(html);
  if(fromHtml)return fromHtml;
  const text=dt.getData('text/plain');
  if(!text)return null;
  const rows=parseTsv(text);
  return rows.length>1||rows.some(row=>row.length>1)?rows:null;
}
function insertTextInCell(cell,text){
  cell.focus();
  const sel=window.getSelection();
  if(!sel||!sel.rangeCount||!cell.contains(sel.anchorNode))setCaret(cell,cell.textContent.length);
  try{
    if(!document.execCommand('insertText',false,text)){
      const s=window.getSelection(),r=s&&s.rangeCount?s.getRangeAt(0):null;
      if(r){r.deleteContents();r.insertNode(document.createTextNode(text));r.collapse(false);s.removeAllRanges();s.addRange(r);}
    }
  }catch(e){
    const s=window.getSelection(),r=s&&s.rangeCount?s.getRangeAt(0):null;
    if(r){r.deleteContents();r.insertNode(document.createTextNode(text));r.collapse(false);s.removeAllRanges();s.addRange(r);}
  }
  markDirty();scheduleMutate();emit('history:commit','typing');saveDraft();
}

// 行插入实现见 table-dom.js（避免 history/caret/table 循环）。
export function tableMove(dir){
  const cell=activeCell();if(!cell)return;
  const tb=cell.closest('table');
  const grid=$$('tr',tb).map(tr=>$$('th,td',tr));
  let ri=grid.findIndex(r=>r.includes(cell)),ci=grid[ri].indexOf(cell);
  if(dir==='down'){
    if(ri===grid.length-1){tableOp('row-add-below');}
    ri++;
  }else if(dir==='up'){ri=Math.max(0,ri-1);}
  else if(dir==='prev'){ci--;if(ci<0){ri=Math.max(0,ri-1);ci=grid[ri].length-1;}}
  else{ci++;if(ci>=grid[ri].length){ci=0;ri++;if(ri>=grid.length){tableOp('row-add-below');const ng=$$('tr',tb).map(tr=>$$('th,td',tr));if(ri<ng.length)ci=Math.min(ci,ng[ri].length-1);} }}
  const rows=$$('tr',tb);
  if(ri>=rows.length)return;
  const target=$$('th,td',rows[ri])[ci];if(target)setCaret(target,target.textContent.length);
}
export function tableOp(act){
  const cell=activeCell();if(!cell)return;
  // 结构变更/导出前清除范围选区，避免 anchor 指向增删后已分离的单元格
  if(typeof clearCellSelection==='function')clearCellSelection();
  const block=cell.closest('.table-block');const table=$('table',block);
  const tr=cell.parentElement;const col=Array.from(tr.children).indexOf(cell);
  const allRows=$$('tr',table);
  if(act==='row-move-up'||act==='row-move-down'||act==='col-move-left'||act==='col-move-right'){
    const rowMove=act.startsWith('row-move');
    const delta=act.endsWith('up')||act.endsWith('left')?-1:1;
    const res=rowMove?moveTableRowElement(tr,delta):moveTableColumnElement(cell,delta);
    if(!res.ok){
      toast(rowMove?(res.reason==='header'?'表头行不能移动':(res.reason==='first'?'已经是第一行':'已经是最后一行')):(res.reason==='first'?'已经是第一列':(res.reason==='last'?'已经是最后一列':'没有找到表格列')));
      return;
    }
    markDirty();saveDraft();emit('history:commit','struct');return;
  }
  if(act==='resize'){
    const rows=Math.max(2,Math.min(50,parseInt(prompt('总行数（含表头）',allRows.length),10)||allRows.length)),cols=Math.max(1,Math.min(20,parseInt(prompt('列数',$$('th,td',allRows[0]).length),10)||$$('th,td',allRows[0]).length));
    const currentCols=$$('th,td',allRows[0]).length,removed=[];if(rows<allRows.length)allRows.slice(rows).forEach(r=>$$('th,td',r).forEach(c=>{if(cellText(c).trim())removed.push(cellText(c));}));if(cols<currentCols)allRows.forEach(r=>$$('th,td',r).slice(cols).forEach(c=>{if(cellText(c).trim())removed.push(cellText(c));}));if(removed.length&&!confirm('缩小表格将删除 '+removed.length+' 个非空单元格，确定继续吗？'))return;
    const tbody=$('tbody',table)||table;while($$('tr',table).length<rows){const r=document.createElement('tr');for(let i=0;i<currentCols;i++){const td=document.createElement('td');td.contentEditable='true';r.appendChild(td);}tbody.appendChild(r);}while($$('tr',table).length>rows){const trsNow=$$('tr',table);trsNow[trsNow.length-1].remove();}
    $$('tr',table).forEach((r,ri)=>{while(r.children.length<cols){const c=document.createElement(ri===0?'th':'td');c.contentEditable='true';c.dataset.align='';if(ri===0){const h=document.createElement('span');h.className='col-resizer';h.contentEditable='false';c.appendChild(h);}r.appendChild(c);}while(r.children.length>cols)r.lastElementChild.remove();});markDirty();scheduleMutate();emit('history:commit','struct');return;
  }
  if(act==='row-add-below'){
    const ins=tableInsertRowBelow();
    if(ins&&ins.target)setCaret(ins.target,0);
  }
  if(act==='row-del'){
    if(tr.parentElement.tagName==='TBODY'&&$$('tbody tr',block).length>1){
      const neighbor=tr.nextElementSibling||tr.previousElementSibling;
      const targetCell=neighbor?$$('th,td',neighbor)[col]:null;
      tr.remove();
      if(targetCell)setCaret(targetCell,Math.min(targetCell.textContent.length,1));
    }
    else toast('表头不可删除');
  }
  if(act==='col-add-right'){
    allRows.forEach(r=>{
      const old=$$('th,td',r);const ref=old[col];if(!ref)return;
      const nc=document.createElement(ref.tagName==='TH'?'th':'td');
      nc.setAttribute('contenteditable','true');nc.dataset.align=ref.dataset.align||'';
      if(nc.tagName==='TH'){const h=document.createElement('span');h.className='col-resizer';h.contentEditable='false';nc.appendChild(h);}
      ref.after(nc);
    });
  }
  if(act==='col-del'){
    if($$('th,td',allRows[0]).length<=1){toast('至少保留一列');return;}
    const rowCells=$$('th,td',tr),neighbor=rowCells[col+1]||rowCells[col-1];
    allRows.forEach(r=>{const cs=$$('th,td',r);if(cs[col])cs[col].remove();});
    if(neighbor&&document.contains(neighbor))setCaret(neighbor,0);
  }
  if(act==='align'||act==='align-left'||act==='align-center'||act==='align-right'){
    let nx;
    if(act==='align-left')nx='left';
    else if(act==='align-center')nx='center';
    else if(act==='align-right')nx='right';
    else{const seq=['left','center','right'];nx=seq[(seq.indexOf(cell.dataset.align||'left')+1)%3];}
    allRows.forEach(r=>{const c=r.children[col];if(c)c.dataset.align=nx;});
    toast('整列对齐：'+(nx==='left'?'左对齐':nx==='center'?'居中':'右对齐'));
  }
  if(act==='import-csv'){importCsv();return;}
  if(act==='export-csv'){
    const rows=$$('tr',table);
    const esc=v=>{v=String(v==null?'':v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
    const csv=rows.map(r=>$$('th,td',r).map(c=>esc(cellText(c))).join(',')).join('\r\n');
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    const first=cellText($$('th,td',rows[0])[0])||'table';
    a.href=url;a.download=first.replace(/[\\/:*?"<>|]/g,'_')+'.csv';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    toast('已导出 CSV');return;
  }
  if(act==='delete'){block.remove();scheduleMutate();const p=buildTextBlock('');editor.appendChild(p);focusBlock(p,0);markDirty();emit('history:commit','struct');return;}
  markDirty();saveDraft();emit('history:commit','struct');
}
/* ---------- CSV 导入 ---------- */
let _csvInput=null;
export function importCsvText(text,name){
  const {lines,rows,cols,ragged,delimiter}=csvToMarkdownTable(text,{header:true});
  if(!rows||!cols){toast('CSV 为空，未导入');return false;}
  const table=buildTable(lines);
  const cell=activeCell();
  const host=cell&&cell.isConnected?cell.closest('.table-block'):null;
  if(host&&editor.contains(host)){host.replaceWith(table);}
  else{
    const b=activeBlock();
    if(b&&b.isConnected&&b.dataset.type!=='table'&&!b.textContent.trim())b.replaceWith(table);
    else if(b)b.after(table);
    else editor.appendChild(table);
    if(!table.isConnected)editor.appendChild(table);
    if(!table.nextElementSibling)table.after(buildTextBlock(''));
  }
  const first=$('th',table);if(first)setCaret(first,0);
  markDirty();saveDraft();emit('history:commit','struct');
  const dname=delimiter==='\t'?'Tab':delimiter===';'?'分号':'逗号';
  toast('已导入 '+rows+' 行 × '+cols+' 列（'+dname+'分隔）'+(ragged?'；列数不一致已补齐':'')+(cols===1?'；仅 1 列，请确认分隔符':''));
  return true;
}
export function importCsv(){
  if(!_csvInput){
    _csvInput=document.createElement('input');
    _csvInput.type='file';_csvInput.accept='.csv,text/csv';_csvInput.style.display='none';
    document.body.appendChild(_csvInput);
    _csvInput.addEventListener('change',async()=>{
      const f=_csvInput.files&&_csvInput.files[0];_csvInput.value='';if(!f)return;
      try{
        const buf=await f.arrayBuffer();
        let text=new TextDecoder('utf-8').decode(buf);
        // Excel 中文环境常导出 GBK：UTF-8 解码出现替换字符时回退
        if(text.includes('\uFFFD')){try{text=new TextDecoder('gb18030').decode(buf);}catch(e){}}
        importCsvText(text,f.name);
      }catch(e){toast('读取 CSV 失败: '+(e&&e.message||e),4000);}
    });
  }
  _csvInput.value='';_csvInput.click();
}
/* 单元格范围选择：在表格单元格上拖动选择范围 */
/* 单元格范围的 Ctrl+C / Ctrl+V */

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_table() {
editorHost.addEventListener('focusin',e=>{
  const cell=e.target.closest&&e.target.closest('.table-block th,.table-block td');
  if(cell){
    const tb=cell.closest('.table-block');tb.classList.add('has-focus');
    $$('.cell-active',editor).forEach(c=>c.classList.remove('cell-active'));
    cell.classList.add('cell-active');
  }
});
editorHost.addEventListener('focusout',e=>{
  const tb=e.target.closest&&e.target.closest('.table-block');
  if(tb&&!tb.contains(document.activeElement)){
    tb.classList.remove('has-focus');
    $$('.cell-active',tb).forEach(c=>c.classList.remove('cell-active'));
  }
});
editorHost.addEventListener('mousedown',e=>{
  // 点击块内工具按钮时保持编辑器选区/活动单元格不丢失
  if(e.target.closest&&e.target.closest('.table-tools,.code-actions'))e.preventDefault();
},true);
editorHost.addEventListener('copy',e=>{
  const target=e.target&&e.target.closest&&e.target.closest('.table-block th,.table-block td');
  const cell=target||activeCell();
  const selected=getSelectedCells();
  if(!selected.length&&!cell)return;
  // 单元格内已有文字选区时，保留浏览器原生“复制选中文字”
  const sel=window.getSelection();
  if(!selected.length&&cell&&sel&&!sel.isCollapsed&&cell.contains(sel.anchorNode)&&cell.contains(sel.focusNode))return;
  if(copyCellRange(e))e.preventDefault();
},true);
editorHost.addEventListener('paste',e=>{
  const target=e.target&&e.target.closest&&e.target.closest('.table-block th,.table-block td');
  const cell=target||activeCell();
  const dt=e.clipboardData;
  if(!cell||!dt)return;
  if(dt.files&&dt.files.length)return;
  const grid=clipboardGrid(dt);
  if(grid){e.preventDefault();e.stopPropagation();pasteCellRange(cell,grid);return;}
  const text=dt.getData('text/plain');
  if(text){e.preventDefault();e.stopPropagation();insertTextInCell(cell,text);}
},true);
editorHost.addEventListener('click',e=>{
  const btn=e.target.closest('.tt-btn');if(!btn)return;
  e.preventDefault();emit('history:update-view');tableOp(btn.dataset.act);
});
editorHost.addEventListener('pointerdown',e=>{const h=e.target.closest('.col-resizer');if(!h)return;e.preventDefault();const th=h.parentElement,table=th.closest('table'),col=th.cellIndex,startX=e.clientX,startW=th.getBoundingClientRect().width;h.setPointerCapture(e.pointerId);const move=ev=>{const w=Math.max(48,startW+ev.clientX-startX);$$('tr',table).forEach(r=>{if(r.children[col])r.children[col].style.width=w+'px';});};const up=()=>{h.removeEventListener('pointermove',move);h.removeEventListener('pointerup',up);};h.addEventListener('pointermove',move);h.addEventListener('pointerup',up);});
editorHost.addEventListener('mousedown',e=>{
  const cell=e.target.closest&&e.target.closest('.table-block th,.table-block td');
  if(!cell)return;
  // 第二次及以上的快速点击交给浏览器处理文本选择，不进入单元格范围选择
  if(e.detail>1){clearCellSelection();return;}
  // 列宽拖拽手柄 / 块工具按钮不参与范围选择，避免抢占列宽调整与按钮点击
  if(e.target.closest&&e.target.closest('.col-resizer,.table-tools,.code-actions'))return;
  const tb=cell.closest('.table-block');
  let active=false;
  const cellAt=(x,y)=>{
    const el=document.elementFromPoint(x,y);
    const c=el&&el.closest&&el.closest('.table-block th,.table-block td');
    return c&&c.closest('.table-block')===tb?c:null;
  };
  const activate=target=>{
    if(active)return;
    active=true;
    cellSel.active=true;
    document.body.classList.add('cell-range-dragging');
    // 拖选期间清掉浏览器原生文本选区，避免蓝色文字选区与单元格高亮重叠
    const sel=getSelection();if(sel)sel.removeAllRanges();
    if(target)paintCellRangeTo(target);
  };
  const onSelectStart=ev=>{if(active)ev.preventDefault();};
  const onMove=ev=>{
    const t=ev.target&&ev.target.closest&&ev.target.closest('.table-block th,.table-block td');
    const c=(t&&t.closest('.table-block')===tb)?t:cellAt(ev.clientX,ev.clientY);
    if(!active){
      // 单元格内部按下时先让浏览器正常放置光标；移动超过 5px 且进入另一格才切换为范围拖选
      if(Math.abs(ev.clientX-startX)>5||Math.abs(ev.clientY-startY)>5){
        if(c&&c!==cell){
          clearCellSelection();
          cellSel.active=true;cellSel.anchor=cell;cellSel.table=tb;
          activate(c);
        }
      }
      return;
    }
    if(c){paintCellRangeTo(c);ev.preventDefault();}
  };
  const onUp=()=>{
    document.removeEventListener('mousemove',onMove);
    document.removeEventListener('mouseup',onUp);
    document.removeEventListener('selectstart',onSelectStart,true);
    document.body.classList.remove('cell-range-dragging');
    cellSel.active=false;
    // 普通单击（没有形成拖选）必须清掉可能残留的旧范围，避免快速连点留下两格高亮
    if(!active)clearCellSelection();
  };
  const startX=e.clientX,startY=e.clientY;
  document.addEventListener('selectstart',onSelectStart,true);
  document.addEventListener('mousemove',onMove);
  document.addEventListener('mouseup',onUp);
  // 仅在点击单元格边框区域（非文本内部）或按住 Shift/Ctrl 时立即启动范围选择；
  // 文本内部则等待拖动阈值，兼顾“点一下放光标”和“拖过多个单元格选中范围”。
  if(!e.shiftKey&&!e.ctrlKey&&!e.metaKey){
    const r=cell.getBoundingClientRect();
    const px=e.clientX-r.left,py=e.clientY-r.top;
    const onEdge=px<3||px>r.width-3||py<3||py>r.height-3;
    if(!onEdge){
      clearCellSelection();
      return;
    }
  }
  e.preventDefault();
  if(e.shiftKey&&cellSel.anchor&&cellSel.table===tb){
    paintCellRangeTo(cell);
    activate(cell);
    return;
  }
  clearCellSelection();
  cellSel.active=true;cellSel.anchor=cell;cellSel.table=tb;
  activate(cell);
});
editorHost.addEventListener('keydown',e=>{
  if(!e.target.closest||!e.target.closest('.table-block'))return;
  const hasSel=getSelectedCells().length>0;
  if((e.ctrlKey||e.metaKey)&&e.key==='c'&&hasSel){e.preventDefault();copyCellRange();return;}
  if((e.ctrlKey||e.metaKey)&&e.key==='v'&&State.cellClipboard&&!e.isTrusted){
    // 合成 keydown（测试/旧宿主）直接走内部 grid；真实 Ctrl+V 由 paste 事件统一处理，
    // 避免系统剪贴板已变化时仍粘贴旧内容。
    const cell=activeCell();if(cell){e.preventDefault();pasteCellRange(cell);return;}
  }
  if(e.key==='Escape'){clearCellSelection();}
},true);
}
