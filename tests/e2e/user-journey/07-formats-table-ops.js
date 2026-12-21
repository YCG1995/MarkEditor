/* Auto-split from tests/user-journey.test.html — suite: 07-formats-table-ops */
(function(){
  setJourneySuite('07-formats-table-ops');

  // 光标停在每一种格式内部，执行“粘贴 → 撤销 → 重做 → 源码往返”及其换序。
  const FORMATS=[
    ['段落','alpha TARGET omega','alpha X omega'],
    ['标题 H1','# alpha TARGET omega','# alpha X omega'],
    ['标题 H2','## alpha TARGET omega','## alpha X omega'],
    ['标题 H3','### alpha TARGET omega','### alpha X omega'],
    ['标题 H4','#### alpha TARGET omega','#### alpha X omega'],
    ['标题 H5','##### alpha TARGET omega','##### alpha X omega'],
    ['标题 H6','###### alpha TARGET omega','###### alpha X omega'],
    ['粗体','alpha **TARGET** omega','alpha **X** omega'],
    ['斜体','alpha *TARGET* omega','alpha *X* omega'],
    ['删除线','alpha ~~TARGET~~ omega','alpha ~~X~~ omega'],
    ['高亮','alpha ==TARGET== omega','alpha ==X== omega'],
    ['行内代码','alpha `TARGET` omega','alpha `X` omega'],
    ['链接','alpha [TARGET](https://example.com) omega','alpha [X](https://example.com) omega'],
    ['引用','> alpha TARGET omega','> alpha X omega'],
    ['无序列表','- alpha TARGET omega','- alpha X omega'],
    ['有序列表','1. alpha TARGET omega','1. alpha X omega'],
    ['任务列表','- [ ] alpha TARGET omega','- [ ] alpha X omega'],
    ['嵌套列表','- parent\n  - TARGET child','- parent\n  - X child'],
    ['代码块','```js\nconst TARGET = 1;\n```','```js\nconst X = 1;\n```'],
    ['表格','| A | B |\n| --- | --- |\n| TARGET | omega |','| A | B |\n| --- | --- |\n| X | omega |'],
    ['标题内粗体','# alpha **TARGET** omega','# alpha **X** omega'],
    ['列表内斜体','- alpha *TARGET* omega','- alpha *X* omega'],
    ['引用内行内代码','> alpha `TARGET` omega','> alpha `X` omega'],
    ['表格内粗体','| **TARGET** | omega |\n| --- | --- |\n| 1 | 2 |','| **X** | omega |\n| --- | --- |\n| 1 | 2 |'],
    ['表格表头','| TARGET | B |\n| --- | --- |\n| 1 | 2 |','| X | B |\n| --- | --- |\n| 1 | 2 |'],
  ];
  FORMATS.forEach(([label,fixture,after],fi)=>{
    test('格式光标','粘贴撤销重做源码 '+String(fi+1).padStart(2,'0')+'：'+label,'TARGET → 粘贴 X → 撤销 → 重做 → 源码往返',async()=>{
      resetOne('fmt-'+String(fi+1).padStart(2,'0')+'.md',fixture);
      const base=mdTail();
      await pasteAtTarget('X');
      eq('格式光标',label+' 粘贴进入格式内部','粘贴 X',after,mdTail());
      A.undo();await settle();
      eq('格式光标',label+' 撤销恢复原格式','撤销',base,mdTail());
      A.redo();await settle();
      eq('格式光标',label+' 重做恢复粘贴','重做',after,mdTail());
      await opSource();
      eq('格式光标',label+' 源码往返保持粘贴','源码 → 渲染',after,mdTail());
    });
    test('格式光标','源码先行的粘贴撤销重做 '+String(fi+1).padStart(2,'0')+'：'+label,'源码往返 → 粘贴 X → 撤销 → 重做',async()=>{
      resetOne('fmt-src-'+String(fi+1).padStart(2,'0')+'.md',fixture);
      const base=mdTail();
      await opSource();
      await pasteAtTarget('X');
      eq('格式光标',label+' 源码往返后粘贴','源码 → 粘贴 X',after,mdTail());
      A.undo();await settle();
      eq('格式光标',label+' 源码往返后撤销','撤销',base,mdTail());
      A.redo();await settle();
      eq('格式光标',label+' 源码往返后重做','重做',after,mdTail());
    });
    test('格式光标','粘贴后源码再撤销 '+String(fi+1).padStart(2,'0')+'：'+label,'粘贴 X → 源码往返 → 撤销 → 重做',async()=>{
      resetOne('fmt-mid-'+String(fi+1).padStart(2,'0')+'.md',fixture);
      const base=mdTail();
      await pasteAtTarget('X');
      await opSource();
      eq('格式光标',label+' 粘贴后源码保持','粘贴 → 源码',after,mdTail());
      A.undo();await settle();
      eq('格式光标',label+' 源码后撤销恢复','撤销',base,mdTail());
      A.redo();await settle();
      eq('格式光标',label+' 源码后重做恢复','重做',after,mdTail());
    });
  });

  // 代码块不是一种格式：无语言、常见语言、波浪线、缩进、引用/列表内、空行和反引号内容
  // 都走同一套光标操作，但解析/序列化/高亮路径不同。
  const CODE_BLOCKS=[
    ['无语言围栏','```\nTARGET\n```','```\nX\n```'],
    ['Python','```python\nTARGET = 1\n```','```python\nX = 1\n```'],
    ['Bash','```bash\necho TARGET\n```','```bash\necho X\n```'],
    ['JSON','```json\n{"key":"TARGET"}\n```','```json\n{"key":"X"}\n```'],
    ['HTML','```html\n<div>TARGET</div>\n```','```html\n<div>X</div>\n```'],
    ['CSS','```css\n.TARGET{color:red}\n```','```css\n.X{color:red}\n```'],
    ['SQL','```sql\nSELECT TARGET FROM t;\n```','```sql\nSELECT X FROM t;\n```'],
    ['YAML','```yaml\nkey: TARGET\n```','```yaml\nkey: X\n```'],
    ['TypeScript','```ts\nconst TARGET: number = 1;\n```','```ts\nconst X: number = 1;\n```'],
    ['波浪线围栏','~~~js\nconst TARGET = 1;\n~~~','~~~js\nconst X = 1;\n~~~'],
    ['缩进代码块','    const TARGET = 1;','    const X = 1;'],
    ['引用内代码块','> ```js\n> const TARGET = 1;\n> ```','> ```js\n> const X = 1;\n> ```'],
    ['列表内代码块','- item\n  ```js\n  const TARGET = 1;\n  ```','- item\n  ```js\n  const X = 1;\n  ```'],
    ['含空行代码块','```js\nconst a = 1;\n\nconst TARGET = 2;\n```','```js\nconst a = 1;\n\nconst X = 2;\n```'],
    ['含反引号代码块','```md\n`TARGET` and `code`\n```','```md\n`X` and `code`\n```'],
    ['制表符代码块','```js\n\tconst TARGET = 1;\n```','```js\n\tconst X = 1;\n```'],
  ];
  CODE_BLOCKS.forEach(([label,fixture,after],fi)=>{
    test('代码块变体','粘贴撤销重做源码 '+String(fi+1).padStart(2,'0')+'：'+label,'TARGET → 粘贴 X → 撤销 → 重做 → 源码往返',async()=>{
      resetOne('code-'+String(fi+1).padStart(2,'0')+'.md',fixture);
      const base=mdTail();
      await pasteAtTarget('X');
      eq('代码块变体',label+' 粘贴进入代码块','粘贴 X',after,mdTail());
      A.undo();await settle();
      eq('代码块变体',label+' 撤销恢复原代码','撤销',base,mdTail());
      A.redo();await settle();
      eq('代码块变体',label+' 重做恢复粘贴','重做',after,mdTail());
      selectVisibleText('X');await sleep(80);
      await opSource();
      eq('代码块变体',label+' 源码往返保持围栏','源码 → 渲染',after,mdTail());
    });
    test('代码块变体','源码先行的粘贴撤销重做 '+String(fi+1).padStart(2,'0')+'：'+label,'源码往返 → 粘贴 X → 撤销 → 重做',async()=>{
      resetOne('code-src-'+String(fi+1).padStart(2,'0')+'.md',fixture);
      const base=mdTail();
      selectVisibleText('TARGET');await sleep(80);
      await opSource();
      await pasteAtTarget('X');
      eq('代码块变体',label+' 源码往返后粘贴','源码 → 粘贴 X',after,mdTail());
      A.undo();await settle();
      eq('代码块变体',label+' 源码往返后撤销','撤销',base,mdTail());
      A.redo();await settle();
      eq('代码块变体',label+' 源码往返后重做','重做',after,mdTail());
    });
    test('代码块变体','粘贴后源码再撤销 '+String(fi+1).padStart(2,'0')+'：'+label,'粘贴 X → 源码往返 → 撤销 → 重做',async()=>{
      resetOne('code-mid-'+String(fi+1).padStart(2,'0')+'.md',fixture);
      const base=mdTail();
      await pasteAtTarget('X');
      selectVisibleText('X');await sleep(80);
      await opSource();
      eq('代码块变体',label+' 粘贴后源码保持','粘贴 → 源码',after,mdTail());
      A.undo();await settle();
      eq('代码块变体',label+' 源码后撤销恢复','撤销',base,mdTail());
      A.redo();await settle();
      eq('代码块变体',label+' 源码后重做恢复','重做',after,mdTail());
    });
  });

  // 特殊围栏组件：编辑框提交、源码往返、撤销后恢复原代码
  const SPECIAL_FENCES=[
    ['markmap','```markmap\n# 根节点\n## 子节点\n```','# 新根节点\n## 子节点','# 新根节点'],
    ['wavedrom','```wavedrom\n{"signal":[{"name":"a","wave":"01"}]}\n```','{"signal":[{"name":"a","wave":"10"}]}','"wave":"10"'],
    ['chart','```chart\n{"type":"bar","data":{"labels":["A"],"datasets":[{"label":"L","data":[1]}]}}\n```','{"type":"bar","data":{"labels":["A"],"datasets":[{"label":"L","data":[2]}]}}','"data":[2]'],
    ['function_plot','```function_plot\n{"data":[{"fn":"sin(x)"}]}\n```','{"data":[{"fn":"cos(x)"}]}','cos(x)'],
  ];
  SPECIAL_FENCES.forEach(([lang,fixture,changed,needle],fi)=>{
    test('特殊围栏','编辑源码往返撤销 '+String(fi+1).padStart(2,'0')+'：'+lang,'编辑框提交 → 源码往返 → 撤销',async()=>{
      resetOne('fence-'+lang+'.md',fixture);
      await sleep(700);
      let block=q('#editor .fence-block[data-lang="'+lang+'"]');
      ok('特殊围栏',lang+' 生成围栏块','.fence-block',!!block,'blocks='+blocks().length+' md='+mdTail().length+' 字符');
      if(!block)return;
      const toggle=block.querySelector('.fence-toggle');
      ok('特殊围栏',lang+' 操作栏存在','.fence-toggle',!!toggle,'操作栏按钮='+(block?block.querySelectorAll('.fence-toggle,button').length:0));
      if(!toggle)return;
      clickEl(toggle);await settle();
      const area=block.querySelector('.fence-edit');
      ok('特殊围栏',lang+' 编辑框可见','.fence-edit 非 hidden',!!area&&!area.hidden,'hidden='+(area?String(!!area.hidden):'无编辑框'));
      if(!area)return;
      area.value=changed;
      area.dispatchEvent(new W.KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}));
      await sleep(500);await settle();
      ok('特殊围栏',lang+' 提交写入 dataset.code','dataset.code 包含新内容',String(block.dataset.code||'').includes(needle),String(block.dataset.code||''));
      await opSource();
      ok('特殊围栏',lang+' 源码往返保留新内容','正文包含新内容',mdTail().includes(needle),mdTail());
      A.undo();await settle();
      ok('特殊围栏',lang+' 撤销恢复原内容','正文不再包含新内容',!mdTail().includes(needle),mdTail());
    });
  });

  // 表格语法变体：对齐、无外侧竖线、转义竖线、行内格式、空单元格、单列、宽表、CJK、<br>
  const wideTableMd=()=>'| '+Array.from({length:18},(_,i)=>'C'+i).join(' | ')+' |\n| '+Array.from({length:18},()=>':---:').join(' | ')+' |\n| '+Array.from({length:18},(_,i)=>'v'+i).join(' | ')+' |';
  const TABLE_VARIANTS=[
    ['基本表格','| A | B |\n| --- | --- |\n| 1 | 2 |',2,2,tb=>{const c=Array.from(tb.querySelectorAll('tbody td')).map(x=>x.textContent.trim());return c.length===2&&c[0]==='1'&&c[1]==='2';}],
    ['列对齐','| 左 | 中 | 右 |\n| :--- | :---: | ---: |\n| a | b | c |',2,3,tb=>Array.from(tb.querySelectorAll('tr')[0].children).map(c=>c.dataset.align).join(',')==='left,center,right'],
    ['无外侧竖线','A | B\n--- | ---\n1 | 2',2,2,tb=>{const rows=Array.from(tb.querySelectorAll('tr')).map(r=>Array.from(r.children).map(c=>c.textContent.trim()).join('|'));return rows.length===2&&rows[0]==='A|B'&&rows[1]==='1|2';}],
    ['转义竖线','| A | B |\n| --- | --- |\n| a \\| b | c |',2,2,tb=>tb.querySelector('tbody td')?.textContent.includes('a | b')],
    ['单元格行内格式','| **粗** | `code` | [链接](https://example.com) |\n| --- | --- | --- |\n| x | y | z |',2,3,tb=>!!tb.querySelector('strong')&&!!tb.querySelector('code')&&!!tb.querySelector('a')],
    ['空单元格','| A | B | C |\n| --- | --- | --- |\n|  | 2 |  |',2,3,tb=>Array.from(tb.querySelectorAll('tbody td')).filter(c=>c.textContent==='').length>=2],
    ['单列表格','| H |\n| --- |\n| 1 |\n| 2 |',3,1,tb=>Array.from(tb.querySelectorAll('tr')).map(r=>r.textContent.trim()).join('|')==='H|1|2'],
    ['宽表格',wideTableMd(),2,18,tb=>{const sc=q('.table-scroll',tb.closest('.table-block'));return !!sc&&sc.scrollWidth>sc.clientWidth+1;}],
    ['CJK 长内容','| 名称 | 说明 |\n| --- | --- |\n| 中文测试 | 这是一段很长的中文单元格内容，用于验证表格换行与序列化 |',2,2,tb=>tb.textContent.includes('中文测试')],
    ['单元格内换行','| A | B |\n| --- | --- |\n| x<br>y | z |',2,2,tb=>tb.querySelector('tbody td')?.innerHTML.includes('<br')],
  ];
  TABLE_VARIANTS.forEach(([label,fixture,nrows,ncols,check],ti)=>{
    test('表格变体','加载/源码往返 '+String(ti+1).padStart(2,'0')+'：'+label,'渲染 → 行列数 → 特征 → 源码往返',async()=>{
      resetOne('table-'+String(ti+1).padStart(2,'0')+'.md',fixture);
      await sleep(180);
      const tb=tableEl();
      ok('表格变体',label+' 已渲染','.table-block table',!!tb,tableSig());
      if(!tb)return;
      eq('表格变体',label+' 行数','期望行数',String(nrows),String(tableRows().length));
      eq('表格变体',label+' 列数','期望列数',String(ncols),String(tableRows()[0]?tableRows()[0].children.length:0));
      ok('表格变体',label+' 特征成立','特征检查',!!check(tb),tableSig());
      const base=mdTail();
      await opSource();
      eq('表格变体',label+' 源码往返稳定','源码 → 渲染',base,mdTail());
    });
  });

  // 表格语法变体 × 三种操作顺序：粘贴、撤销、重做、源码往返
  const seqTag=(file)=>{const m=/table-seq-(\d+)-(\d)/.exec(String(file));return m?('变体'+m[1]+'/序'+(Number(m[2])+1)):String(file);};
  const TABLE_ORDERS=[
    ['粘贴→撤销→重做→源码',async(mark,file,fixture)=>{
      resetOne(file,fixture);await sleep(120);await pasteInTableCell(1,0,mark);
      ok('表格顺序','粘贴写入单元格 ['+seqTag(file)+']','paste',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      A.undo();await settle();ok('表格顺序','撤销移除粘贴 ['+seqTag(file)+']','undo',!String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      A.redo();await settle();ok('表格顺序','重做恢复粘贴 ['+seqTag(file)+']','redo',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      await opSource();ok('表格顺序','源码往返保留粘贴 ['+seqTag(file)+']','source',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
    }],
    ['源码→粘贴→撤销→重做',async(mark,file,fixture)=>{
      resetOne(file,fixture);await sleep(120);await opSource();
      ok('表格顺序','源码往返后表格仍在 ['+seqTag(file)+']','source',!!tableEl(),tableSig());
      await pasteInTableCell(1,0,mark);ok('表格顺序','源码往返后粘贴 ['+seqTag(file)+']','paste',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      A.undo();await settle();ok('表格顺序','粘贴后撤销 ['+seqTag(file)+']','undo',!String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      A.redo();await settle();ok('表格顺序','撤销后重做 ['+seqTag(file)+']','redo',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
    }],
    ['粘贴→源码→撤销→重做',async(mark,file,fixture)=>{
      resetOne(file,fixture);await sleep(120);await pasteInTableCell(1,0,mark);
      ok('表格顺序','粘贴后切换源码 ['+seqTag(file)+']','paste',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      await opSource();ok('表格顺序','源码往返保留内容 ['+seqTag(file)+']','source',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      A.undo();await settle();ok('表格顺序','源码往返后撤销 ['+seqTag(file)+']','undo',!String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
      A.redo();await settle();ok('表格顺序','源码往返后重做 ['+seqTag(file)+']','redo',String(tableCell(1,0)?.textContent||'').includes(mark),tableSig());
    }],
  ];
  TABLE_ORDERS.forEach(([orderLabel,runOrder],oi)=>{
    TABLE_VARIANTS.forEach(([label],vi)=>{
      test('表格顺序','变体'+String(vi+1).padStart(2,'0')+' '+orderLabel,'表格语法 '+label+' → '+orderLabel,async()=>{
        await runOrder('ZQ'+(vi+1)+''+(oi+1),'table-seq-'+String(vi+1).padStart(2,'0')+'-'+oi+'.md',TABLE_VARIANTS[vi][1]);
      });
    });
  });

  // 表格增强操作：对齐、缩放、行列移动、区域粘贴、TSV/HTML 粘贴、CSV、宽表、引用内操作
  test('表格操作','整列对齐写入并保留对齐语法','工具栏 → 居中对齐',async()=>{
    resetOne('table-align.md','| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(180);
    await focusTableCell(0,0);
    const btn=q('.table-block .table-tools [data-act="align-center"]');
    ok('表格操作','对齐按钮存在','data-act=align-center',!!btn,'工具按钮数='+qa('.table-block .table-tools [data-act]').length);
    if(btn){btn.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));await settle();}
    eq('表格操作','整列对齐写入 DOM','th/td dataset.align=center',Array.from(tableRows()).map(()=> 'center').join(','),Array.from(tableRows()).map(r=>r.children[0]&&r.children[0].dataset.align).join(','));
    ok('表格操作','源码保留居中标记','序列化含 :---:',mdTail().includes(':---:'),mdTail());
  });

  test('表格操作','调整表格为 4 行 × 2 列并可撤销','表格 → 调整尺寸',async()=>{
    resetOne('table-resize.md','| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |');await sleep(180);
    await focusTableCell(0,0);
    const oldPrompt=W.prompt,oldConfirm=W.confirm,answers=['4','2'];
    W.prompt=()=>answers.shift();W.confirm=()=>true;
    try{A.tableOp('resize');await settle();}finally{W.prompt=oldPrompt;W.confirm=oldConfirm;}
    eq('表格操作','调整后行数','期望 4','4',String(tableRows().length));
    eq('表格操作','调整后列数','期望 2','2',String(tableRows()[0]?tableRows()[0].children.length:0));
    A.undo();await settle();
    eq('表格操作','撤销恢复原行数（resize 4×2）','期望 2','2',String(tableRows().length));
    eq('表格操作','撤销恢复原列数（resize 4×2）','期望 3','3',String(tableRows()[0]?tableRows()[0].children.length:0));
  });

  test('表格操作','下移当前行并可撤销','表格 → 下移当前行',async()=>{
    resetOne('table-row-move.md','| H |\n| --- |\n| A |\n| B |\n| C |');await sleep(180);
    await focusTableCell(1,0);
    A.tableOp('row-move-down');await settle();
    eq('表格操作','A 行下移','body 顺序 B,A,C','B,A,C',Array.from(tableRows()).slice(1).map(r=>r.textContent.trim()).join(','));
    A.undo();await settle();
    eq('表格操作','撤销恢复行序','body 顺序 A,B,C','A,B,C',Array.from(tableRows()).slice(1).map(r=>r.textContent.trim()).join(','));
  });

  test('表格操作','右移当前列并可撤销','表格 → 右移当前列',async()=>{
    resetOne('table-col-move.md','| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |');await sleep(180);
    await focusTableCell(0,0);
    A.tableOp('col-move-right');await settle();
    eq('表格操作','A 列右移','表头顺序 B,A,C','B,A,C',Array.from(tableRows()[0].children).map(c=>c.textContent.trim()).join(','));
    A.undo();await settle();
    eq('表格操作','撤销恢复列序','表头顺序 A,B,C','A,B,C',Array.from(tableRows()[0].children).map(c=>c.textContent.trim()).join(','));
  });

  test('表格操作','区域粘贴自动扩行扩列并可撤销','1×1 目标粘贴 3×3 区域',async()=>{
    resetOne('table-range.md','| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(180);
    const target=await focusTableCell(1,0);
    if(!target)return;
    const pasted=A.pasteCellRange(target,[['X','Y','Z'],['P','Q','R'],['M','N','O']]);await settle();
    ok('表格操作','区域粘贴返回成功','pasteCellRange=true',pasted===true,String(pasted));
    ok('表格操作','粘贴后自动扩列','列数 >= 3',(tableRows()[0]?.children.length||0)>=3,String(tableRows()[0]?.children.length));
    ok('表格操作','粘贴后自动扩行','行数 >= 4',tableRows().length>=4,String(tableRows().length));
    A.undo();await settle();
    eq('表格操作','撤销恢复原列数（区域粘贴后）','期望 2','2',String(tableRows()[0]?tableRows()[0].children.length:0));
  });

  test('表格操作','TSV 引号与换行粘贴','单元格粘贴 TSV',async()=>{
    resetOne('table-tsv.md','| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(180);
    const cell=await focusTableCell(1,0);
    if(!cell)return;
    const ev=new W.Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(ev,'clipboardData',{value:{files:[],getData:t=>t==='text/plain'?'a\t"x\\ny"\nb\tc':'',}});
    cell.dispatchEvent(ev);await settle();
    ok('表格操作','TSV 第二格包含换行内容','cell(1,1) 含 x/y',String(tableCell(1,1)?.textContent||'').includes('x')&&String(tableCell(1,1)?.textContent||'').includes('y'),tableCell(1,1)?.textContent);
  });

  test('表格操作','HTML 表格 colspan 展开粘贴','HTML table → 单元格',async()=>{
    resetOne('table-html.md','| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(180);
    const cell=await focusTableCell(1,0);
    if(!cell)return;
    const ev=new W.Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(ev,'clipboardData',{value:{files:[],getData:t=>t==='text/html'?'<table><tr><th colspan="2">A</th></tr><tr><td>B</td><td>C</td></tr></table>':'',}});
    cell.dispatchEvent(ev);await settle();
    ok('表格操作','colspan 首格扩为 A','cell(1,0) 含 A',String(tableCell(1,0)?.textContent||'').includes('A'),tableCell(1,0)?.textContent);
    ok('表格操作','colspan 后续格补空','cell(1,1) 为空',tableCell(1,1)?.textContent==='',tableCell(1,1)?.textContent);
  });

  test('表格操作','CSV 引号逗号与换行导入','导入 CSV',async()=>{
    resetOne('table-csv.md','placeholder');await sleep(180);
    const imported=W.ME_TEST.importCsvText('name,note\nA,"x,y"\nB,"line1\nline2"','table.csv');
    await settle();
    ok('表格操作','CSV 导入返回成功','importCsvText=true',imported===true,'返回值='+String(imported)+' 表格块='+(tableEl()?1:0));
    ok('表格操作','CSV 生成表格','.table-block table',!!tableEl(),tableSig());
    ok('表格操作','CSV 引号逗号合并','cell(1,1) 含 x,y',String(tableCell(1,1)?.textContent||'').includes('x,y'),tableCell(1,1)?.textContent);
    ok('表格操作','CSV 引号换行合并','cell(2,1) 含 line1/line2',String(tableCell(2,1)?.textContent||'').includes('line1')&&String(tableCell(2,1)?.textContent||'').includes('line2'),tableCell(2,1)?.textContent);
  });

  test('表格操作','表格工具栏导入 CSV 文件','表格工具栏 → 导入CSV → 选择文件',async()=>{
    resetOne('table-csv-toolbar.md','| 旧 | 表 |\n| --- | --- |\n| 1 | 2 |');await sleep(280);
    const cell=await focusTableCell(1,0);
    ok('表格操作','CSV 导入前表格已聚焦','td 存在',!!cell,'activeBlock='+(S().activeBlock?S().activeBlock.tagName.toLowerCase():'null')+' 行数='+tableRows().length);
    const btn=q('.table-block .tt-btn[data-act="import-csv"]');
    ok('表格操作','表格工具栏包含导入CSV','[data-act=import-csv]',!!btn,'工具栏按钮='+qa('.table-block .tt-btn').length);
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'&&String(this.accept||'').includes('.csv')){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      clickEl(btn);const opened=await waitFor(()=>!!input,2500);
      ok('表格操作','导入CSV打开文件选择器','accept 含 .csv',opened&&String(input.accept).includes('.csv'),input&&input.accept);
      const file=new W.File(['name,note\nA,"x,y"\nB,"line1\nline2"'],'menu.csv',{type:'text/csv'});
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      input.dispatchEvent(new W.Event('change',{bubbles:true}));
      const done=await waitFor(()=>qa('#toast-wrap .toast').some(x=>x.textContent.includes('已导入')),8000);await settle();
      ok('表格操作','CSV 文件导入完成提示','toast 含已导入',done,qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      eq('表格操作','CSV 导入不重复追加表格','.table-block 数量','1',String(qa('#editor .table-block').length));
      ok('表格操作','CSV 表头替换为 name','第一格 name',String(q('.table-block th')&&q('.table-block th').textContent||'').includes('name'),q('.table-block th')&&q('.table-block th').textContent);
      ok('表格操作','CSV 引号换行仍合并','cell(2,1) 含 line1/line2',String(tableCell(2,1)?.textContent||'').includes('line1')&&String(tableCell(2,1)?.textContent||'').includes('line2'),tableCell(2,1)?.textContent);
    }finally{proto.click=oldClick;}
  });

  test('表格操作','宽表格在容器内横向滚动','18 列宽表',async()=>{
    resetOne('table-wide.md',wideTableMd());await sleep(250);
    const sc=q('.table-block .table-scroll');
    ok('表格操作','宽表滚动容器存在','.table-scroll',!!sc,sc?('scrollWidth='+sc.scrollWidth+' clientWidth='+sc.clientWidth):'无容器');
    ok('表格操作','宽表触发横向滚动','scrollWidth > clientWidth',!!sc&&sc.scrollWidth>sc.clientWidth+1,sc&&`${sc.scrollWidth}/${sc.clientWidth}`);
    ok('表格操作','页面不横向溢出','documentElement 宽度',D.documentElement.scrollWidth<=D.documentElement.clientWidth+1,D.documentElement.scrollWidth+'/'+D.documentElement.clientWidth);
  });

  test('表格操作','引用内表格仍可加行','表格移入引用块 → + 行',async()=>{
    resetOne('table-quote.md','| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(180);
    const table=tableEl();if(!table)return;
    const block=table.closest('.table-block');
    const quote=D.createElement('div');quote.className='md-block';quote.dataset.type='quote';quote.setAttribute('contenteditable','false');
    block.parentNode.insertBefore(quote,block);quote.appendChild(block);await settle();
    await focusTableCell(1,0);
    const before=tableRows().length;
    A.tableOp('row-add-below');await settle();
    ok('表格操作','引用内表格加行生效','行数 +1',tableRows().length===before+1,`${before}->${tableRows().length}`);
  });
  setJourneySuite('');
})();
