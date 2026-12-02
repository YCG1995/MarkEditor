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
  cellSel={active:false,anchor:null,table:null};
  document.body.classList.remove('cell-range-dragging');
}
export function copyCellRange(){
  const cells=getSelectedCells();if(!cells.length)return false;
  const tb=cellSel.table;const trs=$$('tr',tb);
  // 根据选中单元格构建网格
  const grid=[];
  const selSet=new Set(cells);
  let minR=Infinity,maxR=-1,minC=Infinity,maxC=-1;
  trs.forEach((tr,ri)=>{
    $$('th,td',tr).forEach((td,ci)=>{
      if(selSet.has(td)){minR=Math.min(minR,ri);maxR=Math.max(maxR,ri);minC=Math.min(minC,ci);maxC=Math.max(maxC,ci);}
    });
  });
  if(minR===Infinity)return false;
  for(let r=minR;r<=maxR;r++){
    const row=[];const cells=$$('th,td',trs[r]);
    for(let c=minC;c<=maxC;c++)row.push(cells[c]?cellText(cells[c]):'');
    grid.push(row);
  }
  // 系统剪贴板放 Tab 分隔纯文本，便于直接粘贴到 Excel/WPS 等电子表格自动分列；
  // 编辑器内部粘贴走 State.cellClipboard 的结构化 grid，不依赖系统剪贴板
  const txt=grid.map(row=>row.join('\t')).join('\n');
  copyText(txt).catch(()=>{});
  State.cellClipboard=grid;
  toast('已复制 '+grid.length+' 行 × '+grid[0].length+' 列');
  return true;
}
export function pasteCellRange(targetCell){
  if(!State.cellClipboard||!State.cellClipboard.length)return false;
  const grid=State.cellClipboard;
  const table=targetCell.closest('table');
  const startCol=targetCell.cellIndex;
  let tr=targetCell.parentElement;
  let trsArr=$$('tr',table);
  let startRow=trsArr.indexOf(tr);
  for(let r=0;r<grid.length;r++){
    let ri=startRow+r;
    let row=trsArr[ri];
    if(!row){
      // 在 tbody 末尾自动追加一行
      const tbody=$('tbody',table);if(!tbody)break;
      const cols=$$('th,td',trsArr[0]).length;
      const nr=document.createElement('tr');
      for(let i=0;i<cols;i++){const td=document.createElement('td');td.setAttribute('contenteditable','true');nr.appendChild(td);}
      tbody.appendChild(nr);
      trsArr=$$('tr',table);
      row=nr;
    }
    const cells=$$('th,td',row);
    for(let c=0;c<grid[r].length;c++){
      const ci=startCol+c;if(ci>=cells.length)break;
      // 与 buildTable/rerenderCell 一致：markdown 源经 inlineRender 渲染，并失效该单元格的
      // 文本节点缓存（直接 textContent 会让旧缓存残留导致光标错位，且星号等语法不会被渲染）
      const tc=cells[ci];
      tc.innerHTML=cellRender(grid[r][c]);
      invalidateTextNodes(tc);
      if(tc.tagName==='TH')ensureColResizer(tc);
    }
  }
  markDirty();scheduleMutate();emit('history:commit','struct');saveDraft();
  toast('已粘贴 '+grid.length+' 行 × '+grid[0].length+' 列');
  return true;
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
          cellSel={active:true,anchor:cell,table:tb};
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
  cellSel={active:true,anchor:cell,table:tb};
  activate(cell);
});
editorHost.addEventListener('keydown',e=>{
  if(!e.target.closest||!e.target.closest('.table-block'))return;
  const hasSel=getSelectedCells().length>0;
  if((e.ctrlKey||e.metaKey)&&e.key==='c'&&hasSel){e.preventDefault();copyCellRange();return;}
  if((e.ctrlKey||e.metaKey)&&e.key==='v'&&State.cellClipboard){
    const cell=activeCell();if(cell){e.preventDefault();pasteCellRange(cell);return;}
  }
  if(e.key==='Escape'){clearCellSelection();}
},true);
}
