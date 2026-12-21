/* Auto-split from tests/mode-edit-matrix.test.html — suite: 03-order-ime-selection-blocks */
(function(){
  setModeMatrixSuite('03-order-ime-selection-blocks');

  // 12. 源码输入软换行/空行
  msg('编辑后切换','源码软换行 → 渲染','保留用户换行',async()=>{
    load('A\nB');A.toggleSource();await settle();
    ta.value='A\nC\nB';ta.setSelectionRange(4,4);
    ta.dispatchEvent(inputEvent('input',{inputType:'insertText'}));await sleep(30);await settle();
    eq('编辑后切换','源码软换行','源码内容', 'A\nC\nB', mdTail());
    A.toggleSource();await settle();
    eq('编辑后切换','源码软换行切渲染','保留行结构', 'A\nC\nB', mdTail());
    A.toggleSource();await settle();
    eq('编辑后切换','软换行回源码','源码内容', 'A\nC\nB', ta.value.replace(/\n+$/,''));
  });

  // 13. 多步编辑操作顺序：不是单步动作，而是“前一步改变后，后一步是否落在正确的文本/光标/撤销栈”
  msg('操作顺序','输入→加粗→继续输入→撤销/重做','连续动作栈',async()=>{
    load('alpha');selectBlock(0,0,5);pressHotId('bold');await settle();
    eq('操作顺序','第 1 步 加粗整段','加粗','**alpha**',mdTail());
    focusBlock(0,7);typeText('X');await settle();
    eq('操作顺序','第 2 步 在格式后继续输入','光标在闭合标记前','**alphaX**',mdTail());
    pressHotId('undo');await settle();
    eq('操作顺序','撤销 1：只回退输入','保留加粗','**alpha**',mdTail());
    pressHotId('undo');await settle();
    eq('操作顺序','撤销 2：再回退加粗','原始文本','alpha',mdTail());
    pressHotId('redo');await settle();
    eq('操作顺序','重做 1：恢复加粗','**alpha**','**alpha**',mdTail());
    pressHotId('redo');await settle();
    eq('操作顺序','重做 2：恢复输入','**alphaX**','**alphaX**',mdTail());
  });

  msg('操作顺序','连续行内格式：加粗→斜体→取消加粗→取消斜体','嵌套格式与取消顺序',async()=>{
    load('alpha beta');selectBlock(0,6,10);pressHotId('bold');await settle();
    eq('操作顺序','第 1 步 加粗 beta','alpha **beta**','alpha **beta**',mdTail());
    selectVisible(0,'beta');pressHotId('italic');await settle();
    eq('操作顺序','第 2 步 在加粗内套斜体','三层标记','alpha ***beta***',mdTail());
    selectVisible(0,'beta');pressHotId('bold');await settle();
    eq('操作顺序','第 3 步 取消外层加粗','只留斜体','alpha *beta*',mdTail());
    selectVisible(0,'beta');pressHotId('italic');await settle();
    eq('操作顺序','第 4 步 取消斜体','恢复原文','alpha beta',mdTail());
  });

  msg('操作顺序','块类型连续切换：段落→H1→无序列表→引用→正文','块级动作顺序',async()=>{
    load('alpha');focusBlock(0,0);pressHotId('h1');await settle();
    eq('操作顺序','第 1 步 段落转 H1','# alpha','# alpha',mdTail());
    focusBlock(0,0);pressHotId('ul');await settle();
    eq('操作顺序','第 2 步 H1 转无序列表','- alpha','- alpha',mdTail());
    focusBlock(0,0);pressHotId('quote');await settle();
    eq('操作顺序','第 3 步 列表转引用','> alpha','> alpha',mdTail());
    focusBlock(0,0);pressHotId('text');await settle();
    eq('操作顺序','第 4 步 引用转正文','alpha','alpha',mdTail());
  });

  msg('操作顺序','源码块类型连续切换：H1→H2→引用→正文','源码行首动作顺序',async()=>{
    load('alpha');A.toggleSource();await settle();taSet(0);
    pressHotId('h1',ta);await settle();eq('操作顺序','源码第 1 步 H1','# alpha','# alpha',mdTail());
    taSet(0);pressHotId('h2',ta);await settle();eq('操作顺序','源码第 2 步 H2','## alpha','## alpha',mdTail());
    taSet(0);pressHotId('quote',ta);await settle();eq('操作顺序','源码第 3 步 引用','> alpha','> alpha',mdTail());
    taSet(0);pressHotId('text',ta);await settle();eq('操作顺序','源码第 4 步 正文','alpha','alpha',mdTail());
  });

  msg('操作顺序','跨模式输入链：渲染→源码→渲染→撤销/重做','每种模式各输入一次后按栈回退',async()=>{
    load('alpha');ev('History.mergeMs=0');
    try{
      focusBlock(0,5);typeText('R');await settle();
      eq('操作顺序','第 1 步 渲染输入 R','alphaR','alphaR',mdTail());
      A.toggleSource();await settle();taSet(6);taReplace(6,6,'S');await sleep(30);
      eq('操作顺序','第 2 步 源码输入 S','alphaRS','alphaRS',mdTail());
      A.toggleSource();await settle();focusBlock(0,7);typeText('T');await settle();
      eq('操作顺序','第 3 步 渲染输入 T','alphaRST','alphaRST',mdTail());
      pressHotId('undo');await settle();eq('操作顺序','撤销 1 回退 T','alphaRS','alphaRS',mdTail());
      pressHotId('undo');await settle();eq('操作顺序','撤销 2 回退 S','alphaR','alphaR',mdTail());
      pressHotId('undo');await settle();eq('操作顺序','撤销 3 回退 R','alpha','alpha',mdTail());
      pressHotId('redo');await settle();eq('操作顺序','重做 1 恢复 R','alphaR','alphaR',mdTail());
      pressHotId('redo');await settle();eq('操作顺序','重做 2 恢复 S','alphaRS','alphaRS',mdTail());
      pressHotId('redo');await settle();eq('操作顺序','重做 3 恢复 T','alphaRST','alphaRST',mdTail());
    }finally{ev('History.mergeMs=1000');}
  });

  msg('操作顺序','跨块加粗→切源码→切回渲染','跨块格式后再切模式',async()=>{
    load('alpha\n\nbeta');
    const b0=vb()[0],b1=vb()[1];
    const n0=D.createTreeWalker(b0,NodeFilter.SHOW_TEXT).nextNode();
    const n1=D.createTreeWalker(b1,NodeFilter.SHOW_TEXT).nextNode();
    const r=D.createRange();r.setStart(n0,0);r.setEnd(n1,n1.nodeValue.length);
    const sel=W.getSelection();sel.removeAllRanges();sel.addRange(r);S().activeBlock=b0;
    pressHotId('bold');await settle();
    eq('操作顺序','第 1 步 跨块加粗','**alpha** / **beta**','**alpha**\n\n**beta**',mdTail());
    A.toggleSource();await settle();
    eq('操作顺序','第 2 步 切源码','标记保留','**alpha**\n\n**beta**',mdTail());
    A.toggleSource();await settle();
    eq('操作顺序','第 3 步 切回渲染','标记保留','**alpha**\n\n**beta**',mdTail());
  });

  // 14. 输入法组合输入：compositionstart/update/end 的中间态
  msg('输入法组合','中文单字/候选/加粗内/标题/源码','composition 事件链',async()=>{
    await imeCase('alpha',5,'中','正文末尾组合中文','alpha中');
    await imeCase('alpha',5,'中文','候选连续输入','alpha中文');
    await imeCase('alpha',5,'，','中文标点','alpha，');
    await imeCase('alpha **beta**',9,'中','加粗内部组合','alpha **b中eta**');
    await imeCase('# alpha',7,'中','标题内容组合','# alpha中');
    load('alpha');A.toggleSource();await settle();taSet(5);compStart();
    ta.value='alpha中';ta.setSelectionRange(6,6);ta.dispatchEvent(inputEvent('input',{inputType:'insertCompositionText',data:'中'}));
    compUpdate('中');compEnd('中');await sleep(30);await settle();
    eq('输入法组合','源码 textarea 组合输入','compositionend 后提交','alpha中',mdTail());
  });

  msg('输入法组合','组合后撤销/重做','组合结束作为一个 typing 步骤',async()=>{
    await imeCase('alpha',5,'中','准备','alpha中');
    pressHotId('undo');await settle();
    eq('输入法组合','组合后撤销','回到 alpha','alpha',mdTail());
    pressHotId('redo');await settle();
    eq('输入法组合','组合后重做','恢复组合文本','alpha中',mdTail());
  });

  // 15. 真实选区方向/扩选
  msg('真实选区','反向选择与 word 扩选','DOM Selection 方向',async()=>{
    load('alpha beta');const n=firstTextNode(vb()[0]);
    setDirectionalSelection(n,10,n,6);
    eq('真实选区','反向选择 anchor','anchor 在 beta 末尾',10,W.getSelection().anchorOffset);
    eq('真实选区','反向选择 focus','focus 在 beta 开头',6,W.getSelection().focusOffset);
    const bm=A.visibleCanonicalBookmark();eq('真实选区','反向选择起点','规范化起点',6,bm.start);eq('真实选区','反向选择终点','规范化终点',10,bm.end);
    pressHotId('bold');await settle();
    eq('真实选区','反向选择后加粗','alpha **beta**','alpha **beta**',mdTail());

    load('alpha beta');const n2=firstTextNode(vb()[0]);const sel=W.getSelection();sel.collapse(n2,10);
    sel.modify('extend','backward','word');
    const c=A.getCaret(vb()[0]);
    eq('真实选区','Ctrl/Shift+方向键按词扩选','选区起点',6,c.s);
    eq('真实选区','Ctrl/Shift+方向键按词扩选','选区终点',10,c.e);
    pressHotId('bold');await settle();
    eq('真实选区','按词扩选后加粗','alpha **beta**','alpha **beta**',mdTail());
  });

  msg('真实选区','标题内容选区与跨内联标记选区','块内选区',async()=>{
    load('# alpha');selectBlock(0,2,7);pressHotId('bold');await settle();
    eq('真实选区','标题内容加粗','# **alpha**','# **alpha**',mdTail());
    load('alpha **bold** beta');const b=vb()[0];A.setCaret(b,8,12);S().activeBlock=b;
    pressHotId('italic');await settle();
    eq('真实选区','跨标记选区套斜体','外层加斜体','alpha ***bold*** beta',mdTail());
  });

  // 16. 块边界编辑
  msg('块边界','段落/标题/列表/引用 Enter 拆分','块首块中块尾',async()=>{
    load('alpha');focusBlock(0,2);keydown(editor,'Enter');await settle();
    eq('块边界','段落中间 Enter','拆成两段','al\n\npha',mdTail());
    load('alpha');focusBlock(0,5);keydown(editor,'Enter');await settle();
    eq('块边界','段落末尾 Enter','新增空段','alpha',mdTail());
    load('# alpha');focusBlock(0,3);keydown(editor,'Enter');await settle();
    eq('块边界','标题内容中间 Enter','标题保留前缀','# a\n\nlpha',mdTail());
    load('1. one');focusBlock(0,6);keydown(editor,'Enter');await settle();
    eq('块边界','有序列表 Enter 自动编号','1. one / 2.','1. one\n2. ',mdTail());
    load('> quote');focusBlock(0,7);keydown(editor,'Enter');await settle();
    eq('块边界','引用 Enter 续引用','> quote / >','> quote\n> ',mdTail());
  });

  msg('块边界','空列表退出/列表首 Backspace/标题降级','结构边界',async()=>{
    load('- ');focusBlock(0,2);keydown(editor,'Enter');await settle();
    eq('块边界','空列表项 Enter 退出列表','空段落','',mdTail());
    load('- alpha');focusBlock(0,0);keydown(editor,'Backspace');await settle();
    eq('块边界','列表首 Backspace 降级','alpha','alpha',mdTail());
    load('# alpha');focusBlock(0,2);keydown(editor,'Backspace');await settle();
    eq('块边界','标题内容首 Backspace 降级','alpha','alpha',mdTail());
  });

  msg('块边界','段落合并/软换行 Backspace/代码块 Enter','删除与代码边界',async()=>{
    load('alpha\n\nbeta');focusBlock(1,0);keydown(editor,'Backspace');await settle();
    eq('块边界','第二段首 Backspace 合并','alpha\\nbeta','alpha\nbeta',mdTail());
    load('A\nB');focusBlock(0,2);keydown(editor,'Backspace');await settle();
    eq('块边界','软换行首 Backspace','去掉换行','AB',mdTail());
    load('```js\nlet x=1;\n```');const code=q('#editor code');A.setCaret(code,3);S().activeBlock=vb()[0];
    keydown(editor,'Enter');await settle();
    eq('块边界','代码块 Enter 插入换行','let\\n x=1','```js\nlet\n x=1;\n```',mdTail());
  });

  msg('块边界','Tab 缩进/Shift+Tab/表格 Tab','缩进与表格移动',async()=>{
    load('- alpha');focusBlock(0,2);keydown(editor,'Tab');await settle();
    eq('块边界','列表 Tab 缩进','两空格缩进','  - alpha',mdTail());
    focusBlock(0,4);keydown(editor,'Tab',{shiftKey:true});await settle();
    eq('块边界','Shift+Tab 减少缩进','回到顶层','- alpha',mdTail());
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');const first=q('#editor td, #editor th');A.setCaret(first,0);S().activeBlock=vb()[0];
    keydown(first,'Tab');await settle();
    const cell=A.activeCell&&A.activeCell();
    eq('块边界','表格 Tab 移到下一格','cellIndex=1',1,cell&&cell.cellIndex);
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');const first2=q('#editor td, #editor th');A.setCaret(first2,0);S().activeBlock=vb()[0];
    const rows0=qa('#editor tr').length;
    keydown(editor,'Enter');await settle();
    eq('块边界','表格 Enter 插入行','行数 +1',rows0+1,qa('#editor tr').length);
  });

  // 17. 撤销栈语义
  msg('撤销语义','typing 合并/拆分与 redo 失效','History.mergeMs',async()=>{
    load('alpha');focusBlock(0,5);typeText('A');await sleep(20);typeText('B');await settle();
    pressHotId('undo');await settle();
    eq('撤销语义','mergeMs 内连续输入合并','一次撤销回到 alpha','alpha',mdTail());
    pressHotId('redo');await settle();
    eq('撤销语义','重做恢复合并输入','alphaAB','alphaAB',mdTail());
    load('alpha');ev('History.mergeMs=0');try{
      focusBlock(0,5);typeText('A');await settle();typeText('B');await settle();
      pressHotId('undo');await settle();
      eq('撤销语义','mergeMs=0 第一次撤销','只回退 B','alphaA',mdTail());
      pressHotId('undo');await settle();
      eq('撤销语义','mergeMs=0 第二次撤销','回退 A','alpha',mdTail());
    }finally{ev('History.mergeMs=1000');}
    load('alpha');focusBlock(0,5);typeText('A');await settle();pressHotId('undo');await settle();
    focusBlock(0,5);typeText('B');await settle();pressHotId('redo');await settle();
    eq('撤销语义','撤销后新编辑清空 redo','保持 alphaB','alphaB',mdTail());
  });

  msg('撤销语义','格式撤销/列表编号撤销/表格行撤销','结构操作历史',async()=>{
    load('alpha beta');selectBlock(0,6,10);pressHotId('bold');await settle();
    pressHotId('undo');await settle();
    eq('撤销语义','加粗后撤销','alpha beta','alpha beta',mdTail());
    load('1. one');focusBlock(0,6);keydown(editor,'Enter');await settle();
    const before=mdTail();
    pressHotId('undo');await settle();
    eq('撤销语义','列表 Enter 后撤销','回到单项','1. one',mdTail());
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');const first=q('#editor td, #editor th');A.setCaret(first,0);S().activeBlock=vb()[0];
    const rows0=qa('#editor tr').length;A.tableOp('row-add-below');await settle();
    const rows1=qa('#editor tr').length;
    pressHotId('undo');await settle();
    eq('撤销语义','表格加行后撤销','行数回退',rows0,qa('#editor tr').length);
  });
  setModeMatrixSuite('');
})();
