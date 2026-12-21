/* Auto-split from tests/mode-edit-matrix.test.html — suite: 05-drafts-save-history */
(function(){
  setModeMatrixSuite('05-drafts-save-history');

  // 24. 用户刁钻角度：草稿/自动保存/退出
  msg('草稿生命周期','自动保存草稿 → 刷新恢复','内容/文件名/路径/主题/缩放/dirty',async()=>{
    A.State.settings.markdown.autoDraft=true;
    W.localStorage.removeItem('me-draft');
    load('draft alpha');A.State.filename='草稿.md';A.State.currentPath='docs/草稿.md';A.State.theme='night';A.State.zoom=1.25;
    W.ME.saveDraft();await sleep(700);
    const raw=JSON.parse(W.localStorage.getItem('me-draft')||'null');
    eq('草稿生命周期','me-draft 写入正文','JSON.md','draft alpha',raw&&String(raw.md).replace(/\n+$/,''));
    eq('草稿生命周期','me-draft 写入文件名','JSON.filename','草稿.md',raw&&raw.filename);
    eq('草稿生命周期','me-draft 写入路径','JSON.currentPath','docs/草稿.md',raw&&raw.currentPath);
    await reloadApp();
    eq('草稿生命周期','刷新后恢复正文','加载后的正文','draft alpha',mdTail());
    eq('草稿生命周期','刷新后恢复文件名','加载后的文件名','草稿.md',S().filename);
    eq('草稿生命周期','刷新后恢复路径','加载后的路径','docs/草稿.md',S().currentPath);
    eq('草稿生命周期','刷新后恢复主题','加载后的主题','night',S().theme);
    eq('草稿生命周期','刷新后恢复缩放','加载后的缩放','1.25',String(S().zoom));
    ok('草稿生命周期','恢复草稿标记 dirty','不冒充已保存',S().dirty===true&&S().lastSavedMd===null);
    W.localStorage.removeItem('me-draft');
  });

  msg('草稿生命周期','损坏的 me-draft 不阻塞启动','坏 JSON 回退欢迎文档',async()=>{
    try{await W.ME.idbDraftClear?.();}catch(e){}
    W.localStorage.setItem('me-draft','{"md":');
    await reloadApp({confirmDraft:false});
    ok('草稿生命周期','损坏草稿不崩溃','editor 仍存在',!!D.getElementById('editor'));
    // 损坏的 localStorage 草稿必须被忽略；IndexedDB 兜底草稿（如果存在）可以正常恢复。
    const recovered=!mdTail().includes('欢迎使用 MarkEditor');
    ok('草稿生命周期','损坏草稿回退欢迎文档或IDB恢复','有可读内容',mdTail().trim().length>0);
    eq('草稿生命周期','损坏草稿 dirty 状态与恢复一致','dirty',recovered?'true':'false',String(S().dirty));
    W.localStorage.removeItem('me-draft');
  });

  msg('草稿生命周期','localStorage 配额溢出降级','不丢失/不崩溃',async()=>{
    A.State.settings.markdown.autoDraft=true;
    const proto=W.Storage&&W.Storage.prototype,origSet=proto&&proto.setItem;
    const ls=W.localStorage,origOwn=Object.getOwnPropertyDescriptor(ls,'setItem');
    try{
      const thrower=function(){throw new W.DOMException('quota','QuotaExceededError');};
      if(proto)proto.setItem=thrower;
      try{Object.defineProperty(ls,'setItem',{value:thrower,configurable:true});}catch(e){}
      W.localStorage.removeItem('me-draft');load('quota alpha');W.ME.saveDraft();await sleep(1000);
      for(let i=0;i<30&&!A.State.draftErrorShown;i++)await sleep(250);
      ok('草稿生命周期','配额溢出不崩溃','editor 仍存在',!!D.getElementById('editor'));
      ok('草稿生命周期','配额溢出进入降级标记','draftErrorShown=true',A.State.draftErrorShown===true);
    }finally{
      if(proto)proto.setItem=origSet;
      try{if(origOwn)Object.defineProperty(ls,'setItem',origOwn);else delete ls.setItem;}catch(e){}
      W.ME.idbDraftClear&&W.ME.idbDraftClear();W.localStorage.removeItem('me-draft');
    }
  });

  msg('草稿生命周期','dirty / beforeunload / confirmDiscard','保存标记与离开提示',async()=>{
    A.State.dirty=true;A.State.lastSavedMd='x';
    const e1=new W.Event('beforeunload',{cancelable:true});W.dispatchEvent(e1);
    ok('草稿生命周期','未保存 beforeunload 阻止','defaultPrevented',e1.defaultPrevented);
    ok('草稿生命周期','未保存 beforeunload 返回提示','returnValue 非正常值',e1.returnValue===false||typeof e1.returnValue==='string');
    W.ME.markSaved(W.ME.currentMd());
    eq('草稿生命周期','markSaved 清除 dirty','调用 markSaved 后','false',A.State.dirty);
    const e2=new W.Event('beforeunload',{cancelable:true});W.dispatchEvent(e2);
    ok('草稿生命周期','已保存 beforeunload 不阻止','defaultPrevented=false',!e2.defaultPrevented);
    A.State.dirty=true;W.confirm=()=>false;
    eq('草稿生命周期','confirmDiscard 用户取消','confirm 返回 false','false',W.ME.confirmDiscard());
    W.confirm=()=>true;
    eq('草稿生命周期','confirmDiscard 用户确认','confirm 返回 true','true',W.ME.confirmDiscard());
    W.confirm=()=>true;
  });

  // 25. 自动保存到磁盘的状态机（假文件句柄）
  msg('自动保存','外部修改暂停/正常写入/权限拒绝','autoSaveToDisk 状态',async()=>{
    const makeHandle=(mtime,permission='granted')=>({
      lastModified:mtime,
      queryPermission:async()=>permission,
      getFile:async()=>({lastModified:mtime,size:10}),
      createWritable:async()=>({write:async()=>{W.__writes=(W.__writes||0)+1;},close:async()=>{}})
    });
    A.State.settings.markdown.autoSave=true;A.State.settings.markdown.autoDraft=true;
    W.__writes=0;A.State.fileHandle=makeHandle(2000);A.State.lastSavedMtime=1000;A.State.autosavePaused=false;A.State.dirty=true;A.State.lastSavedMd='old';
    const paused=await W.ME.autoSaveToDisk();
    eq('自动保存','外部修改检测','调用 autoSaveToDisk','false',paused);
    eq('自动保存','外部修改暂停标记','检查 State.autosavePaused','true',A.State.autosavePaused);
    eq('自动保存','外部修改不写盘','统计 createWritable.write','0',W.__writes);
    W.__writes=0;A.State.fileHandle=makeHandle(1000);A.State.lastSavedMtime=1000;A.State.autosavePaused=false;A.State.dirty=true;A.State.lastSavedMd='old';
    const okWrite=await W.ME.autoSaveToDisk();
    eq('自动保存','mtime 一致正常写入','调用 autoSaveToDisk','true',okWrite);
    eq('自动保存','正常写入一次','统计 write','1',W.__writes);
    eq('自动保存','写入后 dirty 清除','检查 State.dirty','false',A.State.dirty);
    A.State.dirty=true;A.State.fileHandle=makeHandle(1000,'denied');A.State.autosavePaused=false;
    const denied=await W.ME.autoSaveToDisk();
    eq('自动保存','只读/权限拒绝不写','调用 autoSaveToDisk','false',denied);
    A.State.fileHandle=null;A.State.dirty=false;A.State.autosavePaused=false;
  });

  // 25b. 保存竞态：写盘期间继续输入，不得把新修改误标为已保存
  msg('保存竞态','自动保存写盘期间输入','dirty 保持',async()=>{
    let release;const gate=new Promise(r=>{release=r;});
    const handle={
      lastModified:2000,
      queryPermission:async()=>'granted',
      getFile:async()=>({lastModified:2000,size:10}),
      createWritable:async()=>({write:async()=>{await gate;},close:async()=>{}})
    };
    A.State.settings.markdown.autoSave=true;
    A.State.fileHandle=handle;A.State.lastSavedMtime=2000;A.State.autosavePaused=false;
    A.State.dirty=true;A.State.lastSavedMd='other';
    const p=W.ME.autoSaveToDisk();
    await sleep(20);
    A.focusBlock(A.topBlocks()[0],0);A.insertTextAtCaret('新输入');
    release();
    await p;
    ok('保存竞态','自动保存期间输入保持 dirty','写盘结束后 State.dirty',A.State.dirty===true);
    A.State.fileHandle=null;A.State.dirty=false;A.State.autosavePaused=false;
  });

  msg('保存竞态','手动保存写盘期间输入','dirty 保持',async()=>{
    let release;const gate=new Promise(r=>{release=r;});
    const handle={
      name:'race.md',lastModified:2000,
      getFile:async()=>({lastModified:2000,size:10}),
      createWritable:async()=>({write:async()=>{await gate;},close:async()=>{}})
    };
    const oldPicker=W.showSaveFilePicker;
    W.showSaveFilePicker=async()=>handle;
    A.State.fileHandle=null;A.State.filename='race.md';A.State.dirty=true;A.State.lastSavedMd='other';
    const p=W.ME.fileSave(false);
    await sleep(20);
    A.focusBlock(A.topBlocks()[0],0);A.insertTextAtCaret('新输入');
    release();
    await p;
    ok('保存竞态','手动保存期间输入保持 dirty','写盘结束后 State.dirty',A.State.dirty===true);
    if(oldPicker===undefined)delete W.showSaveFilePicker;else W.showSaveFilePicker=oldPicker;
    A.State.fileHandle=null;A.State.dirty=false;
  });

  // 26. 浏览器原生编辑事件（替换/全选删除/按词删除）
  msg('浏览器输入','拼写替换 / 全选删除 / deleteWordBackward','beforeinput 非 insertText 分支',async()=>{
    if(S().sourceMode){A.toggleSource();await settle();}
    function browserReplace(text,inputType){
      const sel=W.getSelection();if(!sel.rangeCount)throw new Error('没有选区');
      const r=sel.getRangeAt(0);r.deleteContents();const tn=D.createTextNode(text);r.insertNode(tn);
      const nr=D.createRange();nr.setStartAfter(tn);nr.collapse(true);sel.removeAllRanges();sel.addRange(nr);
      editor.dispatchEvent(inputEvent('input',{inputType:inputType||'insertReplacementText',data:text}));
    }
    load('alpha beta');const b=selectVisible(0,'alpha');const ev=inputEvent('beforeinput',{inputType:'insertReplacementText',data:'beta'});b.dispatchEvent(ev);
    ok('浏览器输入','拼写替换 beforeinput 不被接管','不 preventDefault',!ev.defaultPrevented);
    browserReplace('beta','insertReplacementText');await settle();
    eq('浏览器输入','拼写替换结果','替换 alpha 为 beta','beta beta',mdTail());
    load('alpha');const b2=selectVisible(0,'alpha');const ev2=inputEvent('beforeinput',{inputType:'deleteContentBackward'});b2.dispatchEvent(ev2);
    browserReplace('','deleteContentBackward');await settle();
    eq('浏览器输入','全选删除结果','删除整段','',mdTail());
    pressHotId('undo');await settle();eq('浏览器输入','全选删除后撤销','撤销一次','alpha',mdTail());
    load('alpha beta');const b3=selectVisible(0,'beta');const ev3=inputEvent('beforeinput',{inputType:'deleteWordBackward'});b3.dispatchEvent(ev3);
    browserReplace('','deleteWordBackward');await settle();
    eq('浏览器输入','deleteWordBackward 结果','删除 beta','alpha ',mdTail());
  });

  // 27. 结构编辑
  msg('结构编辑','任务勾选/表格末格 Tab/删行撤销','用户点击与键盘结构操作',async()=>{
    load('- [ ] alpha');const box=q('#editor .task-box');box.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true}));await settle();
    eq('结构编辑','点击任务框','mousedown .task-box','- [x] alpha',mdTail());
    pressHotId('undo');await settle();eq('结构编辑','任务勾选撤销','按 Ctrl+Z','- [ ] alpha',mdTail());
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');const cells=qa('#editor td, #editor th');const last=cells[cells.length-1];A.setCaret(last,0);S().activeBlock=vb()[0];const rows0=qa('#editor tr').length;
    keydown(last,'Tab');await settle();eq('结构编辑','表格末格 Tab 自动加行','末格按 Tab',''+ (rows0+1),qa('#editor tr').length);
    load('| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');const cell2=qa('#editor td')[0];A.setCaret(cell2,0);S().activeBlock=vb()[0];const rows1=qa('#editor tr').length;
    A.tableOp('row-del');await settle();eq('结构编辑','表格删行','tableOp(row-del)',''+ (rows1-1),qa('#editor tr').length);
    pressHotId('undo');await settle();eq('结构编辑','表格删行撤销','按 Ctrl+Z',''+rows1,qa('#editor tr').length);
    load('| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');
    const grid=qa('#editor td, #editor th');const cellA=grid[0],cellD=grid[3];
    const ra=cellA.getBoundingClientRect(),rb=cellD.getBoundingClientRect();
    cellA.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:ra.left+ra.width/2,clientY:ra.top+ra.height/2}));
    D.dispatchEvent(new W.MouseEvent('mousemove',{bubbles:true,clientX:rb.left+rb.width/2,clientY:rb.top+rb.height/2}));
    D.dispatchEvent(new W.MouseEvent('mouseup',{bubbles:true,clientX:rb.left+rb.width/2,clientY:rb.top+rb.height/2}));
    eq('结构编辑','单元格内部拖动多选','拖动 2×2 范围','4',A.getSelectedCells().length);
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');
    const clickCell=qa('#editor td, #editor th')[0];const rc=clickCell.getBoundingClientRect();
    clickCell.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:rc.left+rc.width/2,clientY:rc.top+rc.height/2}));
    D.dispatchEvent(new W.MouseEvent('mouseup',{bubbles:true,clientX:rc.left+rc.width/2,clientY:rc.top+rc.height/2}));
    eq('结构编辑','单击单元格不误选','单击后无范围高亮','0',A.getSelectedCells().length);
    load('| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');
    const quick=qa('#editor td, #editor th');const qa0=quick[0],qb0=quick[3];
    const rqa=qa0.getBoundingClientRect(),rqb=qb0.getBoundingClientRect();
    qa0.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:rqa.left+rqa.width/2,clientY:rqa.top+rqa.height/2,detail:1}));
    D.dispatchEvent(new W.MouseEvent('mouseup',{bubbles:true,clientX:rqa.left+rqa.width/2,clientY:rqa.top+rqa.height/2}));
    qb0.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:rqb.left+rqb.width/2,clientY:rqb.top+rqb.height/2,detail:1}));
    D.dispatchEvent(new W.MouseEvent('mouseup',{bubbles:true,clientX:rqb.left+rqb.width/2,clientY:rqb.top+rqb.height/2}));
    eq('结构编辑','快速连点两格不残留范围','连续单击后无高亮','0',A.getSelectedCells().length);
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');
    const dbl=qa('#editor td, #editor th')[0];const rdb=dbl.getBoundingClientRect();
    dbl.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:rdb.left+rdb.width/2,clientY:rdb.top+rdb.height/2,detail:2}));
    D.dispatchEvent(new W.MouseEvent('mouseup',{bubbles:true,clientX:rdb.left+rdb.width/2,clientY:rdb.top+rdb.height/2}));
    eq('结构编辑','双击单元格不触发范围选择','双击后无范围高亮','0',A.getSelectedCells().length);
  });

  // 28. 查找替换边界
  msg('查找替换','正则/代码块/表格/全替换撤销','runFind 与 replaceAll',async()=>{
    load('alpha beta alpha');W.ME.openFind(false);await sleep(30);q('#find-q').value='alpha';q('#find-case').classList.remove('on');q('#find-regex').classList.remove('on');W.ME.runFind(true);
    ok('查找替换','基础匹配数','查找 alpha','2 个',(q('#find-count').textContent||'').includes('/ 2'));
    ok('查找替换','全部命中高亮','me-find 范围数','2',!!(W.CSS&&W.CSS.highlights&&W.CSS.highlights.get('me-find')&&W.CSS.highlights.get('me-find').size===2));
    ok('查找替换','当前命中单独高亮','me-find-current 范围数','1',!!(W.CSS&&W.CSS.highlights&&W.CSS.highlights.get('me-find-current')&&W.CSS.highlights.get('me-find-current').size===1));
    q('#find-rep').value='X';W.ME.replaceAll();await settle();eq('查找替换','全部替换结果','replaceAll','X beta X',mdTail());
    pressHotId('undo');await settle();eq('查找替换','全部替换撤销','按 Ctrl+Z','alpha beta alpha',mdTail());
    load('```js\nalpha\n```\n\n| A | B |\n| --- | --- |\n| alpha | 2 |');W.ME.openFind(false);await sleep(30);q('#find-q').value='alpha';q('#find-case').classList.remove('on');q('#find-regex').classList.remove('on');W.ME.runFind(true);
    ok('查找替换','代码块+表格命中','查找 alpha','2 个',(q('#find-count').textContent||'').includes('/ 2'));
    load('alpha\n\nbeta');W.ME.openFind(false);await sleep(30);q('#find-q').value='^';q('#find-regex').classList.add('on');q('#find-case').classList.remove('on');const t0=performance.now();W.ME.runFind(true);const ms=performance.now()-t0;
    ok('查找替换','零长度正则不死循环','正则 ^','< 1000ms',ms<1000,ms.toFixed(0)+'ms');
    load('Alpha alpha');W.ME.openFind(false);await sleep(30);q('#find-q').value='alpha';q('#find-case').classList.remove('on');q('#find-regex').classList.remove('on');W.ME.runFind(true);
    q('#find-case').classList.add('on');W.ME.runFind(true);
    ok('查找替换','区分大小写命中减少','打开 Aa','1 个',(q('#find-count').textContent||'').includes('/ 1'));
    // 正则替换：分组、转义、普通模式字面量
    load('abc-123');W.ME.openFind(false);await sleep(30);
    q('#find-q').value='(\\w+)-(\\d+)';q('#find-regex').classList.add('on');q('#find-case').classList.remove('on');W.ME.runFind(true);
    q('#find-rep').value='$2/$1';W.ME.replaceAll();await settle();
    eq('查找替换','正则分组替换','$2/$1','123/abc',mdTail());
    load('a b');W.ME.openFind(false);await sleep(30);
    q('#find-q').value=' ';q('#find-regex').classList.add('on');W.ME.runFind(true);
    q('#find-rep').value='\\n';W.ME.replaceAll();await settle();
    eq('查找替换','替换串换行转义','\\n','a\nb',mdTail());
    load('alpha');W.ME.openFind(false);await sleep(30);
    q('#find-q').value='alpha';q('#find-regex').classList.remove('on');W.ME.runFind(true);
    q('#find-rep').value='$1';W.ME.replaceAll();await settle();
    eq('查找替换','普通模式 $1 按字面量','$1','$1',mdTail());
    q('#find-close').click();
    ok('查找替换','关闭查找清除高亮','me-find 已删除',!(W.CSS&&W.CSS.highlights&&W.CSS.highlights.has('me-find')),'me-find='+!!(W.CSS&&W.CSS.highlights&&W.CSS.highlights.has('me-find')));
  });

  // 28b. 图片导出：blob JPEG 不应被 canvas 统一转成 PNG
  msg('图片导出','blob JPEG 保留原格式','embedImagesBase64',async()=>{
    const b64='/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
    const bin=W.atob(b64);const u=new W.Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    const url=W.URL.createObjectURL(new W.Blob([u],{type:'image/jpeg'}));
    A.loadMarkdown('![j]('+url+')');await settle();
    const failed=await A.embedImagesBase64();
    const wrap=q('#editor .md-img');
    const out=(wrap&&wrap.dataset.md)||'';
    ok('图片导出','JPEG 未被转为 PNG','data:image/jpeg 前缀',/data:image\/jpeg/.test(out),out.slice(0,30));
    eq('图片导出','无嵌入失败','failed','0',failed);
    W.URL.revokeObjectURL(url);
  });

  // 28c. 打印：不再声明浏览器不支持的 @page 页码
  msg('打印','页面设置不承诺无效页码','configuredPrint',async()=>{
    const c=A.State.settings.export;
    let seen=false;const old=W.print;
    W.print=()=>{
      const st=D.getElementById('temp-print-settings');
      ok('打印','打印样式已注入','#temp-print-settings 存在',!!st);
      ok('打印','不含 counter(page)',"浏览器不支持 @page 边距框",!st||!st.textContent.includes('counter(page)'),st?st.textContent.slice(0,90):'');
      ok('打印','纸张/方向保留','@page size',!st||st.textContent.includes('size:'+c.paper+' '+c.orientation));
      seen=true;
    };
    A.configuredPrint();
    await sleep(20);
    ok('打印','window.print 被调用','print 调用次数','1',seen);
    const printSelectors=(()=>{const out=[];for(const sheet of Array.from(D.styleSheets)){let rules;try{rules=Array.from(sheet.cssRules||[])}catch(e){continue}for(const r of rules){if(r.media&&/print/i.test(r.media.mediaText)){for(const rr of Array.from(r.cssRules||[]))out.push(rr.selectorText||'');}}}return out.join(',');})();
    ok('打印','标签栏不打印','#tabbar hidden',printSelectors.includes('#tabbar'));
    ok('打印','移动快捷栏不打印','#mobile-bar hidden',printSelectors.includes('#mobile-bar'));
    ok('打印','快捷动作按钮不打印','.p0-actions hidden',printSelectors.includes('.p0-actions'));
    ok('打印','侧栏遮罩不打印','#sb-backdrop hidden',printSelectors.includes('#sb-backdrop'));
    const st=D.getElementById('temp-print-settings');if(st)st.remove();
    W.print=old;
  });

  // 28d. CSV 导入：引号、字段内换行、中文、列数补齐
  msg('CSV导入','引号/换行/中文/列数补齐','importCsvText',async()=>{
    load('');await settle();
    const csv='姓名,备注,数量\r\n张三,"含,逗号",1\r\n李四,"第一行\n第二行",2\r\n王五,"引号""测试"';
    const done=A.importCsvText(csv,'t.csv');
    await settle();
    ok('CSV导入','返回成功','importCsvText','true',done===true);
    const tb=q('#editor .table-block');
    ok('CSV导入','生成表格','.table-block 存在',!!tb);
    eq('CSV导入','表头列数','th 数量','3',tb?tb.querySelectorAll('th').length:0);
    eq('CSV导入','数据行数','tbody tr 数量','3',tb?tb.querySelectorAll('tbody tr').length:0);
    ok('CSV导入','引号内逗号保留','含,逗号',!!tb&&tb.textContent.includes('含,逗号'));
    const cells=tb?Array.from(tb.querySelectorAll('tbody tr:first-child td')).map(c=>c.textContent):[];
    ok('CSV导入','列数不一致补齐','第 3 行补空列',!!tb&&tb.querySelectorAll('tbody tr')[2].querySelectorAll('td').length===3);
    ok('CSV导入','字段内换行未丢失','两行文本',!!tb&&tb.textContent.includes('第一行')&&tb.textContent.includes('第二行'));
  });

  // 28e. 任务进度：200ms 防抖、勾选联动、文档统计 tooltip
  msg('任务进度','统计/勾选/tooltip','#st-tasks',async()=>{
    load('- [ ] a\n- [x] b\n- [ ] c');await settle();
    await new Promise(r=>setTimeout(r,350));
    const el=q('#st-tasks');
    eq('任务进度','初始进度','#st-tasks','✓ 1/3',el?el.textContent.trim():'');
    const box=q('#editor .md-block.task .task-box');
    box.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,300));
    eq('任务进度','勾选后 200ms 更新','#st-tasks','✓ 2/3',el?el.textContent.trim():'');
    const title=q('#st-count').title;
    ok('任务进度','文档统计 tooltip','含段落/阅读时长',/段落 \d+/.test(title)&&title.includes('预计阅读'));
    load('普通段落');await settle();
    await new Promise(r=>setTimeout(r,350));
    ok('任务进度','无任务时隐藏','display:none',!!el&&el.style.display==='none');
  });

  // 28f. 版本历史：去重、预览、恢复前备份、删除与清空
  msg('版本历史','快照/去重/恢复/删除','IndexedDB',async()=>{
    ok('版本历史','命令已注册','CmdMap.versionHistory',!!A.CmdMap.versionHistory);
    A.State.filename='version-history-test.md';A.State.currentPath='version-history-test.md';
    await A.clearVersionHistory();
    load('alpha');await settle();
    const first=await A.createSnapshotNow();
    ok('版本历史','首次创建快照','createSnapshotNow','true',first===true);
    let items=await A.refreshVersionList();
    eq('版本历史','创建后列表数量','1',1,items.length);
    await A.openVersionHistory();
    ok('版本历史','菜单面板可打开','#version-modal.show',q('#version-modal').classList.contains('show'));
    eq('版本历史','列表面板渲染版本','.version-item 数量',1,q('#version-list').querySelectorAll('.version-item').length);
    A.closeVersionHistory();
    ok('版本历史','面板可关闭','移除 show',!q('#version-modal').classList.contains('show'));
    const second=await A.createSnapshotNow();
    ok('版本历史','相同内容不重复创建','第二次 createSnapshotNow','false',second===false);
    items=await A.refreshVersionList();
    eq('版本历史','去重后仍为 1','列表数量','1',items.length);

    load('beta');await settle();
    const rec=await A.previewVersion(items[0].id);
    eq('版本历史','预览快照内容','alpha','alpha',rec&&rec.md.trim());
    const restored=await A.restoreVersion(items[0].id);
    ok('版本历史','恢复成功','restoreVersion','true',restored===true);
    await settle();
    eq('版本历史','恢复后正文','alpha','alpha',mdTail().trim());
    items=await A.refreshVersionList();
    ok('版本历史','恢复前自动备份','版本数 ≥ 2',items.length>=2,'实际 '+items.length);
    const before=items.length;
    await A.deleteVersionById(items[0].id);
    const after=await A.refreshVersionList();
    ok('版本历史','删除后列表可读','Array.isArray',Array.isArray(after),Array.isArray(after)?('len '+after.length):('typeof '+typeof after));
    eq('版本历史','删除一条后数量','列表数量',String(before-1),after.length);
    await A.clearVersionHistory();
    items=await A.refreshVersionList();
    eq('版本历史','清空当前文档历史','0',0,items.length);
    A.State.filename='untitled.md';A.State.currentPath='';
  });
  setModeMatrixSuite('');
})();
