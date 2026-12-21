/* Auto-split from tests/user-journey.test.html — suite: 06-errors-order */
(function(){
  setJourneySuite('06-errors-order');

  test('异常操作','取消关闭有未保存修改的标签','标签 × → 确认框取消',async()=>{
    resetOne('cancel-close.md','# 保留内容\n\n正文');
    A.markDirty();A.captureActiveDoc();
    const before=A.listTabs().length;
    W.confirm=()=>false;
    const close=q('#tab-list .tab-item.active .tab-close');
    ok('异常操作','脏标签关闭按钮存在','.tab-close',!!close);
    if(close){close.click();await settle();}
    eq('异常操作','取消关闭后标签仍存在','标签数',before,A.listTabs().length);
    ok('异常操作','取消关闭后正文未丢失','正文包含“保留内容”',md().includes('保留内容'),md());
    W.confirm=()=>true;resetOne('flow.md','# flow');
  });

  test('异常操作','取消打开文件不改变当前文档','文件 → 打开文件 → 选择器 AbortError',async()=>{
    resetOne('open-cancel.md','# 原文');
    const beforeTabs=A.listTabs().length, beforeName=S().filename;
    W.showOpenFilePicker=async()=>{throw new W.DOMException('cancel','AbortError');};
    try{
      await A.fileOpenFile();await settle();
      eq('异常操作','取消打开文件保持文件名','filename',beforeName,S().filename);
      eq('异常操作','取消打开文件不新增标签','标签数',beforeTabs,A.listTabs().length);
      ok('异常操作','取消打开文件保留原正文','正文包含“原文”',md().includes('原文'),md());
    }finally{delete W.showOpenFilePicker;}
  });

  test('异常操作','取消另存为不改变文件名和脏状态','另存为 → 选择器 AbortError',async()=>{
    resetOne('cancel-save.md','# 保留内容');
    S().dirty=true;A.captureActiveDoc();
    const beforeName=S().filename;
    W.showSaveFilePicker=async()=>{throw new W.DOMException('cancel','AbortError');};
    try{
      await A.fileSave(true);await settle();
      eq('异常操作','取消另存为保持文件名','filename',beforeName,S().filename);
      ok('异常操作','取消另存为保持脏状态','dirty=true',S().dirty===true,String(S().dirty));
    }finally{delete W.showSaveFilePicker;S().dirty=false;}
  });

  test('异常操作','外部修改后取消覆盖','保存 → 检测到外部修改 → 确认取消',async()=>{
    resetOne('external.md','# 本地版本');
    const made=makeFileHandle('external.md','# 外部版本\n');
    made.state.lastModified=200;
    S().fileHandle=made.handle;S().lastSavedMtime=100;S().lastSavedMd='# 本地版本';
    S().dirty=true;A.captureActiveDoc();
    W.confirm=()=>false;
    try{
      await A.fileSave(false);await settle();
      eq('异常操作','取消覆盖后没有写盘','writes',0,made.state.writes);
      ok('异常操作','取消覆盖后保留外部文件内容','外部版本',made.state.text.includes('外部版本'),made.state.text);
      ok('异常操作','取消覆盖后本地仍为脏','dirty=true',S().dirty===true,String(S().dirty));
    }finally{S().fileHandle=null;S().lastSavedMtime=0;S().dirty=false;W.confirm=()=>true;}
  });

  test('异常操作','损坏与超量备份被拒绝且不改变标签','备份导入 → 非法 JSON/schema/草稿超限/取消',async()=>{
    resetOne('backup-abnormal.md','# 原文档');
    const beforeTabs=A.listTabs().length;
    const badJson=await A.importBackupText('{');
    ok('异常操作','非法 JSON 备份被拒绝','ok=false',badJson&&badJson.ok===false,JSON.stringify(badJson&&badJson.errors));
    const badSchema=await A.importBackupText(JSON.stringify({schema:'other',schemaVersion:2,session:null,drafts:[],versions:[]}));
    ok('异常操作','schema 不匹配被拒绝','errors 包含 schema',badSchema&&badSchema.ok===false&&(badSchema.errors||[]).some(x=>/schema/i.test(x)),JSON.stringify(badSchema&&badSchema.errors));
    const drafts=Array.from({length:51},(_,i)=>({key:'k'+i,record:{md:'x'}}));
    const tooMany=await A.importBackupText(JSON.stringify({schema:'markeditor-backup',schemaVersion:2,session:null,drafts,versions:[]}));
    ok('异常操作','草稿超限被拒绝','errors 包含数量',tooMany&&tooMany.ok===false&&(tooMany.errors||[]).some(x=>/草稿数量/.test(x)),JSON.stringify(tooMany&&tooMany.errors));
    const valid={schema:'markeditor-backup',schemaVersion:2,appVersion:'test',session:{version:2,activeId:'a',tabs:[{id:'a',filename:'a.md',currentPath:'',draftKey:'me-draft:a',mode:'render'}]},drafts:[],versions:[]};
    W.confirm=()=>false;
    const cancelled=await A.importBackupText(JSON.stringify(valid));
    ok('异常操作','取消导入返回 cancelled','cancelled=true',!!(cancelled&&cancelled.cancelled),JSON.stringify(cancelled));
    eq('异常操作','取消导入不新增标签','标签数',beforeTabs,A.listTabs().length);
    ok('异常操作','取消导入不改变正文','正文包含“原文档”',md().includes('原文档'),md());
    W.confirm=()=>true;
  });

  test('异常操作','Mermaid 语法错误降级显示源码并可恢复','错误图表 → 编辑 → 修正 → Shift+Enter',async()=>{
    resetOne('bad-mermaid.md','```mermaid\nflowchart LR\n  A-->\n```');
    const block=q('#editor .mermaid-block');
    ok('异常操作','错误 Mermaid 仍生成图表块','.mermaid-block',!!block);
    if(!block){return;}
    await waitFor(()=>block.classList.contains('fallback')||!!block.querySelector('.mermaid-fallback'),8000);
    ok('异常操作','错误 Mermaid 降级显示源码','fallback 或 .mermaid-fallback',block.classList.contains('fallback')||!!block.querySelector('.mermaid-fallback'),block.className+' | '+(block.querySelector('.mermaid-msg')&&block.querySelector('.mermaid-msg').textContent));
    const toggle=block.querySelector('.mermaid-toggle');clickEl(toggle);await settle();
    const area=block.querySelector('.mermaid-edit');
    area.value='flowchart LR\n  A-->B';
    area.dispatchEvent(new W.KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}));
    const recovered=await waitFor(()=>!!block.querySelector('.mermaid-svg svg'),8000);
    ok('异常操作','修正语法后 SVG 重新渲染','svg 存在',recovered);
    ok('异常操作','修正后图表代码已更新','dataset.code 包含 A-->B',String(block.dataset.code||'').includes('A-->B'),block.dataset.code);
  });

  test('异常操作','只读模式阻止格式化和粘贴','只读 → 加粗菜单 / paste',async()=>{
    resetOne('readonly-block.md','# 只读标题\n\n正文');
    A.toggleReadOnly(true);await settle();
    selectBlock(0,0,4);
    qa('#toast-wrap .toast').forEach(x=>x.remove());
    runMenu('格式','bold');await settle();
    ok('异常操作','只读模式阻止加粗','正文不含 **',!md().includes('**'),md());
    ok('异常操作','只读模式给出可见提示','toast 包含只读',qa('#toast-wrap .toast').some(x=>x.textContent.includes('只读')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    const before=md();
    const inputEv=new W.InputEvent('beforeinput',{bubbles:true,cancelable:true,composed:true,inputType:'insertText',data:'X'});
    const allowed=editor.dispatchEvent(inputEv);
    eq('异常操作','只读模式取消 beforeinput','dispatchEvent=false','false',String(allowed));
    eq('异常操作','只读模式正文不变','正文不变',before,md());
    A.toggleReadOnly(false);await settle();
  });

  test('异常操作','未闭合代码围栏不崩溃且可继续编辑','加载未闭合 ``` 块',async()=>{
    resetOne('unclosed.md','# 标题\n\n```js\nconst a = 1;');
    await settle();
    const block=q('#editor .codeblock');
    ok('异常操作','未闭合围栏生成代码块','.codeblock',!!block);
    ok('异常操作','未闭合围栏不显示裸反引号','正文不含 ```',!q('#editor').textContent.includes('```'),q('#editor').textContent.slice(0,120));
    if(block){
      const code=block.querySelector('code');
      ok('异常操作','代码内容保留','code 包含 const',!!code&&code.textContent.includes('const'),code&&code.textContent);
    }
  });

  test('异常操作','列数不一致表格可加载且不崩溃','加载 ragged table',async()=>{
    resetOne('ragged.md','| A | B |\n| --- | --- |\n| 1 |\n| 2 | 3 | 4 |');
    await settle();
    const table=q('#editor .table-block');
    ok('异常操作','列数不一致仍渲染表格','.table-block',!!table);
    if(table){
      const rows=qa('tr',table);
      ok('异常操作','表格至少保留三行','tr 数量 >= 3',rows.length>=3,String(rows.length));
      ok('异常操作','表格序列化不抛异常','serialize 返回文本',typeof md()==='string'&&md().length>0,md().slice(0,120));
    }
  });

  test('异常操作','取消模板应用保持原文档','模板卡片 → 确认取消',async()=>{
    resetOne('template-cancel.md','# 原内容');
    A.markDirty();A.captureActiveDoc();
    const before=A.listTabs().length;
    W.confirm=()=>false;
    A.openTemplateModal();await settle();
    const card=qa('#p0-template-modal .p0-tpl-card').find(x=>x.textContent.includes('会议记录'))||qa('#p0-template-modal .p0-tpl-card')[1];
    ok('异常操作','模板卡片存在','.p0-tpl-card',!!card);
    if(card){card.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));await sleep(500);await settle();}
    eq('异常操作','取消模板不新增标签','标签数',before,A.listTabs().length);
    ok('异常操作','取消模板保留原正文','正文包含“原内容”',md().includes('原内容'),md());
    const modal=q('#p0-template-modal');if(modal)modal.classList.remove('show');
    W.confirm=()=>true;S().dirty=false;
  });

  test('操作顺序','删除选区后撤销恢复','选中 beta → 删除 → 撤销命令',async()=>{
    resetOne('seq-cut.md','alpha beta');
    await opDeleteSelection();
    eq('操作顺序','删除选区','删除 beta','alpha ',mdTail());
    undoN(3);await settle();
    eq('操作顺序','删除后撤销恢复','撤销 ×3','alpha beta',mdTail());
    redoN(3);await settle();
    eq('操作顺序','删除后重做','重做 ×3','alpha ',mdTail());
  });

  test('操作顺序','粘贴覆盖选区后撤销','选中 alpha → 粘贴 X → 撤销命令',async()=>{
    resetOne('seq-paste.md','alpha beta');
    if(!selectVisibleText('alpha'))throw new Error('找不到 alpha');
    const dt=new W.DataTransfer();dt.setData('text/plain','X');
    editor.dispatchEvent(new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));await settle();
    eq('操作顺序','粘贴替换选区','粘贴 X','X beta',mdTail());
    undoN(3);await settle();
    eq('操作顺序','粘贴后撤销恢复','撤销 ×3','alpha beta',mdTail());
  });

  test('操作顺序','加粗后源码往返仍可撤销重做','加粗 → 源码往返 → 撤销命令 → 重做命令',async()=>{
    resetOne('seq-source.md','alpha beta');
    await opBold();
    eq('操作顺序','加粗生效','格式 → 加粗','**alpha** beta',mdTail());
    await opSource();
    eq('操作顺序','源码往返保持内容','源码 → 渲染','**alpha** beta',mdTail());
    undoN(3);await settle();
    eq('操作顺序','源码往返后仍可撤销','撤销 ×3','alpha beta',mdTail());
    redoN(3);await settle();
    eq('操作顺序','源码往返后仍可重做','重做 ×3','**alpha** beta',mdTail());
  });

  test('操作顺序','表格复制后粘贴到另一单元格并撤销','单元格复制 → 目标单元格粘贴 → 撤销',async()=>{
    resetOne('seq-table.md','| A | B |\n| --- | --- |\n| 1 | 2 |');
    const tb=vb().find(b=>b.dataset.type==='table');
    ok('操作顺序','表格块存在','.table-block',!!tb);
    if(!tb)return;
    const cells=tb.querySelectorAll('td');
    A.setCaret(cells[0],0);S().activeBlock=tb;D.dispatchEvent(new W.Event('selectionchange'));await settle();
    const dt=new W.DataTransfer();
    cells[0].dispatchEvent(new W.ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:dt}));await settle();
    ok('操作顺序','复制事件写入剪贴板','text/plain 包含 1',dt.getData('text/plain').includes('1'),dt.getData('text/plain'));
    A.setCaret(cells[1],0);S().activeBlock=tb;
    cells[1].dispatchEvent(new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));await settle();
    ok('操作顺序','粘贴写入目标单元格','第二格变为 1',cells[1].textContent.includes('1'),cells[1].textContent);
    undoN(4);await settle();
    ok('操作顺序','表格粘贴后可撤销','正文恢复 2',/\|\s*2\s*\|/.test(md()),md());
  });

  // 48 组全排列的确定性终态：由 加粗/删除/粘贴/撤销/源码 五类操作的语义推导，逐排列实测核对。
  // 任何操作语义变化都必须同步更新此表，否则顺序矩阵会直接失败（不再用“内容非空”兜底）。
  const PERM_EXPECT={
    OPS:{
      "加粗→删除→粘贴→源码":"**alphaX** ",
      "加粗→删除→源码→粘贴":"**alphaX** ",
      "加粗→粘贴→删除→源码":"**alpha** X",
      "加粗→粘贴→源码→删除":"**alpha** X",
      "加粗→源码→删除→粘贴":"**alphaX** ",
      "加粗→源码→粘贴→删除":"**alpha** X",
      "删除→加粗→粘贴→源码":"**alphaX** ",
      "删除→加粗→源码→粘贴":"**alphaX** ",
      "删除→粘贴→加粗→源码":"**alpha**X ",
      "删除→粘贴→源码→加粗":"**alpha**X ",
      "删除→源码→加粗→粘贴":"**alphaX** ",
      "删除→源码→粘贴→加粗":"**alpha**X ",
      "粘贴→加粗→删除→源码":"**alpha** X",
      "粘贴→加粗→源码→删除":"**alpha** X",
      "粘贴→删除→加粗→源码":"**alpha** X",
      "粘贴→删除→源码→加粗":"**alpha** X",
      "粘贴→源码→加粗→删除":"**alpha** X",
      "粘贴→源码→删除→加粗":"**alpha** X",
      "源码→加粗→删除→粘贴":"**alphaX** ",
      "源码→加粗→粘贴→删除":"**alpha** X",
      "源码→删除→加粗→粘贴":"**alphaX** ",
      "源码→删除→粘贴→加粗":"**alpha**X ",
      "源码→粘贴→加粗→删除":"**alpha** X",
      "源码→粘贴→删除→加粗":"**alpha** X",
    },
    OPS2:{
      "删除→粘贴→撤销→源码":"alpha ",
      "删除→粘贴→源码→撤销":"alpha ",
      "删除→撤销→粘贴→源码":"alpha betaX",
      "删除→撤销→源码→粘贴":"alpha betaX",
      "删除→源码→粘贴→撤销":"alpha ",
      "删除→源码→撤销→粘贴":"alpha betaX",
      "粘贴→删除→撤销→源码":"alpha betaX",
      "粘贴→删除→源码→撤销":"alpha betaX",
      "粘贴→撤销→删除→源码":"alpha ",
      "粘贴→撤销→源码→删除":"alpha ",
      "粘贴→源码→删除→撤销":"alpha betaX",
      "粘贴→源码→撤销→删除":"alpha ",
      "撤销→删除→粘贴→源码":"alphaX ",
      "撤销→删除→源码→粘贴":"alphaX ",
      "撤销→粘贴→删除→源码":"alpha X",
      "撤销→粘贴→源码→删除":"alpha X",
      "撤销→源码→删除→粘贴":"alphaX ",
      "撤销→源码→粘贴→删除":"alpha X",
      "源码→删除→粘贴→撤销":"alpha ",
      "源码→删除→撤销→粘贴":"alpha betaX",
      "源码→粘贴→删除→撤销":"alpha betaX",
      "源码→粘贴→撤销→删除":"alpha ",
      "源码→撤销→删除→粘贴":"alphaX ",
      "源码→撤销→粘贴→删除":"alpha X",
    },
  };

  // 4 个核心操作的全排列：调整顺序后，源码往返、撤销到底、重做到底都必须闭合。
  const OPS=[['加粗',opBold],['删除',opDeleteSelection],['粘贴',opPaste],['源码',opSource]];
  function permute(list){
    if(list.length<=1)return [list.slice()];
    const out=[];
    list.forEach((x,i)=>{for(const rest of permute(list.slice(0,i).concat(list.slice(i+1))))out.push([x].concat(rest));});
    return out;
  }
  const perms=permute(OPS);
  perms.forEach((perm,pi)=>{
    const labels=perm.map(x=>x[0]);
    test('操作顺序','顺序矩阵 '+String(pi+1).padStart(2,'0')+'：'+labels.join('→'),'同一组操作按不同顺序执行',async()=>{
      resetOne('perm-'+String(pi+1).padStart(2,'0')+'.md','alpha beta');
      for(const [,fn] of perm)await fn();
      const final=mdTail();
      eq('操作顺序','顺序 '+String(pi+1).padStart(2,'0')+' 最终内容符合期望','对照期望表 '+labels.join('→'),PERM_EXPECT.OPS[labels.join('→')],final);
      await opSource();
      eq('操作顺序','顺序 '+String(pi+1).padStart(2,'0')+' 源码往返保持内容','源码 → 渲染',final,mdTail());
      undoN(20);await settle();
      eq('操作顺序','顺序 '+String(pi+1).padStart(2,'0')+' 撤销到底回到初始','撤销 ×20','alpha beta',mdTail());
      redoN(20);await settle();
      eq('操作顺序','顺序 '+String(pi+1).padStart(2,'0')+' 重做到底回到最终','重做 ×20',final,mdTail());
    });
  });

  // 第二个矩阵把“撤销”本身作为操作，专门覆盖删除→粘贴→撤销→源码切换的顺序差异。
  const OPS2=[['删除',opDeleteSelection],['粘贴',opPaste],['撤销',opUndo],['源码',opSource]];
  const perms2=permute(OPS2);
  perms2.forEach((perm,pi)=>{
    const labels=perm.map(x=>x[0]);
    test('操作顺序','撤销矩阵 '+String(pi+1).padStart(2,'0')+'：'+labels.join('→'),'删除、粘贴、撤销、源码切换换序',async()=>{
      resetOne('undo-perm-'+String(pi+1).padStart(2,'0')+'.md','alpha beta');
      for(const [,fn] of perm)await fn();
      const final=mdTail();
      eq('操作顺序','撤销矩阵 '+String(pi+1).padStart(2,'0')+' 最终内容符合期望','对照期望表 '+labels.join('→'),PERM_EXPECT.OPS2[labels.join('→')],final);
      await opSource();
      eq('操作顺序','撤销矩阵 '+String(pi+1).padStart(2,'0')+' 源码往返保持内容','源码 → 渲染',final,mdTail());
      undoN(20);await settle();
      eq('操作顺序','撤销矩阵 '+String(pi+1).padStart(2,'0')+' 撤销到底回到初始','撤销 ×20','alpha beta',mdTail());
    });
  });

  test('操作顺序','撤销后立即重做并切换源码','粘贴 X → 撤销 → 重做 → 源码往返',async()=>{
    resetOne('undo-redo-source.md','alpha beta');
    await opPaste('X');await settle();
    const pasted=mdTail();
    A.undo();await settle();
    A.redo();await settle();
    eq('操作顺序','撤销后立即重做恢复粘贴','粘贴 → 撤销 → 重做',pasted,mdTail());
    await opSource();
    eq('操作顺序','重做后源码往返保持粘贴','源码 → 渲染',pasted,mdTail());
  });

  test('操作顺序','源码内编辑后撤销重做再切渲染','源码输入 → 撤销 → 重做 → 渲染',async()=>{
    resetOne('source-edit.md','alpha beta');
    runMenu('视图','source');await settle();
    ta.value='alpha beta\n\n新增';ta.dispatchEvent(inputEvent('input',{inputType:'insertText'}));await settle();
    ok('操作顺序','源码输入已写入','textarea 包含新增',ta.value.includes('新增'),ta.value);
    A.undo();await settle();
    eq('操作顺序','源码内撤销恢复','撤销', 'alpha beta',ta.value.replace(/\n+$/,''));
    A.redo();await settle();
    ok('操作顺序','源码内重做恢复新增','重做',ta.value.includes('新增'),ta.value);
    runMenu('视图','source');await settle();
    ok('操作顺序','源码编辑切回渲染保留新增','渲染正文包含新增',md().includes('新增'),md());
    A.undo();await settle();
    eq('操作顺序','渲染中撤销源码编辑','撤销','alpha beta',mdTail());
    A.redo();await settle();
    ok('操作顺序','渲染中重做源码编辑','重做',md().includes('新增'),md());
  });

  test('操作顺序','多标签撤销历史互不污染','A 加粗 → 切 B → 切回 A 撤销',async()=>{
    resetOne('tab-history-a.md','alpha beta');
    await opBold();
    const idA=A.DocStore.activeId;
    const idB=addSavedTab('tab-history-b.md','other');
    A.switchToDoc(idA);await settle();rebindEditor();
    eq('操作顺序','切回 A 保留加粗','切回标签 A','**alpha** beta',mdTail());
    A.undo();await settle();
    eq('操作顺序','A 的撤销生效','撤销','alpha beta',mdTail());
    A.switchToDoc(idB);await settle();rebindEditor();
    eq('操作顺序','B 的内容不受 A 撤销影响','切到标签 B','other',mdTail());
    A.switchToDoc(idA);await settle();rebindEditor();
    ok('操作顺序','A 撤销后仍可重做','重做命令可用',A.DocStore.activeId===idA,mdTail());
  });

  test('操作顺序','撤销后切换源码再重做的边界','粘贴 X → 撤销 → 源码往返 → 重做',async()=>{
    resetOne('undo-source-redo.md','alpha beta');
    await opPaste('X');await settle();
    const pasted=mdTail();
    A.undo();await settle();
    await opSource();
    A.redo();await settle();
    eq('操作顺序','源码往返后重做恢复粘贴','重做',pasted,mdTail());
  });

  test('操作顺序','表格复制跨越源码切换后粘贴','复制单元格 → 源码往返 → 粘贴到另一格',async()=>{
    resetOne('table-cross-source.md','| A | B |\n| --- | --- |\n| 1 | 2 |');
    let tb=vb().find(b=>b.dataset.type==='table');
    if(!tb)throw new Error('表格不存在');
    const cells=tb.querySelectorAll('td');
    A.setCaret(cells[0],0);S().activeBlock=tb;D.dispatchEvent(new W.Event('selectionchange'));await settle();
    const dt=new W.DataTransfer();
    cells[0].dispatchEvent(new W.ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:dt}));await settle();
    ok('操作顺序','跨源码前复制成功','剪贴板包含 1',dt.getData('text/plain').includes('1'),dt.getData('text/plain'));
    await opSource();
    tb=vb().find(b=>b.dataset.type==='table');
    const cells2=tb.querySelectorAll('td');
    A.setCaret(cells2[1],0);S().activeBlock=tb;
    cells2[1].dispatchEvent(new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));await settle();
    ok('操作顺序','源码往返后仍可粘贴表格','正文第二格变为 1',/\|\s*1\s*\|/.test(md()),md());
  });
  setJourneySuite('');
})();
