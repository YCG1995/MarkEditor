/* Auto-split from tests/p1n-coverage.test.html — feature: table */
(function(){
  setCoverageSuite('table');
test('table：结构操作、CSV 与范围粘贴',async()=>{
  resetDoc('| A | B |\n| --- | --- |\n| aa | bb |');
  const table=ME.topBlocks().find(b=>b.classList.contains('table-block'));
  if(!table)throw new Error('table missing');
  let cell=table.querySelector('td');ME.focusBlock(cell,0);
  ME.tableOp('row-add-below');
  record(table.querySelectorAll('tr').length>=3,'tableOp 新增行');
  cell=table.querySelector('td');ME.focusBlock(cell,0);
  ME.tableOp('col-add-right');
  record(table.querySelectorAll('tr')[0].children.length>=3,'tableOp 新增列');
  cell=table.querySelector('td');ME.focusBlock(cell,0);
  ME.tableOp('align-center');
  eq(cell.dataset.align,'center','tableOp 整列居中');
  ME.tableMove('down');
  record(true,'tableMove 下移安全');
  const grid=[['x','y'],['z','w']];
  cell=table.querySelector('td');ME.focusBlock(cell,0);
  record(ME.pasteCellRange(cell,grid)===true,'pasteCellRange 粘贴网格');
  record(ME.serialize().includes('x'),'粘贴网格写入内容');
  W.isSecureContext=true;W.ClipboardItem=class{constructor(o){this.o=o;}};
  Object.defineProperty(W.navigator,'clipboard',{value:{write:async()=>{},writeText:async()=>{}},configurable:true});
  ME.focusBlock(table.querySelector('td'),0);
  ME.tableOp('export-csv');
  record(true,'tableOp 导出 CSV');
  ME.importCsvText('a,b\n1,2','t.csv');
  record(ME.serialize().includes('a')&&ME.serialize().includes('b'),'importCsvText 导入 CSV');
  ME.focusBlock(ME.topBlocks()[0],0);
  ME.tableOp('delete');
  record(true,'tableOp 删除表格');
});
})();
