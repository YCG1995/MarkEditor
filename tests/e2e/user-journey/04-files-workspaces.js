/* Auto-split from tests/user-journey.test.html — suite: 04-files-workspaces */
(function(){
  setJourneySuite('04-files-workspaces');

  test('文件与保存','打开文件选择器加载 Markdown','文件 → 打开文件 → 选择文件',async()=>{
    resetOne('open-before.md','# 打开前');
    const made=makeFileHandle('opened.md','# 打开文件\n\n来自磁盘');
    W.showOpenFilePicker=async()=>[made.handle];
    try{
      await A.fileOpenFile();await sleep(800);await settle();
      eq('文件与保存','打开后文件名','opened.md','opened.md',S().filename);
      ok('文件与保存','打开后加载正文','正文包含“来自磁盘”',md().includes('来自磁盘'),md());
      ok('文件与保存','打开后绑定文件句柄','State.fileHandle 已设置',S().fileHandle===made.handle);
      ok('文件与保存','打开后不是脏状态','dirty=false',S().dirty===false,String(S().dirty));
    }finally{delete W.showOpenFilePicker;S().fileHandle=null;S().lastSavedMtime=0;}
  });

  test('文件与保存','另存为选择新句柄并写入','文件 → 另存为 → 选择新文件',async()=>{
    resetOne('save-as.md','# 另存为\n\n内容');
    const made=makeFileHandle('saved-target.md','');
    W.showSaveFilePicker=async()=>made.handle;
    try{
      await A.fileSave(true);await sleep(700);await settle();
      eq('文件与保存','另存为更新文件名','saved-target.md','saved-target.md',S().filename);
      ok('文件与保存','另存为写入新句柄','写入内容包含标题',made.state.text.includes('# 另存为'),made.state.text);
      ok('文件与保存','另存为后绑定新句柄','State.fileHandle 指向新句柄',S().fileHandle===made.handle);
      ok('文件与保存','另存为后清除脏状态','dirty=false',S().dirty===false,String(S().dirty));
    }finally{delete W.showSaveFilePicker;S().fileHandle=null;S().lastSavedMtime=0;}
  });

  test('文件与保存','自动保存到原文件','已有句柄 + 修改 → autoSaveToDisk',async()=>{
    resetOne('auto.md','# 自动保存\n\n旧内容');
    const made=makeFileHandle('auto-target.md','# 自动保存\n\n旧内容');
    S().fileHandle=made.handle;S().filename='auto-target.md';
    A.loadMarkdown('# 自动保存\n\n新内容');A.markDirty();
    const saved=await A.autoSaveToDisk();await sleep(200);
    ok('文件与保存','自动保存返回成功','autoSaveToDisk=true',saved===true,String(saved));
    ok('文件与保存','自动保存写入原句柄','目标文本包含新内容',made.state.text.includes('新内容'),made.state.text);
    ok('文件与保存','自动保存清除脏状态','dirty=false',S().dirty===false,String(S().dirty));
    S().fileHandle=null;S().lastSavedMtime=0;
  });

  test('工作区','打开工作区并点击文件树打开文档','文件 → 打开工作区 → 点击 a.md',async()=>{
    resetOne('workspace-before.md','# 工作区前');
    const root=makeDir('flow-workspace');
    root.addFile('a.md','# A\n\n来自工作区');
    root.addFile('b.md','# B');
    const docs=root.addDir('docs');docs.addFile('c.md','# C');
    W.showDirectoryPicker=async()=>root;
    try{
      await A.fileOpen();await sleep(1000);await settle();
      ok('工作区','工作区根目录已绑定','State.workspaceRoot',S().workspaceRoot===root);
      eq('工作区','工作区名称显示','#workspace-name','flow-workspace',q('#workspace-name').textContent.trim());
      const names=qa('#file-tree .tree-row.file').map(x=>x.dataset.path);
      ok('工作区','文件树列出根目录 Markdown','包含 a.md 与 b.md',names.includes('a.md')&&names.includes('b.md'),names.join('|'));
      qa('#file-tree .tree-row.file').find(x=>x.dataset.path==='a.md').dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));
      await sleep(800);await settle();
      eq('工作区','点击文件树更新文件名','a.md','a.md',S().filename);
      ok('工作区','点击文件树加载正文','正文包含“来自工作区”',md().includes('来自工作区'),md());
    }finally{
      delete W.showDirectoryPicker;
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;S().fileHandle=null;S().lastSavedMtime=0;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','刷新文件树同步外部新增与删除','工作区 ↻ 刷新文件树',async()=>{
    resetOne('refresh-before.md','# Before');
    const root=makeDir('refresh-ws');
    root.addFile('keep.md','# keep');
    await bindWorkspaceRoot(root);
    try{
      ok('文件工作区','刷新前文件树显示已有文件','keep.md',!!treeRow('keep.md'));
      root.addFile('external.md','# external');
      clickEl(q('#workspace-refresh'));await sleep(700);await settle();
      ok('文件工作区','刷新后显示外部新增文件','external.md',!!treeRow('external.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      root.children.delete('external.md');
      clickEl(q('#workspace-refresh'));await sleep(700);await settle();
      ok('文件工作区','再次刷新移除外部删除文件','external.md 不存在',!treeRow('external.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
    }finally{
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','右键删除文件/文件夹并从回收站恢复','文件树右键 → 删除 → 回收站 → 恢复',async()=>{
    resetOne('trash-before.md','# Before');
    await A.clearTrashRecords();
    const root=makeDir('trash-ws');
    root.addFile('trashme.md','# 回收正文');
    root.addDir('folder').addFile('inner.md','# 内部文件');
    await bindWorkspaceRoot(root);
    try{
      await deleteViaFileContext('trashme.md');
      await waitFor(()=>!treeRow('trashme.md'),6000);await settle();
      ok('文件工作区','文件右键删除后移出文件树','trashme.md 不在树中',!treeRow('trashme.md'));
      ok('文件工作区','删除文件提示进入回收站','toast 含已移入回收站',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已移入回收站：trashme.md')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      clickEl(q('#trash-open'));await waitFor(()=>q('#trash-modal').classList.contains('show'),4000);await settle();
      const row=qa('#trash-list .trash-item').find(x=>x.textContent.includes('trashme.md'));
      ok('文件工作区','回收站列出被删文件','trashme.md',!!row,q('#trash-list').textContent.slice(0,120));
      clickEl(row&&row.querySelector('[data-trash-act="restore"]'));await sleep(800);await settle();
      ok('文件工作区','从回收站恢复文件','文件树重新出现',!!treeRow('trashme.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      const restored=root.children.get('trashme.md')&&await root.children.get('trashme.md').getFile().then(f=>f.text());
      eq('文件工作区','恢复后文件正文一致','# 回收正文','# 回收正文',restored);
      clickEl(q('#trash-close'));

      await deleteViaFileContext('folder');
      await waitFor(()=>!treeRow('folder'),6000);await settle();
      ok('文件工作区','文件夹右键删除后移出文件树','folder 不在树中',!treeRow('folder'));
      clickEl(q('#trash-open'));await waitFor(()=>q('#trash-modal').classList.contains('show'),4000);await settle();
      const frow=qa('#trash-list .trash-item').find(x=>x.textContent.includes('folder'));
      ok('文件工作区','回收站列出被删文件夹','folder',!!frow,q('#trash-list').textContent.slice(0,120));
      clickEl(frow&&frow.querySelector('[data-trash-act="restore"]'));await sleep(800);await settle();
      ok('文件工作区','从回收站恢复文件夹','folder 重新出现',!!treeRow('folder'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      ok('文件工作区','恢复文件夹包含子文件','folder/inner.md',!!root.children.get('folder')&&!!root.children.get('folder').children.get('inner.md'));
      clickEl(q('#trash-close'));
    }finally{
      await A.clearTrashRecords();
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','回收站彻底删除与清空','回收站 → 彻底删除 / 清空',async()=>{
    resetOne('trash-clear-before.md','# Before');
    await A.clearTrashRecords();
    const root=makeDir('trash-clear-ws');
    root.addFile('a.md','# A');root.addFile('b.md','# B');
    await bindWorkspaceRoot(root);
    try{
      await deleteViaFileContext('a.md');await waitFor(()=>!treeRow('a.md'),4000);
      await deleteViaFileContext('b.md');await waitFor(()=>!treeRow('b.md'),4000);
      clickEl(q('#trash-open'));await waitFor(()=>q('#trash-modal').classList.contains('show'),4000);await settle();
      eq('文件工作区','回收站累计两条记录','回收站记录数','2',String(qa('#trash-list .trash-item').length));
      const first=qa('#trash-list .trash-item')[0];
      clickEl(first&&first.querySelector('[data-trash-act="delete"]'));await sleep(600);await settle();
      eq('文件工作区','彻底删除单条记录','回收站记录数','1',String(qa('#trash-list .trash-item').length));
      ok('文件工作区','彻底删除提示','toast 含已彻底删除',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已彻底删除')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      clickEl(q('#trash-clear'));await sleep(600);await settle();
      eq('文件工作区','清空回收站记录数','回收站记录数','0',String(qa('#trash-list .trash-item').length));
      ok('文件工作区','清空后显示空状态','回收站是空的',q('#trash-list').textContent.includes('回收站是空的'),q('#trash-list').textContent.slice(0,80));
      clickEl(q('#trash-close'));
    }finally{
      await A.clearTrashRecords();
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','无工作区时拒绝恢复回收站记录','回收站 → 恢复（无工作区）',async()=>{
    resetOne('trash-guard-before.md','# Before');
    await A.clearTrashRecords();
    const root=makeDir('trash-guard-ws');root.addFile('guard.md','# Guard');
    await bindWorkspaceRoot(root);
    try{
      await deleteViaFileContext('guard.md');await waitFor(()=>!treeRow('guard.md'),6000);await settle();
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();clearToasts();
      clickEl(q('#trash-open'));await waitFor(()=>q('#trash-modal').classList.contains('show'),4000);await settle();
      const row=qa('#trash-list .trash-item').find(x=>x.textContent.includes('guard.md'));
      ok('文件工作区','无工作区仍可查看回收站记录','guard.md',!!row,q('#trash-list').textContent.slice(0,120));
      clickEl(row&&row.querySelector('[data-trash-act="restore"]'));await sleep(300);await settle();
      ok('文件工作区','无工作区恢复被拒绝并提示','toast 含请先打开工作区',qa('#toast-wrap .toast').some(x=>x.textContent.includes('请先打开工作区，再恢复文件')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      eq('文件工作区','无工作区恢复失败后记录保留','回收站记录数','1',String((await A.listTrashRecords()).length));
      ok('文件工作区','无工作区恢复不写回文件','guard.md 仍不在树中',!treeRow('guard.md'));
      clickEl(q('#trash-close'));
    }finally{
      await A.clearTrashRecords();
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','跨工作区回收站记录不可恢复','工作区A删除 → 工作区B → 恢复',async()=>{
    resetOne('trash-cross-before.md','# Before');
    await A.clearTrashRecords();
    const rootA=makeDir('trash-ws-a');rootA.addFile('cross.md','# A 的文件');
    await bindWorkspaceRoot(rootA);
    try{
      await deleteViaFileContext('cross.md');await waitFor(()=>!treeRow('cross.md'),6000);await settle();
      const rec=(await A.listTrashRecords()).find(x=>x.name==='cross.md');
      ok('文件工作区','回收站记录带原工作区标识','workspace=trash-ws-a',!!rec&&rec.workspace==='trash-ws-a',rec&&rec.workspace);
      const rootB=makeDir('trash-ws-b');
      await bindWorkspaceRoot(rootB);clearToasts();
      clickEl(q('#trash-open'));await waitFor(()=>q('#trash-modal').classList.contains('show'),4000);await settle();
      const row=qa('#trash-list .trash-item').find(x=>x.textContent.includes('cross.md'));
      clickEl(row&&row.querySelector('[data-trash-act="restore"]'));await sleep(400);await settle();
      ok('文件工作区','跨工作区恢复被拒绝','toast 含请打开原工作区',qa('#toast-wrap .toast').some(x=>x.textContent.includes('请打开原工作区')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      ok('文件工作区','跨工作区恢复不写入新工作区','rootB 无 cross.md',!rootB.children.has('cross.md'),Array.from(rootB.children.keys()).join('|'));
      eq('文件工作区','跨工作区恢复失败后记录保留','回收站记录数','1',String((await A.listTrashRecords()).length));
      clickEl(q('#trash-close'));
    }finally{
      await A.clearTrashRecords();
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','损坏回收站记录拒绝恢复并保留','回收站 → 恢复损坏记录',async()=>{
    resetOne('trash-broken-before.md','# Before');
    await A.clearTrashRecords();
    const root=makeDir('trash-broken-ws');
    await bindWorkspaceRoot(root);
    try{
      const rec=A.buildTrashRecord({name:'broken.md',path:'broken.md',kind:'file',files:[],bytes:0,workspace:root.name});
      await A.putTrashRecord(rec);clearToasts();
      clickEl(q('#trash-open'));await waitFor(()=>q('#trash-modal').classList.contains('show'),4000);await settle();
      const row=qa('#trash-list .trash-item').find(x=>x.textContent.includes('broken.md'));
      clickEl(row&&row.querySelector('[data-trash-act="restore"]'));await sleep(300);await settle();
      ok('文件工作区','损坏记录恢复提示失败原因','toast 含没有文件内容',qa('#toast-wrap .toast').some(x=>x.textContent.includes('没有文件内容')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      eq('文件工作区','损坏记录失败后仍保留','回收站记录数','1',String((await A.listTrashRecords()).length));
      ok('文件工作区','损坏记录不写入文件树','broken.md 不在树中',!treeRow('broken.md'));
      clickEl(q('#trash-close'));
    }finally{
      await A.clearTrashRecords();
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','导入本地备份恢复标签与工作区','文件 → 导入本地备份 → 选择 JSON',async()=>{
    resetOne('import-before.md','# Before');
    const root=makeDir('import-ws');root.addFile('existing.md','# Existing');
    await bindWorkspaceRoot(root);
    const beforeTabs=A.listTabs().length;
    const payload={
      schema:'markeditor-backup',schemaVersion:2,appVersion:'2.9.27',exportedAt:new Date().toISOString(),
      session:{version:2,activeId:'doc-import',tabs:[{id:'doc-import',filename:'导入.md',currentPath:'',draftKey:'me-draft:doc-import'}]},
      drafts:[{key:'me-draft:doc-import',record:{md:'# 导入的备份\n\n来自备份',filename:'导入.md',currentPath:'',dirty:false,ts:Date.now()}}],
      versions:[],
      workspace:{files:[{path:'backup-restored.md',kind:'text',size:20,mtime:0,text:'# 从备份恢复'}]}
    };
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      runMenu('文件','backupImport');await waitFor(()=>!!input,3000);
      ok('文件工作区','导入备份打开文件选择器','input type=file',!!input);
      const file=new W.File([JSON.stringify(payload)],'backup.json',{type:'application/json'});
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      input.dispatchEvent(new W.Event('change',{bubbles:true}));
      await waitFor(()=>q('#workspace-restore-modal').classList.contains('show'),8000);await settle();
      ok('文件工作区','备份含工作区时先显示恢复预览','#workspace-restore-modal',q('#workspace-restore-modal').classList.contains('show'));
      ok('文件工作区','恢复预览列出新增文件','backup-restored.md',q('#workspace-restore-list').textContent.includes('backup-restored.md'),q('#workspace-restore-list').textContent.slice(0,120));
      clickEl(q('#workspace-restore-modal [data-restore-mode="skip"]'));
      await sleep(900);await settle();
      ok('文件工作区','备份导入追加标签','列表含 导入.md',A.listTabs().some(t=>t.filename==='导入.md'),A.listTabs().map(t=>t.filename).join('|'));
      ok('文件工作区','备份导入恢复正文','正文含 来自备份',md().includes('来自备份'),md().slice(0,80));
      ok('文件工作区','备份导入恢复工作区文件','文件树含 backup-restored.md',!!treeRow('backup-restored.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      const restored=root.children.get('backup-restored.md')&&await root.children.get('backup-restored.md').getFile().then(f=>f.text());
      eq('文件工作区','备份工作区正文一致','# 从备份恢复','# 从备份恢复',restored);
      ok('文件工作区','备份导入完成提示','toast 含备份导入完成',qa('#toast-wrap .toast').some(x=>x.textContent.includes('备份导入完成')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      ok('文件工作区','导入后保留导入前标签','标签数增加',A.listTabs().length>beforeTabs,String(A.listTabs().length));
    }finally{
      proto.click=oldClick;
      const m=q('#workspace-restore-modal');if(m)m.classList.remove('show');
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','导入备份冲突预览与覆盖','工作区已有同名文件 → 导入 → 覆盖',async()=>{
    resetOne('import-conflict-before.md','# Before');
    const root=makeDir('import-conflict-ws');root.addFile('backup-restored.md','# 磁盘旧版');
    await bindWorkspaceRoot(root);
    const payload={
      schema:'markeditor-backup',schemaVersion:2,appVersion:'2.9.27',exportedAt:new Date().toISOString(),
      session:null,drafts:[],versions:[],
      workspace:{files:[{path:'backup-restored.md',kind:'text',size:16,mtime:0,text:'# 从备份恢复'}]}
    };
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      runMenu('文件','backupImport');await waitFor(()=>!!input,3000);
      const file=new W.File([JSON.stringify(payload)],'conflict.json',{type:'application/json'});
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      input.dispatchEvent(new W.Event('change',{bubbles:true}));
      await waitFor(()=>q('#workspace-restore-modal').classList.contains('show'),8000);await settle();
      ok('文件工作区','冲突备份显示恢复预览','#workspace-restore-modal',q('#workspace-restore-modal').classList.contains('show'));
      ok('文件工作区','预览标记已有文件为冲突','summary 含 冲突 1',q('#workspace-restore-summary').textContent.includes('冲突 1'),q('#workspace-restore-summary').textContent);
      ok('文件工作区','冲突行状态显示','冲突',q('#workspace-restore-list').textContent.includes('冲突'),q('#workspace-restore-list').textContent.slice(0,120));
      clickEl(q('#workspace-restore-modal [data-restore-mode="overwrite"]'));
      await sleep(800);await settle();
      const after=await root.children.get('backup-restored.md').getFile().then(f=>f.text());
      eq('文件工作区','覆盖模式写入备份版本','# 从备份恢复','# 从备份恢复',after);
      ok('文件工作区','覆盖完成提示','toast 含工作区恢复完成',qa('#toast-wrap .toast').some(x=>x.textContent.includes('工作区恢复完成')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      proto.click=oldClick;
      const m=q('#workspace-restore-modal');if(m)m.classList.remove('show');
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','导入备份取消选择后清理输入','文件 → 导入本地备份 → 取消',async()=>{
    resetOne('cancel-import-before.md','# Before');
    clearToasts();
    const beforeTabs=A.listTabs().length;const beforeMd=md();
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      runMenu('文件','backupImport');await waitFor(()=>!!input,3000);
      ok('文件工作区','取消前已创建文件选择器','input type=file',!!input);
      input.dispatchEvent(new W.Event('cancel',{bubbles:true}));await sleep(120);await settle();
      ok('文件工作区','取消选择后移除隐藏 input','input 不在 DOM',!!input&&!D.body.contains(input),'input 数量 '+D.querySelectorAll('input[type=file]').length);
      eq('文件工作区','取消选择不新增标签','标签数不变',String(beforeTabs),String(A.listTabs().length));
      eq('文件工作区','取消选择不改正文','正文不变',beforeMd,md());
      ok('文件工作区','取消选择不出现导入完成提示','无备份导入完成',!qa('#toast-wrap .toast').some(x=>x.textContent.includes('备份导入完成')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      proto.click=oldClick;if(input&&D.body.contains(input))input.remove();
    }
  });

  test('文件工作区','无工作区导入备份保留标签并提示','无工作区 → 导入含工作区文件备份',async()=>{
    resetOne('no-ws-import-before.md','# Before');
    S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
    await A.refreshFileTree();await settle();clearToasts();
    const beforeTabs=A.listTabs().length;
    const payload={
      schema:'markeditor-backup',schemaVersion:2,appVersion:'2.9.28',exportedAt:new Date().toISOString(),
      session:{version:2,activeId:'doc-no-ws',tabs:[{id:'doc-no-ws',filename:'无工作区导入.md',currentPath:'',draftKey:'me-draft:doc-no-ws'}]},
      drafts:[{key:'me-draft:doc-no-ws',record:{md:'# 无工作区备份\n\n标签已恢复',filename:'无工作区导入.md',currentPath:'',dirty:false,ts:Date.now()}}],
      versions:[],
      workspace:{files:[{path:'no-ws-restore.md',kind:'text',size:14,mtime:0,text:'# 待恢复'}]}
    };
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      runMenu('文件','backupImport');await waitFor(()=>!!input,3000);
      const file=new W.File([JSON.stringify(payload)],'no-workspace.json',{type:'application/json'});
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      input.dispatchEvent(new W.Event('change',{bubbles:true}));
      const warned=await waitFor(()=>qa('#toast-wrap .toast').some(x=>x.textContent.includes('打开工作区后可再次导入恢复')),8000);
      ok('文件工作区','无工作区导入提示稍后恢复','toast 含打开工作区后可再次导入恢复',warned,qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      eq('文件工作区','无工作区仍追加备份标签','标签数+1',String(beforeTabs+1),String(A.listTabs().length));
      ok('文件工作区','无工作区导入恢复正文','正文含标签已恢复',md().includes('标签已恢复'),md().slice(0,80));
      ok('文件工作区','无工作区不弹恢复预览','modal 未显示',!q('#workspace-restore-modal').classList.contains('show'));
      ok('文件工作区','无工作区导入最终完成提示','toast 含备份导入完成',qa('#toast-wrap .toast').some(x=>x.textContent.includes('备份导入完成')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      proto.click=oldClick;if(input&&D.body.contains(input))input.remove();
    }
  });

  test('文件工作区','取消工作区恢复预览不写文件','导入 → 恢复预览 → 取消',async()=>{
    resetOne('cancel-restore-before.md','# Before');
    const root=makeDir('cancel-restore-ws');await bindWorkspaceRoot(root);clearToasts();
    const payload={
      schema:'markeditor-backup',schemaVersion:2,appVersion:'2.9.28',exportedAt:new Date().toISOString(),
      session:{version:2,activeId:'doc-cancel-restore',tabs:[{id:'doc-cancel-restore',filename:'取消恢复.md',currentPath:'',draftKey:'me-draft:doc-cancel-restore'}]},
      drafts:[{key:'me-draft:doc-cancel-restore',record:{md:'# 取消恢复\n\n标签仍保留',filename:'取消恢复.md',currentPath:'',dirty:false,ts:Date.now()}}],
      versions:[],
      workspace:{files:[{path:'cancel-restore.md',kind:'text',size:9,mtime:0,text:'# 不写入'}]}
    };
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      runMenu('文件','backupImport');await waitFor(()=>!!input,3000);
      const file=new W.File([JSON.stringify(payload)],'cancel-restore.json',{type:'application/json'});
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      input.dispatchEvent(new W.Event('change',{bubbles:true}));
      await waitFor(()=>q('#workspace-restore-modal').classList.contains('show'),8000);await settle();
      ok('文件工作区','取消恢复前预览已打开','modal 显示',q('#workspace-restore-modal').classList.contains('show'));
      clickEl(q('#workspace-restore-modal [data-restore-cancel]'));await sleep(500);await settle();
      ok('文件工作区','取消恢复后关闭预览','modal 隐藏',!q('#workspace-restore-modal').classList.contains('show'));
      ok('文件工作区','取消恢复不写工作区文件','cancel-restore.md 不存在',!root.children.has('cancel-restore.md'),Array.from(root.children.keys()).join('|'));
      ok('文件工作区','取消恢复仍保留已导入标签','列表含 取消恢复.md',A.listTabs().some(t=>t.filename==='取消恢复.md'),A.listTabs().map(t=>t.filename).join('|'));
      ok('文件工作区','取消恢复后状态干净','无工作区恢复完成提示',!qa('#toast-wrap .toast').some(x=>x.textContent.includes('工作区恢复完成')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      proto.click=oldClick;if(input&&D.body.contains(input))input.remove();
      const m=q('#workspace-restore-modal');if(m)m.classList.remove('show');
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('文件工作区','损坏备份被拒绝且不新增标签','文件 → 导入本地备份 → 损坏 JSON',async()=>{
    resetOne('bad-backup-before.md','# Before');
    const before=A.listTabs().length;
    const proto=W.HTMLInputElement.prototype,oldClick=proto.click;let input=null;
    proto.click=function(){if(this.type==='file'){input=this;return;}return oldClick.apply(this,arguments);};
    try{
      runMenu('文件','backupImport');await waitFor(()=>!!input,3000);
      const file=new W.File(['{broken json'],'broken.json',{type:'application/json'});
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      input.dispatchEvent(new W.Event('change',{bubbles:true}));
      const rejected=await waitFor(()=>qa('#toast-wrap .toast').some(x=>x.textContent.includes('备份文件无效')),5000);
      ok('文件工作区','损坏备份提示无效','toast 含备份文件无效',rejected,qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      eq('文件工作区','损坏备份不新增标签','标签数不变',String(before),String(A.listTabs().length));
    }finally{proto.click=oldClick;}
  });
  setJourneySuite('');
})();
