/* Auto-split from tests/user-journey.test.html — suite: 08-safety-tail */
(function(){
  setJourneySuite('08-safety-tail');

  test('P0 数据安全','异常退出恢复：摘要、版本历史与保留当前内容','异常退出标记 → 启动恢复提示 → 查看版本历史 → 保留',async()=>{
    resetOne('crash.md','# 崩溃草稿\n\n未保存内容');
    S().currentPath='docs/crash.md';
    const doc=A.DocStore.docs.find(d=>d.id===A.DocStore.activeId);
    if(doc){doc.currentPath='docs/crash.md';doc.dirty=true;}
    S().dirty=true;
    W.localStorage.setItem('me-running','1');
    const suspected=A.beginSession();
    ok('P0 数据安全','异常退出标记被识别','localStorage me-running=1 → beginSession',suspected===true,String(suspected));
    const offered=A.offerCrashRecovery();await settle();
    const modal=q('#recovery-modal');
    ok('P0 数据安全','启动后弹出恢复入口','offerCrashRecovery',offered===true&&modal.classList.contains('show'),offered+' '+(modal&&modal.className));
    const summary=q('#recovery-summary').textContent;
    ok('P0 数据安全','恢复摘要显示文件名','摘要含 crash.md',summary.includes('crash.md'),summary.slice(0,160));
    ok('P0 数据安全','恢复摘要显示路径','摘要含 docs/crash.md',summary.includes('docs/crash.md'),summary.slice(0,160));
    ok('P0 数据安全','恢复摘要显示字符数','摘要含 字符',summary.includes('字符'),summary.slice(0,160));
    clickEl(q('#recovery-history'));await sleep(500);await settle();
    ok('P0 数据安全','查看版本历史按钮打开面板','#recovery-history → #version-modal.show',q('#version-modal').classList.contains('show'),q('#version-modal').className);
    clickEl(q('#version-modal [data-close]'));await settle();
    ok('P0 数据安全','版本历史可关闭','点击关闭',!q('#version-modal').classList.contains('show'));
    clickEl(q('#recovery-keep'));await settle();
    ok('P0 数据安全','保留当前内容关闭恢复提示','#recovery-keep',!q('#recovery-modal').classList.contains('show'));
    ok('P0 数据安全','保留后仍保持未保存状态','State.dirty=true',S().dirty===true,String(S().dirty));
    ok('P0 数据安全','保留当前内容给出保存提醒','toast 含尽快保存',qa('#toast-wrap .toast').some(x=>x.textContent.includes('尽快保存')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    A.endSession();
  });

  test('P0 数据安全','工作区右键：文件重命名后仍能保存到新文件','右键 a.md → 重命名 → 编辑 → 保存',async()=>{
    resetOne('ctx-before.md','# Before');
    const root=makeDir('ctx-file-ws');
    root.addFile('a.md','# A');
    root.addFile('b.md','# B');root.addFile('c.md','# C');
    await bindWorkspaceRoot(root);
    try{
      clickEl(treeRow('a.md'));await sleep(500);await settle();rebindEditor();
      eq('P0 数据安全','打开待重命名文件','点击 a.md','a.md',S().filename);
      await withPrompt('renamed.md',()=>clickFileContext('a.md','rename'));
      const renamed=await waitFor(()=>!!treeRow('renamed.md'),6000);await settle();
      ok('P0 数据安全','重命名后文件树出现新名称','右键 → 重命名 → renamed.md',renamed&&!treeRow('a.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      eq('P0 数据安全','重命名更新当前文件名','State.filename','renamed.md',S().filename);
      eq('P0 数据安全','重命名更新当前路径','State.currentPath','renamed.md',S().currentPath);
      const active=A.DocStore.docs.find(d=>d.id===A.DocStore.activeId);
      eq('P0 数据安全','活动文档路径同步','doc.currentPath','renamed.md',active&&active.currentPath);
      eq('P0 数据安全','活动文档文件名同步','doc.filename','renamed.md',active&&active.filename);
      selectBlock(0,1,1);typeText(' 追加');await settle();
      ok('P0 数据安全','重命名后编辑进入正文','正文含“追加”',md().includes('追加'),md().slice(0,80));
      const saved=await A.fileSave(false);await settle();
      const text=root.children.get('renamed.md')&&await root.children.get('renamed.md').getFile().then(f=>f.text());
      ok('P0 数据安全','重命名后保存写入新文件','保存内容含“追加”',!!text&&text.includes('追加'),String(text));
      ok('P0 数据安全','旧文件句柄不再是保存目标','旧 a.md 已从目录移除',!root.children.has('a.md'),Array.from(root.children.keys()).join('|'));
      ok('P0 数据安全','保存后状态回到已保存','dirty=false',S().dirty===false,String(S().dirty));
      ok('P0 数据安全','保存返回值完成','fileSave 无异常',saved===undefined||saved===true,String(saved));
    }finally{
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('P0 数据安全','工作区右键：目录重命名保留嵌套内容','右键 docs → 重命名 → 检查子文件与深层目录',async()=>{
    resetOne('ctx-dir-before.md','# Before');
    const root=makeDir('ctx-dir-ws');
    const docs=root.addDir('docs');
    docs.addFile('child.md','# Child');
    docs.addDir('deep').addFile('grand.md','# Grand');
    await bindWorkspaceRoot(root);
    try{
      clickEl(treeRow('docs'));await sleep(300);await settle();
      clickEl(treeRow('docs/child.md'));await waitFor(()=>S().filename==='child.md',5000);await settle();rebindEditor();
      eq('P0 数据安全','打开目录内子文件','点击 docs/child.md','docs/child.md',S().currentPath);
      await withPrompt('renamed-docs',()=>clickFileContext('docs','rename'));
      const renamed=await waitFor(()=>!!treeRow('renamed-docs'),6000);await settle();
      ok('P0 数据安全','目录重命名后旧目录消失','docs 不存在',renamed&&!treeRow('docs'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      const newDir=root.children.get('renamed-docs');
      ok('P0 数据安全','目录重命名保留直接子文件','renamed-docs/child.md',!!newDir&&!!newDir.children.get('child.md'),newDir?Array.from(newDir.children.keys()).join('|'):'missing');
      ok('P0 数据安全','目录重命名保留深层目录','renamed-docs/deep/grand.md',!!newDir&&!!newDir.children.get('deep')&&!!newDir.children.get('deep').children.get('grand.md'),newDir?Array.from(newDir.children.keys()).join('|'):'missing');
      eq('P0 数据安全','目录重命名更新活动文件路径','renamed-docs/child.md','renamed-docs/child.md',S().currentPath);
      eq('P0 数据安全','目录重命名更新活动文件名','child.md','child.md',S().filename);
      const active=A.DocStore.docs.find(d=>d.id===A.DocStore.activeId);
      eq('P0 数据安全','目录重命名同步活动文档路径','doc.currentPath','renamed-docs/child.md',active&&active.currentPath);
      selectBlock(0,1,1);typeText(' 深层保存');await settle();
      ok('P0 数据安全','目录重命名后编辑进入正文','正文含“深层保存”',md().includes('深层保存'),md().slice(0,80));
      await A.fileSave(false);await settle();
      const text=newDir&&newDir.children.get('child.md')&&await newDir.children.get('child.md').getFile().then(f=>f.text());
      ok('P0 数据安全','目录重命名后保存写入新位置','新 child.md 含“深层保存”',!!text&&text.includes('深层保存'),String(text));
    }finally{
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('P0 数据安全','工作区右键：新建、复制、属性、排序与新窗口','右键菜单完整动作',async()=>{
    resetOne('ctx-actions-before.md','# Before');
    const root=makeDir('ctx-actions');
    root.addFile('a.md','# A');root.addFile('b.md','# B');root.addFile('c.md','# C');
    const docs=root.addDir('docs');docs.addFile('inside.md','# Inside');
    await bindWorkspaceRoot(root);
    try{
      const fileMenu=fileContextMenu('a.md');
      for(const act of ['open-new','rename','duplicate','copy-path','open-location','move-up','move-down','properties']){
        ok('P0 数据安全','文件右键包含 '+act,'[data-act="'+act+'"]',!!fileMenu.querySelector('[data-act="'+act+'"]'));
      }
      const dirMenu=fileContextMenu('docs');
      for(const act of ['new-file','new-folder','rename','delete','copy-path','properties']){
        ok('P0 数据安全','目录右键包含 '+act,'[data-act="'+act+'"]',!!dirMenu.querySelector('[data-act="'+act+'"]'));
      }
      await withPrompt('new.md',()=>clickFileContext('docs','new-file'));
      const madeFile=await waitFor(()=>!!root.children.get('docs')?.children.get('new.md'),5000);
      ok('P0 数据安全','目录右键新建文件','docs/new.md 写入',madeFile,String(root.children.get('docs')?.children.size));
      await withPrompt('sub',()=>clickFileContext('docs','new-folder'));
      const madeDir=await waitFor(()=>!!root.children.get('docs')?.children.get('sub'),5000);
      ok('P0 数据安全','目录右键新建文件夹','docs/sub 创建',madeDir,String(root.children.get('docs')?.children.size));
      await withPrompt('bad.exe',()=>clickFileContext('a.md','rename'));
      ok('P0 数据安全','非法扩展名重命名被拒绝','toast 含仅支持',qa('#toast-wrap .toast').some(x=>x.textContent.includes('仅支持')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      ok('P0 数据安全','非法重命名不改动原文件','a.md 仍存在',!!root.children.get('a.md')&&!root.children.get('bad.exe'));
      await clickFileContext('a.md','duplicate');
      const duplicated=await waitFor(()=>!!root.children.get('a 副本.md'),5000);
      ok('P0 数据安全','文件右键创建副本','a 副本.md 存在',duplicated,Array.from(root.children.keys()).join('|'));
      // 副本会参与同一目录的显示顺序，先移除，避免污染后续上移/下移断言。
      root.children.delete('a 副本.md');await A.refreshFileTree();await settle();
      await withClipboard(async state=>{
        await clickFileContext('a.md','copy-path');
        eq('P0 数据安全','文件右键复制路径','ctx-actions/a.md','ctx-actions/a.md',state.text);
      });
      await withClipboard(async state=>{
        await clickFileContext('a.md','open-location');
        eq('P0 数据安全','文件右键复制所在目录','ctx-actions','ctx-actions',state.text);
      });
      const alerts=await withAlert(()=>clickFileContext('a.md','properties'));
      ok('P0 数据安全','文件右键属性显示名称与路径','alert 含名称/a.md',alerts.some(x=>x.includes('名称：a.md')&&x.includes('ctx-actions/a.md')),alerts.join('|'));
      const openCalls=await withWindowOpen(()=>clickFileContext('a.md','open-new'));
      ok('P0 数据安全','文件右键在新窗口打开','window.open 被调用',openCalls.length===1&&openCalls[0][0].startsWith('blob:'),JSON.stringify(openCalls.map(x=>x[0])));
      await clickFileContext('b.md','move-up');await settle();
      eq('P0 数据安全','文件右键上移显示顺序','b.md,a.md,c.md','b.md,a.md,c.md',qa('#file-tree .tree-row.file').filter(r=>!r.dataset.path.includes('/')).map(r=>r.dataset.path).join(','));
      await clickFileContext('b.md','move-down');await settle();
      eq('P0 数据安全','文件右键下移显示顺序','a.md,b.md,c.md','a.md,b.md,c.md',qa('#file-tree .tree-row.file').filter(r=>!r.dataset.path.includes('/')).map(r=>r.dataset.path).join(','));
      const openDir=treeRow('docs');
      if(openDir){clickEl(openDir);await settle();}
      ok('P0 数据安全','目录右键打开展开子项','docs/new.md 可见',!!treeRow('docs/new.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
    }finally{
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
      await A.refreshFileTree();await settle();
    }
  });

  test('P0 数据安全','最近工作区/文件：菜单打开、丢弃确认、权限拒绝与清除','文件 → 最近工作区 / 最近文件',async()=>{
    await clearRecentRecords();
    const rootName='me-recent-'+Date.now();
    const dir=await opfsWorkspace(rootName);
    await writeOpfsFile(dir,'recent.md','# Recent\n\n初始内容');
    const oldPicker=W.showDirectoryPicker;
    W.showDirectoryPicker=async()=>dir;
    try{
      await A.fileOpen();await sleep(900);await settle();
      ok('P0 数据安全','最近工作区记录已写入','recordRecent workspace',(await A.recentAll('workspace')).some(r=>r.name===rootName),JSON.stringify((await A.recentAll('workspace')).map(r=>r.name)));
      ok('P0 数据安全','打开工作区后文件树可见','recent.md',!!treeRow('recent.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
      S().workspaceRoot=null;S().dirHandle=null;S().currentPath='';await A.refreshFileTree();await settle();
      const wp=await openRecentSub('workspace');
      ok('P0 数据安全','最近工作区菜单列出记录','菜单含 '+rootName,wp.panel.textContent.includes(rootName),wp.panel.textContent.slice(0,160));
      recentMenuButton(wp.panel).click();await sleep(1000);await settle();
      ok('P0 数据安全','最近工作区重新打开','State.workspaceRoot.name === rootName',!!S().workspaceRoot&&S().workspaceRoot.name===rootName,S().workspaceRoot&&S().workspaceRoot.name);
      eq('P0 数据安全','最近工作区名称显示','#workspace-name',rootName,q('#workspace-name').textContent.trim());
      clickEl(treeRow('recent.md'));await waitFor(()=>S().filename==='recent.md',6000);await settle();
      ok('P0 数据安全','最近文件已记录','recentAll(file) 含 recent.md',(await A.recentAll('file')).some(r=>r.name==='recent.md'),JSON.stringify((await A.recentAll('file')).map(r=>r.name)));
      A.fileNew();await settle();
      const fp=await openRecentSub('file');
      ok('P0 数据安全','最近文件菜单列出记录','菜单含 recent.md',fp.panel.textContent.includes('recent.md'),fp.panel.textContent.slice(0,160));
      recentMenuButton(fp.panel).click();await sleep(900);await settle();
      eq('P0 数据安全','最近文件重新打开','filename=recent.md','recent.md',S().filename);
      ok('P0 数据安全','最近文件恢复正文','正文含 初始内容',md().includes('初始内容'),md().slice(0,80));
      const oldConfirm=W.confirm;W.confirm=()=>false;S().dirty=true;
      const discard=await openRecentSub('file');
      const beforeDiscard=S().filename;
      recentMenuButton(discard.panel).click();await sleep(400);await settle();
      eq('P0 数据安全','未保存时取消切换保留当前文件','confirm=false',beforeDiscard,S().filename);
      W.confirm=oldConfirm;S().dirty=false;
      const proto=W.FileSystemHandle&&W.FileSystemHandle.prototype;
      const oldQ=proto&&proto.queryPermission,oldR=proto&&proto.requestPermission;
      if(proto){
        proto.queryPermission=async()=> 'denied';
        proto.requestPermission=async()=> 'denied';
      }
      const denied=await openRecentSub('file');
      const beforeDenied=S().filename;
      recentMenuButton(denied.panel).click();await sleep(500);await settle();
      ok('P0 数据安全','最近记录权限拒绝不切换文件','filename 不变',S().filename===beforeDenied,S().filename);
      ok('P0 数据安全','最近记录权限拒绝提示','toast 含未获得访问权限',qa('#toast-wrap .toast').some(x=>x.textContent.includes('未获得访问权限')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      if(proto){proto.queryPermission=oldQ;proto.requestPermission=oldR;}
      const clearFile=await openRecentSub('file');
      const clearBtn=qa('button.mi',clearFile.panel).find(b=>b.textContent.includes('清除最近记录'));
      ok('P0 数据安全','最近文件菜单提供清除','清除最近记录',!!clearBtn);
      if(clearBtn){clearBtn.click();await sleep(500);await settle();}
      ok('P0 数据安全','清除最近文件后列表为空','recentAll(file)=0',(await A.recentAll('file')).length===0,String((await A.recentAll('file')).length));
      S().workspaceRoot=null;S().dirHandle=null;await A.refreshFileTree();await settle();
      const opfsRoot=await W.navigator.storage.getDirectory();
      try{await opfsRoot.removeEntry(rootName,{recursive:true});}catch(e){}
      const invalid=await openRecentSub('workspace');
      const beforeInvalid=S().workspaceRoot;
      if(recentMenuButton(invalid.panel)){recentMenuButton(invalid.panel).click();await sleep(600);await settle();}
      ok('P0 数据安全','失效最近工作区不绑定空目录','workspaceRoot 不变',S().workspaceRoot===beforeInvalid,String(S().workspaceRoot));
      ok('P0 数据安全','失效最近工作区提示失败或失效','toast 含失效/未获得访问权限',qa('#toast-wrap .toast').some(x=>x.textContent.includes('最近记录已失效')||x.textContent.includes('未获得访问权限')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      W.showDirectoryPicker=oldPicker;
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;S().dirty=false;
      await A.refreshFileTree();await settle();
      await clearRecentRecords();
      try{const r=await W.navigator.storage.getDirectory();await r.removeEntry(rootName,{recursive:true});}catch(e){}
    }
  });


  test('P1 全入口','设置面板：全字段保存、重开回显与恢复默认','帮助 → 设置 → 修改全部字段 → 保存/重置',async()=>{
    resetOne('settings.md','# 设置');
    runMenu('帮助','settings');await settle();
    ok('P1 全入口','帮助菜单打开设置面板','#settings-modal.show',q('#settings-modal').classList.contains('show'),q('#settings-modal').className);
    clickEl(q('#settings-reset'));await settle();
    eq('P1 全入口','恢复默认图片策略','copy','copy',q('#set-img-mode').value);
    eq('P1 全入口','恢复默认图片目录','assets','assets',q('#set-img-dir').value);
    eq('P1 全入口','恢复默认正文字号','16','16',q('#set-editor-fs').value);
    eq('P1 全入口','恢复默认行高','1.7','1.7',q('#set-editor-lh').value);
    eq('P1 全入口','恢复默认纸张','A4','A4',q('#set-paper').value);
    eq('P1 全入口','恢复默认页边距','64','64',q('#set-margin').value);
    eq('P1 全入口','恢复默认 Front Matter','false','false',String(q('#set-frontmatter').checked));
    W.localStorage.setItem('me-draft','should-be-cleared');
    q('#set-img-mode').value='base64';q('#set-img-dir').value='img/${filename}';q('#set-img-path').value='absolute';
    q('#set-emoji').checked=false;q('#set-autodraft').checked=false;q('#set-autosave').checked=false;
    q('#set-editor-fs').value='19';q('#set-editor-lh').value='1.9';q('#set-editor-font').value='Noto Serif SC, serif';
    q('#set-paper').value='A3';q('#set-orient').value='landscape';q('#set-font-size').value='12';q('#set-img-width').value='80';q('#set-margin').value='40';
    q('#set-frontmatter').checked=true;q('#set-header').value='页眉测试';q('#set-footer').value='页脚测试';
    clickEl(q('#settings-ok'));await settle();
    ok('P1 全入口','保存后关闭设置面板','modal 隐藏',!q('#settings-modal').classList.contains('show'));
    eq('P1 全入口','图片策略写入设置','base64','base64',S().settings.image.mode);
    eq('P1 全入口','图片目录模板写入设置','img/${filename}','img/${filename}',S().settings.image.directory);
    eq('P1 全入口','图片路径格式写入设置','absolute','absolute',S().settings.image.path);
    eq('P1 全入口','Emoji 开关写入设置','false','false',String(S().settings.markdown.emoji));
    eq('P1 全入口','自动草稿开关写入设置','false','false',String(S().settings.markdown.autoDraft));
    eq('P1 全入口','自动保存开关写入设置','false','false',String(S().settings.markdown.autoSave));
    ok('P1 全入口','关闭自动草稿清理本地草稿','me-draft 被移除',W.localStorage.getItem('me-draft')===null,String(W.localStorage.getItem('me-draft')));
    eq('P1 全入口','正文字号应用 CSS','19','19',parseFloat(D.documentElement.style.getPropertyValue('--editor-fs')).toFixed(0));
    eq('P1 全入口','行高应用 CSS','1.9','1.9',D.documentElement.style.getPropertyValue('--editor-lh'));
    eq('P1 全入口','字体应用 CSS','Noto Serif SC, serif','Noto Serif SC, serif',D.documentElement.style.getPropertyValue('--editor-font'));
    eq('P1 全入口','纸张写入导出设置','A3','A3',S().settings.export.paper);
    eq('P1 全入口','方向写入导出设置','landscape','landscape',S().settings.export.orientation);
    eq('P1 全入口','基础字号写入导出设置','12','12',String(S().settings.export.fontSize));
    eq('P1 全入口','图片最大宽度写入导出设置','80','80',String(S().settings.export.imageWidth));
    eq('P1 全入口','页边距写入导出设置','40','40',String(S().settings.export.margin));
    eq('P1 全入口','Front Matter 写入导出设置','true','true',String(S().settings.export.frontMatter));
    eq('P1 全入口','页眉写入导出设置','页眉测试','页眉测试',S().settings.export.header);
    eq('P1 全入口','页脚写入导出设置','页脚测试','页脚测试',S().settings.export.footer);
    ok('P1 全入口','设置持久化到 localStorage','me-settings 含 A3',String(W.localStorage.getItem('me-settings')).includes('A3'),String(W.localStorage.getItem('me-settings')).slice(0,160));
    let printed=false;const oldPrint=W.print;W.print=()=>{printed=true;};
    try{
      runMenu('文件','print');await settle();
      ok('P1 全入口','设置驱动的打印被调用','window.print',printed===true);
      const css=q('#temp-print-settings')?q('#temp-print-settings').textContent:'';
      ok('P1 全入口','打印注入纸张/方向/边距/字号/图片宽度','CSS 含 A3 landscape/40pt/12pt/80%',css.includes('A3 landscape')&&css.includes('margin:40pt')&&css.includes('font-size:12pt')&&css.includes('max-width:80%'),css.slice(0,220));
    }finally{W.print=oldPrint;q('#temp-print-settings')?.remove();}
    runMenu('帮助','settings');await settle();
    eq('P1 全入口','重开设置回显图片策略','base64','base64',q('#set-img-mode').value);
    eq('P1 全入口','重开设置回显字号','19','19',q('#set-editor-fs').value);
    eq('P1 全入口','重开设置回显页脚','页脚测试','页脚测试',q('#set-footer').value);
    clickEl(q('#settings-reset'));await settle();
    ok('P1 全入口','重置后面板仍打开','#settings-modal.show',q('#settings-modal').classList.contains('show'),q('#settings-modal').className);
    eq('P1 全入口','重置恢复默认图片策略','copy','copy',q('#set-img-mode').value);
    eq('P1 全入口','重置恢复默认字号','16','16',q('#set-editor-fs').value);
    eq('P1 全入口','重置恢复默认页脚','','',q('#set-footer').value);
    clickEl(q('#settings-modal [data-close]'));await settle();
    ok('P1 全入口','取消关闭设置面板','modal 隐藏',!q('#settings-modal').classList.contains('show'));
  });

  test('P1 全入口','资源管理器：扫描、删除、刷新、只读与快捷键入口','文件 → 资源管理器 / Ctrl+Alt+R',async()=>{
    resetOne('rm.md','# 资源\n\n![used](assets/used.png)\n\n![missing](assets/missing.png)');
    const root=makeDir('rm-ws');const assets=root.addDir('assets');
    assets.addFile('used.png','IMAGE-A');assets.addFile('unused.png','IMAGE-B');
    await bindWorkspaceRoot(root);S().currentPath='rm.md';S().filename='rm.md';S().workspaceWritable=true;
    try{
      runMenu('文件','resourceManager');await sleep(600);await settle();
      ok('P1 全入口','文件菜单打开资源管理器','#p1d-resource-modal.show',q('#p1d-resource-modal')&&q('#p1d-resource-modal').classList.contains('show'),q('#p1d-resource-modal')&&q('#p1d-resource-modal').className);
      const summary=q('#p1d-resource-summary').textContent;
      ok('P1 全入口','资源管理器统计文档引用','文档引用 2',summary.includes('文档引用')&&summary.includes('2'),summary.slice(0,180));
      ok('P1 全入口','资源管理器统计未引用资源','未引用 1',summary.includes('未引用')&&summary.includes('1'),summary.slice(0,180));
      ok('P1 全入口','资源管理器统计缺失引用','缺失 1',summary.includes('缺失')&&summary.includes('1'),summary.slice(0,180));
      ok('P1 全入口','资源管理器列出缺失项','assets/missing.png',q('#p1d-resource-body').textContent.includes('assets/missing.png'),q('#p1d-resource-body').textContent.slice(0,220));
      const del=qa('#p1d-resource-body [data-p1d-delete]')[0];
      ok('P1 全入口','未引用资源提供删除按钮','删除按钮存在',!!del);
      const oldConfirm=W.confirm;W.confirm=()=>true;
      if(del){clickEl(del);await waitFor(()=>!root.children.get('assets').children.has('unused.png'),6000);await settle();}
      W.confirm=oldConfirm;
      ok('P1 全入口','资源管理器删除移入回收站','unused.png 从工作区移除',!assets.children.has('unused.png'),Array.from(assets.children.keys()).join('|'));
      ok('P1 全入口','删除资源后出现提示','toast 含已移入回收站',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已移入回收站')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      assets.addFile('new.png','IMAGE-C');
      clickEl(q('[data-p1d-refresh]'));await sleep(500);await settle();
      ok('P1 全入口','资源管理器刷新发现新资源','资源文件 2',q('#p1d-resource-summary').textContent.includes('资源文件')&&q('#p1d-resource-summary').textContent.includes('2'),q('#p1d-resource-summary').textContent.slice(0,180));
      S().workspaceWritable=false;
      const del2=qa('#p1d-resource-body [data-p1d-delete]')[0];
      if(del2){clickEl(del2);await settle();}
      ok('P1 全入口','只读工作区拒绝删除资源','toast 含只读',qa('#toast-wrap .toast').some(x=>x.textContent.includes('只读')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      ok('P1 全入口','只读删除不改变资源文件','new.png 仍在',assets.children.has('new.png'));
      clickEl(q('[data-p1d-close]'));await settle();
      S().workspaceWritable=true;editor.focus();
      keydown(editor,'r',{ctrlKey:true,altKey:true});await sleep(500);await settle();
      ok('P1 全入口','Ctrl+Alt+R 打开资源管理器','快捷键入口',q('#p1d-resource-modal').classList.contains('show'),q('#p1d-resource-modal').className);
      clickEl(q('[data-p1d-close]'));S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;await A.refreshFileTree();await settle();
      runMenu('文件','resourceManager');await settle();
      ok('P1 全入口','无工作区时资源管理器提示','toast 含请先打开工作区',qa('#toast-wrap .toast').some(x=>x.textContent.includes('请先打开工作区')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      const m=q('#p1d-resource-modal');if(m)m.classList.remove('show');
      S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;await A.refreshFileTree();await settle();
    }
  });

  test('P1 全入口','快捷键自定义：搜索、改键、冲突、持久化与恢复默认','帮助 → 自定义快捷键',async()=>{
    resetOne('hotkey.md','# 快捷键');
    const key='me-p0-hotkeys';W.localStorage.removeItem(key);A.applyHotkeyOverrides();
    runMenu('帮助','hotkeys');await sleep(500);await settle();
    ok('P1 全入口','帮助菜单打开快捷键面板','#p0-hotkey-modal.show',q('#p0-hotkey-modal').classList.contains('show'),q('#p0-hotkey-modal').className);
    const search=q('#p0-hk-search');search.value='加粗';search.dispatchEvent(new W.Event('input',{bubbles:true}));await settle();
    let row=qa('#p0-hk-list .p0-hk-row').find(r=>r.textContent.includes('加粗'));
    ok('P1 全入口','快捷键搜索过滤到加粗','列表含加粗且不含斜体',!!row&&qa('#p0-hk-list .p0-hk-row').every(r=>r.textContent.includes('加粗')),qa('#p0-hk-list .p0-hk-row').map(r=>r.textContent).join('|'));
    let input=row&&row.querySelector('.p0-hk-input');
    eq('P1 全入口','加粗默认快捷键','Ctrl+B','Ctrl+B',input&&input.value);
    input.dispatchEvent(new W.KeyboardEvent('keydown',{key:'j',ctrlKey:true,altKey:true,bubbles:true,cancelable:true}));await settle();
    eq('P1 全入口','改键 Ctrl+Alt+J 生效','Ctrl+Alt+J','Ctrl+Alt+J',input.value);
    ok('P1 全入口','改键写入 localStorage','me-p0-hotkeys 含 Ctrl+Alt+J',String(W.localStorage.getItem(key)).includes('Ctrl+Alt+J'),String(W.localStorage.getItem(key)));
    clickEl(q('[data-p0-hk-close]'));await settle();
    runMenu('帮助','hotkeys');await sleep(300);await settle();
    search.value='加粗';search.dispatchEvent(new W.Event('input',{bubbles:true}));await settle();
    row=qa('#p0-hk-list .p0-hk-row').find(r=>r.textContent.includes('加粗'));
    eq('P1 全入口','关闭重开快捷键保持覆盖','Ctrl+Alt+J','Ctrl+Alt+J',row&&row.querySelector('.p0-hk-input').value);
    search.value='斜体';search.dispatchEvent(new W.Event('input',{bubbles:true}));await settle();
    const italicRow=qa('#p0-hk-list .p0-hk-row').find(r=>r.textContent.includes('斜体'));
    const italicInput=italicRow&&italicRow.querySelector('.p0-hk-input');
    italicInput.dispatchEvent(new W.KeyboardEvent('keydown',{key:'j',ctrlKey:true,altKey:true,bubbles:true,cancelable:true}));await settle();
    ok('P1 全入口','快捷键冲突提示','toast 含已被「加粗」使用',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已被「加粗」使用')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    eq('P1 全入口','冲突时不覆盖斜体快捷键','Ctrl+I','Ctrl+I',italicInput.value);
    search.value='加粗';search.dispatchEvent(new W.Event('input',{bubbles:true}));await settle();
    row=qa('#p0-hk-list .p0-hk-row').find(r=>r.textContent.includes('加粗'));
    row.querySelector('.p0-hk-reset').click();await settle();
    eq('P1 全入口','单项恢复默认快捷键','Ctrl+B','Ctrl+B',row.querySelector('.p0-hk-input').value);
    row.querySelector('.p0-hk-input').dispatchEvent(new W.KeyboardEvent('keydown',{key:'j',ctrlKey:true,altKey:true,bubbles:true,cancelable:true}));await settle();
    clickEl(q('[data-p0-hk-resetall]'));await settle();
    row=qa('#p0-hk-list .p0-hk-row').find(r=>r.textContent.includes('加粗'));
    eq('P1 全入口','全部恢复默认清除覆盖','Ctrl+B','Ctrl+B',row&&row.querySelector('.p0-hk-input').value);
    ok('P1 全入口','全部恢复默认清空存储','me-p0-hotkeys={}',String(W.localStorage.getItem(key))==='{}',String(W.localStorage.getItem(key)));
    row.querySelector('.p0-hk-input').dispatchEvent(new W.KeyboardEvent('keydown',{key:'j',ctrlKey:true,altKey:true,bubbles:true,cancelable:true}));await settle();
    clickEl(q('[data-p0-hk-close]'));await settle();rebindEditor();
    selectBlock(0,0,1);keydown(editor,'j',{ctrlKey:true,altKey:true});await settle();
    ok('P1 全入口','自定义快捷键实际执行加粗','正文含 ** 标记',md().includes('**'),md().slice(0,80));
    runMenu('帮助','hotkeys');await sleep(300);await settle();
    clickEl(q('[data-p0-hk-resetall]'));clickEl(q('[data-p0-hk-close]'));await settle();
  });


  test('P2 长尾','特殊围栏：四个插入菜单生成、渲染与编辑框','插入 → 思维导图 / 时序图 / 图表 / 函数图',async()=>{
    const specs=[
      {cmd:'markmapblock',lang:'markmap',name:'思维导图',marker:'me-markmap',needle:'中心主题'},
      {cmd:'wavedromblock',lang:'wavedrom',name:'数字时序图',marker:'me-wavedrom',needle:'"signal"'},
      {cmd:'chartblock',lang:'chart',name:'图表',marker:'me-chart',needle:'Q1'},
      {cmd:'functionplotblock',lang:'function_plot',name:'函数图',marker:'me-function-plot',needle:'sin(x)'},
    ];
    for(const spec of specs){
      resetOne('fence-menu-'+spec.lang+'.md','正文');
      focusAt(0,1);
      runMenu('插入',spec.cmd);
      await waitFor(()=>!!q('#editor .fence-block[data-lang="'+spec.lang+'"]')&&!!q('#editor .'+spec.marker),8000);
      await settle();
      const block=q('#editor .fence-block[data-lang="'+spec.lang+'"]');
      ok('P2 长尾',spec.name+'菜单插入生成围栏','插入 → '+spec.cmd,!!block,block?block.className:'missing');
      if(!block)continue;
      eq('P2 长尾',spec.name+'语言标记写入区块','data-lang',spec.lang,block.dataset.lang);
      ok('P2 长尾',spec.name+'使用内置模板','dataset.code 含模板特征',String(block.dataset.code||'').includes(spec.needle),String(block.dataset.code||'').slice(0,100));
      ok('P2 长尾',spec.name+'实际渲染组件','.'+spec.marker,!!block.querySelector('.'+spec.marker),block.querySelector('.fence-output')?block.querySelector('.fence-output').className:'no-output');
      ok('P2 长尾',spec.name+'源码保留围栏','正文含 ```'+spec.lang,md().includes('```'+spec.lang),md().slice(0,120));
      const toggle=block.querySelector('.fence-toggle');
      const area=block.querySelector('.fence-edit');
      ok('P2 长尾',spec.name+'提供编辑按钮','.fence-toggle',!!toggle&&!!area);
      if(toggle&&area){
        clickEl(toggle);await settle();
        ok('P2 长尾',spec.name+'编辑框展开','.fence-edit 非 hidden',!area.hidden,'hidden='+area.hidden);
        clickEl(toggle);await settle();
        ok('P2 长尾',spec.name+'完成编辑收起','.fence-edit hidden',area.hidden,'hidden='+area.hidden);
      }
    }
  });

  test('P2 长尾','视图开关：动作栏、隐藏图片、非当前块模糊、侧栏与右纲数据源','视图 → 动作栏 / 隐图 / 模糊 / 侧栏 / 右侧大纲',async()=>{
    resetOne('view-p2.md','# 标题\n\n正文\n\n![示例](data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```js\nconst a=1;\n```\n\n```markmap\n# 中心\n```');
    A.toggleReadOnly(false);A.toggleNoImage(false);A.toggleBlur(false);A.toggleRightOutline(false);
    await settle();
    const dock=q('#p0-actions');
    const dockBefore=!!dock&&dock.classList.contains('show');
    runMenu('视图','actionDock');await settle();
    ok('P2 长尾','动作栏菜单切换显示','#p0-actions.show',!!dock&&dock.classList.contains('show')===!dockBefore,dock&&dock.className);
    eq('P2 长尾','动作栏状态持久化','me-p0-actions-visible',dockBefore?'0':'1',W.localStorage.getItem('me-p0-actions-visible'));
    runMenu('视图','actionDock');await settle();
    ok('P2 长尾','动作栏再次切换恢复','show='+dockBefore,!!dock&&dock.classList.contains('show')===dockBefore,dock&&dock.className);

    const wrap=q('#editor .md-img'),img=wrap&&wrap.querySelector('img');
    runMenu('视图','noImage');await settle();
    ok('P2 长尾','隐藏图片写入视图状态','noImage=true',S().view.noImage===true,JSON.stringify(S().view));
    ok('P2 长尾','隐藏图片应用到 body','body.p0-no-image',D.body.classList.contains('p0-no-image'));
    ok('P2 长尾','隐藏后图片不可见','computed display=none',!!img&&W.getComputedStyle(img).display==='none',img&&W.getComputedStyle(img).display);
    eq('P2 长尾','隐藏图片保留 alt 占位','隐藏后读取 data-alt','示例',wrap&&wrap.dataset.alt);
    runMenu('视图','noImage');await settle();
    ok('P2 长尾','恢复显示图片','body 不含 p0-no-image',!D.body.classList.contains('p0-no-image'));
    ok('P2 长尾','恢复后图片可见','computed display!=none',!!img&&W.getComputedStyle(img).display!=='none',img&&W.getComputedStyle(img).display);

    focusAt(0,1);await settle();
    runMenu('视图','blurMode');await settle();
    ok('P2 长尾','非当前块模糊状态开启','blur=true',S().view.blur===true,JSON.stringify(S().view));
    const other=qa('#editor > .md-block').find(b=>!b.classList.contains('active')&&!b.classList.contains('table-block'));
    const otherFilter=other&&W.getComputedStyle(other).filter;
    ok('P2 长尾','非当前块应用 CSS 模糊','filter 非 none',!!otherFilter&&otherFilter!=='none',otherFilter||'no-block');
    runMenu('视图','blurMode');await settle();
    ok('P2 长尾','关闭非当前块模糊','body 不含 p0-blur',!D.body.classList.contains('p0-blur'));

    runMenu('视图','rightOutline');await settle();await sleep(160);
    ok('P2 长尾','右侧大纲打开','#right-outline.show',q('#right-outline').classList.contains('show'));
    eq('P2 长尾','右侧大纲标题页签默认','rightTab','headings',S().view.rightTab);
    ok('P2 长尾','标题页签有条目','.p0-ro-item>=1',qa('#right-outline .p0-ro-item').length>=1,String(qa('#right-outline .p0-ro-item').length));
    const clickOutlineTab=async tab=>{const b=qa('#right-outline .p0-ro-tab').find(x=>x.dataset.tab===tab);if(b){clickEl(b);await sleep(180);}return b;};
    await clickOutlineTab('images');
    eq('P2 长尾','右纲图片页签激活','tab=images','images',S().view.rightTab);
    eq('P2 长尾','右纲图片页签条目数','1',1,qa('#right-outline .p0-ro-item').length);
    const imgItem=q('#right-outline .p0-ro-item');if(imgItem){clickEl(imgItem);await settle();}
    ok('P2 长尾','右纲点击图片打开灯箱','#lightbox.show',q('#lightbox').classList.contains('show'),q('#lightbox').className);
    q('#lightbox').click();await settle();
    await clickOutlineTab('tables');
    eq('P2 长尾','右纲表格页签激活','tab=tables','tables',S().view.rightTab);
    eq('P2 长尾','右纲表格页签条目数','1',1,qa('#right-outline .p0-ro-item').length);
    await clickOutlineTab('code');
    eq('P2 长尾','右纲代码页签激活','tab=code','code',S().view.rightTab);
    ok('P2 长尾','右纲代码页签包含普通代码块','列表含 js',q('#right-outline').textContent.includes('js'),q('#right-outline').textContent.slice(0,220));
    ok('P2 长尾','右纲代码页签包含特殊围栏','列表含 markmap',q('#right-outline').textContent.includes('markmap'),q('#right-outline').textContent.slice(0,220));
    await sleep(600);
    const activeDraftKey='me-draft'+(A.DocStore.activeId==='doc-1'?'':':'+A.DocStore.activeId);
    let draft=null;try{draft=JSON.parse(W.localStorage.getItem(activeDraftKey)||'null');}catch(e){}
    eq('P2 长尾','右纲页签写入草稿','保存后读取草稿','code',draft&&draft.view&&draft.view.rightTab);
    runMenu('视图','rightOutline');await settle();
    const sidebarBefore=q('#sidebar').classList.contains('collapsed');
    runMenu('视图','sidebar');await settle();
    ok('P2 长尾','侧栏菜单切换折叠状态','collapsed='+!sidebarBefore,q('#sidebar').classList.contains('collapsed')===!sidebarBefore,q('#sidebar').className);
    runMenu('视图','sidebar');await settle();
    ok('P2 长尾','侧栏再次切换恢复','collapsed='+sidebarBefore,q('#sidebar').classList.contains('collapsed')===sidebarBefore,q('#sidebar').className);
  });

  test('P2 长尾','多标签会话：保存两条草稿、污染后恢复与标签内容','文件 → 新建标签 → 编辑 → saveSession → restoreTabsFromSession',async()=>{
    for(const k of Object.keys(W.localStorage))if(k.startsWith('me-draft'))W.localStorage.removeItem(k);
    resetOne('session-a.md','# 会话 A\n\n第一页');
    const firstId=A.listTabs()[0].id;
    runMenu('文件','tabNew');await sleep(200);await settle();rebindEditor();
    A.loadMarkdown('# 会话 B\n\n第二页');S().filename='session-b.md';A.markDirty();A.captureActiveDoc();
    const tabsBefore=A.listTabs();
    const second=tabsBefore.find(t=>t.id!==firstId);
    ok('P2 长尾','新建标签后存在两个文档','tabs=2',tabsBefore.length===2,String(tabsBefore.length));
    ok('P2 长尾','新标签写入第二页','active md 含第二页',md().includes('第二页'),md().slice(0,80));
    ok('P2 长尾','自动草稿开关为开','autoDraft=true',S().settings.markdown.autoDraft===true,String(S().settings.markdown.autoDraft));
    const saved=A.saveSession();
    ok('P2 长尾','saveSession 返回两条标签','saved.tabs=2',!!saved&&saved.tabs.length===2,saved&&String(saved.tabs.length));
    const secondKey='me-draft:'+(second&&second.id);
    const secondDraft=JSON.parse(W.localStorage.getItem(secondKey)||'null');
    ok('P2 长尾','第二页草稿已写入','me-draft:'+second.id,!!secondDraft&&String(secondDraft.md).includes('第二页'),W.localStorage.getItem(secondKey));
    const raw=JSON.parse(W.localStorage.getItem('me-session-v2')||'null');
    ok('P2 长尾','会话写入 localStorage','me-session-v2 两条',!!raw&&raw.tabs.length===2,raw&&JSON.stringify(raw.tabs.map(t=>t.filename)));
    ok('P2 长尾','会话活动标签指向第二页','activeId='+(second&&second.id),!!raw&&raw.activeId===(second&&second.id),raw&&raw.activeId);
    A.loadMarkdown('# 被污染');A.markDirty();A.captureActiveDoc();
    ok('P2 长尾','恢复前当前内容已被污染','含被污染',md().includes('被污染'),md().slice(0,80));
    const restored=A.restoreTabsFromSession();await settle();rebindEditor();
    ok('P2 长尾','restoreTabsFromSession 返回成功','true',restored===true,String(restored));
    eq('P2 长尾','恢复后标签数','2',2,A.listTabs().length);
    ok('P2 长尾','恢复后活动内容回到第二页','含第二页',md().includes('第二页'),md().slice(0,80));
    eq('P2 长尾','恢复后文件名','session-b.md','session-b.md',S().filename);
    const first=A.listTabs().find(t=>t.filename==='session-a.md')||A.listTabs()[0];
    clickTab(first.id);await settle();await sleep(100);rebindEditor();
    ok('P2 长尾','切回第一标签恢复第一页','含第一页',md().includes('第一页'),md().slice(0,80));
    eq('P2 长尾','第一标签文件名','session-a.md','session-a.md',S().filename);
  });

  test('P2 长尾','自动保存：无感写盘、关闭开关、外部修改暂停与手动恢复','已有句柄 + 编辑等待自动保存 → 外部修改 → 文件→保存',async()=>{
    resetOne('autosave-flow.md','# 自动保存流程\n\n初始');
    const made=makeFileHandle('autosave-flow.md','# 自动保存流程\n\n初始');
    S().fileHandle=made.handle;S().filename='autosave-flow.md';S().lastSavedMtime=made.state.lastModified;S().settings.markdown.autoSave=true;
    try{
      focusAt(1,2);await settle();typeText('X');await sleep(6800);await settle();
      ok('P2 长尾','编辑后自动保存无需点击','磁盘文本含 X',made.state.text.includes('X'),made.state.text.slice(0,80));
      ok('P2 长尾','自动保存清除脏状态','dirty=false',S().dirty===false,String(S().dirty));
      ok('P2 长尾','自动保存记录时间','lastAutoSaveAt>0',S().lastAutoSaveAt>0,String(S().lastAutoSaveAt));

      const beforeDisabled=made.state.text;
      S().settings.markdown.autoSave=false;
      focusAt(1,2);await settle();typeText('Z');await sleep(6600);await settle();
      ok('P2 长尾','关闭自动保存后不再写盘','磁盘不含 Z',!made.state.text.includes('Z')&&made.state.text===beforeDisabled,made.state.text.slice(0,80));
      ok('P2 长尾','关闭自动保存仍保持脏状态','dirty=true',S().dirty===true,String(S().dirty));
      S().settings.markdown.autoSave=true;

      made.state.lastModified=99;
      focusAt(1,2);await settle();typeText('Y');await sleep(6800);await settle();
      ok('P2 长尾','外部修改触发自动保存暂停','autosavePaused=true',S().autosavePaused===true,String(S().autosavePaused));
      ok('P2 长尾','外部修改暂停有可见提示','toast 含其他程序修改',qa('#toast-wrap .toast').some(x=>x.textContent.includes('其他程序修改')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      ok('P2 长尾','外部修改暂停不覆盖磁盘','磁盘不含 Y',!made.state.text.includes('Y'),made.state.text.slice(0,80));

      made.state.lastModified=S().lastSavedMtime;S().autosavePaused=false;clearToasts();
      runMenu('文件','save');await sleep(900);await settle();
      ok('P2 长尾','手动保存恢复写入','磁盘含 Y',made.state.text.includes('Y'),made.state.text.slice(0,80));
      ok('P2 长尾','手动保存清除暂停与脏状态','dirty=false / paused=false',S().dirty===false&&S().autosavePaused===false,String(S().dirty)+'/'+String(S().autosavePaused));
    }finally{
      S().fileHandle=null;S().lastSavedMtime=0;S().autosavePaused=false;S().dirty=false;S().settings.markdown.autoSave=true;
    }
  });

  test('P3 菜单长尾','文件菜单：打开文件、另存为、版本历史、模板保存、刷新工作区与欢迎文档','文件菜单长尾入口逐项点击',async()=>{
    resetOne('p3-file-start.md','# 起点');
    const oldOpen=W.showOpenFilePicker;
    const opened=makeFileHandle('p3-open-menu.md','# 菜单打开\n\n来自选择器');
    W.showOpenFilePicker=async()=>[opened.handle];
    try{
      const before=A.listTabs().length;
      runMenu('文件','openFile');
      const ready=await waitFor(()=>A.listTabs().length>before&&md().includes('来自选择器'),6000);
      await settle();rebindEditor();
      ok('P3 菜单长尾','打开文件菜单项存在','[data-cmd="openFile"]',!!q('[data-cmd="openFile"]'));
      ok('P3 菜单长尾','打开文件生成新标签','tabs '+before+' -> '+A.listTabs().length,ready,String(A.listTabs().length));
      ok('P3 菜单长尾','打开文件正文来自选择器','含 来自选择器',md().includes('来自选择器'),md().slice(0,100));
      eq('P3 菜单长尾','打开文件文件名','p3-open-menu.md','p3-open-menu.md',S().filename);
      ok('P3 菜单长尾','打开文件保留文件句柄','fileHandle 已绑定',S().fileHandle===opened.handle,'handle='+!!S().fileHandle);
    }finally{
      if(oldOpen)W.showOpenFilePicker=oldOpen;else try{delete W.showOpenFilePicker;}catch(e){}
    }

    resetOne('p3-saveas-source.md','# 另存为源');
    const saved=makeFileHandle('p3-saveas-target.md','旧内容');
    let saveOpts=null;const oldSave=W.showSaveFilePicker;
    W.showSaveFilePicker=async opts=>{saveOpts=opts;return saved.handle;};
    try{
      runMenu('文件','saveAs');await sleep(500);await settle();
      ok('P3 菜单长尾','另存为调用文件选择器','showSaveFilePicker',!!saveOpts,JSON.stringify(saveOpts&&saveOpts.types));
      ok('P3 菜单长尾','另存为写入选择的目标','磁盘文本含 另存为源',saved.state.text.includes('另存为源'),saved.state.text.slice(0,100));
      eq('P3 菜单长尾','另存为文件名切到目标','p3-saveas-target.md','p3-saveas-target.md',S().filename);
      ok('P3 菜单长尾','另存为完成后清除脏状态','dirty=false',S().dirty===false,String(S().dirty));
    }finally{
      if(oldSave)W.showSaveFilePicker=oldSave;else try{delete W.showSaveFilePicker;}catch(e){}
    }

    const verName='p3-ver-'+Date.now()+'.md';
    resetOne(verName,'# 版本一\n\n旧正文');
    runMenu('文件','versionHistory');
    await waitFor(()=>q('#version-modal')&&q('#version-modal').classList.contains('show'),5000);await settle();
    ok('P3 菜单长尾','版本历史菜单打开面板','#version-modal.show',q('#version-modal').classList.contains('show'));
    eq('P3 菜单长尾','版本面板显示当前文件名',verName,verName,q('#version-doc-name').textContent);
    const snap=q('#version-snapshot');
    ok('P3 菜单长尾','版本历史提供快照按钮','#version-snapshot',!!snap);
    if(snap){clickEl(snap);await waitFor(()=>qa('#version-list .version-item').length>0,6000);await settle();}
    ok('P3 菜单长尾','立即创建快照生成版本项','.version-item >= 1',qa('#version-list .version-item').length>=1,String(qa('#version-list .version-item').length));
    ok('P3 菜单长尾','版本项包含手动快照标签','textContent 含 手动快照',q('#version-list').textContent.includes('手动快照'),q('#version-list').textContent.slice(0,120));
    const restore=q('#version-list [data-act="restore"]');
    ok('P3 菜单长尾','版本项提供恢复按钮','[data-act="restore"]',!!restore);
    if(restore){
      A.loadMarkdown('# 版本二\n\n新正文');A.markDirty();await settle();
      clickEl(restore);await sleep(500);await settle();rebindEditor();
    }
    ok('P3 菜单长尾','恢复版本回到旧正文','含 版本一',md().includes('版本一'),md().slice(0,100));
    ok('P3 菜单长尾','恢复版本后面板关闭','#version-modal 不含 show',!q('#version-modal').classList.contains('show'));
    q('#version-modal')?.classList.remove('show');

    resetOne('p3-template-source.md','# 模板正文\n\n模板内容');
    W.localStorage.removeItem('me-p0-templates');
    const oldPrompt=W.prompt;W.prompt=()=> 'P3 自定义模板';
    try{runMenu('文件','templateSave');await settle();}
    finally{W.prompt=oldPrompt;}
    const tplRaw=W.localStorage.getItem('me-p0-templates');
    ok('P3 菜单长尾','保存当前文档为模板写入存储','me-p0-templates 含模板名',!!tplRaw&&tplRaw.includes('P3 自定义模板'),tplRaw&&tplRaw.slice(0,160));
    runMenu('文件','templateNew');await settle();
    ok('P3 菜单长尾','从模板新建打开模板面板','#p0-template-modal.show',q('#p0-template-modal').classList.contains('show'));
    ok('P3 菜单长尾','模板面板出现刚保存的模板','文本含 P3 自定义模板',q('#p0-template-modal').textContent.includes('P3 自定义模板'),q('#p0-template-modal').textContent.slice(0,200));
    q('#p0-template-modal [data-p0-tpl-close]')?.click();
    W.localStorage.removeItem('me-p0-templates');

    const ws=makeDir('p3-refresh-'+Date.now());ws.addFile('refresh-target.md','# 刷新目标');
    await bindWorkspaceRoot(ws);
    runMenu('文件','refreshWorkspace');await settle();
    ok('P3 菜单长尾','刷新工作区后文件树含目标文件','treeRow(refresh-target.md)',!!treeRow('refresh-target.md'),qa('#file-tree .tree-row').map(x=>x.dataset.path).join('|'));
    eq('P3 菜单长尾','刷新工作区不改变当前文件名','p3-template-source.md','p3-template-source.md',S().filename);
    S().workspaceRoot=null;S().dirHandle=null;S().workspaceWritable=false;
    try{await A.refreshFileTree();}catch(e){}

    resetOne('p3-welcome.md','# 临时');
    runMenu('帮助','welcome');await settle();
    ok('P3 菜单长尾','欢迎文档加载到正文','welcome-doc class',D.body.classList.contains('welcome-doc'),D.body.className);
    ok('P3 菜单长尾','欢迎文档正文非空','md 长度 > 100',md().length>100,String(md().length));
    eq('P3 菜单长尾','欢迎文档文件名回到未命名','untitled.md','untitled.md',S().filename);
    A.setWelcomeDoc(false);
  });

  test('P3 菜单长尾','编辑与格式菜单：光标历史、文本转换、文字样式、格式增强与行内格式','编辑/格式菜单逐项点击',async()=>{
    resetOne('p3-nav.md','# 一\n\n甲\n\n乙');await sleep(250);
    await noteCursorAt(0);await noteCursorAt(1);await noteCursorAt(2);
    runMenu('编辑','navBack');await settle();
    eq('P3 菜单长尾','光标后退回到上一个块','index=1',1,activeBlockIndex());
    runMenu('编辑','navBack');await settle();
    eq('P3 菜单长尾','光标再次后退到最早块','index=0',0,activeBlockIndex());
    runMenu('编辑','navForward');await settle();
    eq('P3 菜单长尾','光标前进回到中间块','index=1',1,activeBlockIndex());

    const tx=async(cmd,input,expected)=>{
      resetOne('p3-tx-'+cmd+'.md','# 占位');
      const got=await applySourceCommand('格式',cmd,input);
      eq('P3 菜单长尾','文本转换：'+cmd,cmd,expected,got);
    };
    await tx('textUpper','hello World','HELLO WORLD');
    await tx('textLower','HELLO World','hello world');
    await tx('textTitle','hello world','Hello World');
    await tx('textFullWidth','ABC 123!','ＡＢＣ　１２３！');
    await tx('textHalfWidth','ＡＢＣ　１２３！','ABC 123!');
    await tx('textSortLines','b\na\nc','a\nb\nc');
    await tx('textUniqueLines','b\na\nb\nc\na','b\na\nc');
    await tx('textTrimEnds','a  \nb\t\nc','a\nb\nc');

    const sty=async(cmd,input,needle)=>{
      resetOne('p3-style-'+cmd+'.md','# 占位');
      const got=await applySourceCommand('格式',cmd,input);
      ok('P3 菜单长尾','文字样式：'+cmd,needle,got.includes(needle),got);
    };
    await sty('styleSuper','word','vertical-align:super');
    await sty('styleSub','word','vertical-align:sub');
    await sty('styleFontUp','word','font-size:1.1em');
    await sty('styleFontDown','word','font-size:0.9em');
    await sty('styleSpacingUp','word','letter-spacing:1pt');
    await sty('styleSpacingDown','word','letter-spacing:-1pt');
    resetOne('p3-style-clear.md','# 占位');
    await applySourceCommand('格式','styleSuper','word');
    ta.setSelectionRange(0,ta.value.length);
    runMenu('格式','styleClear');await settle();
    eq('P3 菜单长尾','文字样式：清除样式','word','word',ta.value);

    resetOne('p3-format.md','# 格式\n\n正文');await sleep(200);
    runMenu('格式','formatEnhance');await settle();
    ok('P3 菜单长尾','格式增强菜单打开面板','#p1h-format-modal.show',q('#p1h-format-modal').classList.contains('show'));
    ok('P3 菜单长尾','格式增强显示当前换行符','#p1h-eol-current 含 当前',q('#p1h-eol-current').textContent.includes('当前'),q('#p1h-eol-current').textContent);
    clickEl(q('#p1h-format-modal [data-p1h="eol-crlf"]'));await settle();
    eq('P3 菜单长尾','格式增强转为 CRLF','State.eol','crlf',S().eol);
    clickEl(q('#p1h-format-modal [data-p1h="eol-lf"]'));await settle();
    eq('P3 菜单长尾','格式增强转回 LF','State.eol','lf',S().eol);
    q('#p1h-format-modal')?.classList.remove('show');

    resetOne('p3-underline.md','# 占位');
    eq('P3 菜单长尾','下划线菜单包装选区','<u>word</u>','<u>word</u>',await applySourceCommand('格式','underline','word'));
    resetOne('p3-strike.md','# 占位');
    eq('P3 菜单长尾','删除线菜单包装选区','~~word~~','~~word~~',await applySourceCommand('格式','strike','word'));
    resetOne('p3-inlinecode.md','# 占位');
    eq('P3 菜单长尾','行内代码菜单包装选区','`word`','`word`',await applySourceCommand('格式','inlineCode','word'));
    resetOne('p3-blank.md','# 占位');
    const blankOut=await applySourceCommand('格式','removeBlankLines','a\n\n\nb\n\n\n\nc');
    ok('P3 菜单长尾','移除空行压掉多余空行','含 a/b/c 且无三连换行',blankOut.includes('a')&&blankOut.includes('b')&&blankOut.includes('c')&&!blankOut.includes('\n\n\n'),JSON.stringify(blankOut));
  });

  test('P3 菜单长尾','段落与插入菜单：H1-H6、任务列表、增加缩进、解包与表格增强','段落/插入菜单逐项点击',async()=>{
    resetOne('p3-headings.md','标题');await sleep(150);
    for(let level=1;level<=6;level++){
      focusAt(0,0);
      runMenu('段落','h'+level);await settle();
      const b=vb()[0];
      eq('P3 菜单长尾','段落菜单设置 H'+level,'data-level',String(level),b&&b.dataset.level);
      ok('P3 菜单长尾','H'+level+' 写回 Markdown','以 '+('#'.repeat(level))+' 开头',!!b&&A.blockToMd(b).startsWith('#'.repeat(level)+' '),b&&A.blockToMd(b).slice(0,24));
    }

    resetOne('p3-task.md','任务项');focusAt(0,0);
    runMenu('段落','task');await settle();
    const taskBlock=vb()[0];
    ok('P3 菜单长尾','任务列表生成 task 区块','.md-block.task',!!taskBlock&&taskBlock.classList.contains('task'),taskBlock&&taskBlock.className);
    ok('P3 菜单长尾','任务列表写回未勾选源码','- [ ] 任务项',md().includes('- [ ] 任务项'),md().slice(0,80));

    resetOne('p3-indent.md','- 一');focusAt(0,0);
    runMenu('段落','indent');await settle();
    ok('P3 菜单长尾','增加缩进写出两空格','  - 一',md().includes('  - 一'),md().slice(0,80));

    resetOne('p3-unwrap.md','> 引用文本');focusAt(0,0);
    runMenu('段落','easyUnwrapBlock');await settle();
    ok('P3 菜单长尾','解包引用块去掉 >','不含 >',!md().trimStart().startsWith('>')&&md().includes('引用文本'),md().slice(0,100));

    resetOne('p3-table-enhance.md','| A | B |\n| --- | --- |\n| 2 | b |\n| 1 | a |');await sleep(250);
    const cell=tableCell(1,0);if(cell){cell.focus({preventScroll:true});A.setCaret(cell,0);S().activeBlock=q('#editor .table-block');}
    await settle();
    runMenu('插入','tableEnhance');await settle();
    ok('P3 菜单长尾','表格增强菜单打开弹窗','#p1b-table-modal.show',q('#p1b-table-modal').classList.contains('show'));
    ok('P3 菜单长尾','表格增强显示数据行','#p1b-table-status 含 2 行',q('#p1b-table-status').textContent.includes('2 行'),q('#p1b-table-status').textContent);
    const sortBtn=q('#p1b-table-modal [data-col="0"]');
    ok('P3 菜单长尾','表格增强提供 A 列排序按钮','[data-col="0"]',!!sortBtn);
    if(sortBtn){sortBtn.click();await settle();}
    const applyBtn=q('#p1b-table-apply');
    ok('P3 菜单长尾','表格增强提供应用按钮','#p1b-table-apply',!!applyBtn);
    if(applyBtn){applyBtn.click();await sleep(300);await settle();}
    const after=md();
    ok('P3 菜单长尾','表格增强按 A 列升序写回','1 行在 2 行之前',after.indexOf('| 1 | a |')>=0&&after.indexOf('| 1 | a |')<after.indexOf('| 2 | b |'),after.slice(0,180));
    q('#p1b-table-modal')?.classList.remove('show');
  });

  test('P3 菜单长尾','视图菜单：文件树/大纲、静态标记、全部折叠、列表折叠、书签、缩放与编号起始','视图菜单逐项点击',async()=>{
    resetOne('p3-sidebar.md','# 侧栏\n\n正文');
    runMenu('视图','showFiles');await settle();
    ok('P3 菜单长尾','显示文件树切到文件面板','#files-pane.active',q('#files-pane').classList.contains('active'));
    runMenu('视图','showOutline');await settle();
    ok('P3 菜单长尾','显示大纲切到大纲面板','#outline-pane.active',q('#outline-pane').classList.contains('active'));

    resetOne('p3-markers.md','# 标记\n\n**粗体**');await sleep(180);
    runMenu('视图','staticMarkers');await settle();
    ok('P3 菜单长尾','显示 Markdown 标记开启状态','State.view.staticMarkers',S().view&&S().view.staticMarkers===true,JSON.stringify(S().view));
    ok('P3 菜单长尾','显示 Markdown 标记应用 body class','body.me-show-markers',D.body.classList.contains('me-show-markers'),D.body.className);
    runMenu('视图','staticMarkers');await settle();
    ok('P3 菜单长尾','再次点击隐藏 Markdown 标记','无 me-show-markers',!D.body.classList.contains('me-show-markers'));

    resetOne('p3-collapse.md','![图](data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(300);
    runMenu('视图','collapseAll');await settle();
    ok('P3 菜单长尾','全部折叠收起图片','.p0-img-collapsed',qa('#editor .md-img.p0-img-collapsed').length>=1,String(qa('#editor .md-img.p0-img-collapsed').length));
    ok('P3 菜单长尾','全部折叠收起表格','.table-collapsed',qa('#editor .table-block.table-collapsed').length>=1,String(qa('#editor .table-block.table-collapsed').length));
    runMenu('视图','expandAll');await settle();
    ok('P3 菜单长尾','全部展开恢复图片','无 p0-img-collapsed',qa('#editor .md-img.p0-img-collapsed').length===0);
    ok('P3 菜单长尾','全部展开恢复表格','无 table-collapsed',qa('#editor .table-block.table-collapsed').length===0);

    resetOne('p3-list-collapse.md','- 父\n  - 子\n  - 孙');await sleep(250);
    runMenu('视图','collapseAllLists');await settle();
    const listBlock=q('#editor .md-block[data-type="list"]');
    ok('P3 菜单长尾','折叠全部列表写入列表状态','data-p1-list-collapsed=1',!!listBlock&&listBlock.dataset.p1ListCollapsed==='1',listBlock&&listBlock.dataset.p1ListCollapsed);
    ok('P3 菜单长尾','折叠全部列表隐藏子项','.p1-list-hidden',qa('#editor .md-block.p1-list-hidden').length>=1,String(qa('#editor .md-block.p1-list-hidden').length));
    runMenu('视图','expandAllLists');await settle();
    ok('P3 菜单长尾','展开全部列表清除状态','data-p1-list-collapsed 不存在',!!listBlock&&!listBlock.dataset.p1ListCollapsed,listBlock&&listBlock.dataset.p1ListCollapsed);

    resetOne('p3-bookmark-menu.md','# 一\n\n正文\n\n## 二\n\n内容');await sleep(250);
    focusAt(0,0);D.dispatchEvent(new W.Event('selectionchange'));await sleep(120);
    runMenu('视图','bookmarkToggle');await settle();
    eq('P3 菜单长尾','书签菜单添加第一个书签','.p1-bookmarked',1,qa('#editor .p1-bookmarked').length);
    focusAt(2,0);D.dispatchEvent(new W.Event('selectionchange'));await sleep(120);
    runMenu('视图','bookmarkToggle');await settle();
    eq('P3 菜单长尾','书签菜单添加第二个书签','.p1-bookmarked',2,qa('#editor .p1-bookmarked').length);
    runMenu('视图','bookmarkList');await settle();
    ok('P3 菜单长尾','书签菜单打开书签列表','#p1-bookmark-modal.show',q('#p1-bookmark-modal').classList.contains('show'));
    eq('P3 菜单长尾','书签列表显示两条','.p1-bookmark-row',2,qa('#p1-bookmark-list .p1-bookmark-row').length);
    runMenu('视图','bookmarkNext');await settle();
    eq('P3 菜单长尾','下一个书签跳到第一个','index=0',0,activeBlockIndex());
    runMenu('视图','bookmarkPrev');await settle();
    eq('P3 菜单长尾','上一个书签回绕到最后一个','index=2',2,activeBlockIndex());
    q('#p1-bookmark-modal')?.classList.remove('show');

    A.setZoom(1.3);await settle();
    runMenu('视图','zoomReset');await settle();
    eq('P3 菜单长尾','重置缩放回到 100%','State.zoom','1',String(S().zoom));
    eq('P3 菜单长尾','重置缩放更新状态栏','#st-zoom','100%',q('#st-zoom').textContent);
    resetOne('p3-heading-start.md','# 一\n\n## 二\n\n### 三');await sleep(180);
    for(const [cmd,level] of [['headingStart1',1],['headingStart3',3],['headingStart4',4]]){
      runMenu('视图',cmd);await settle();
      eq('P3 菜单长尾','编号起始 '+cmd+' 写入 State','startLevel',String(level),String(S().hn.startLevel));
      ok('P3 菜单长尾','编号起始 '+cmd+' 注入对应 CSS','counter(h'+level+')',q('#heading-number-style').textContent.includes('counter(h'+level+')'),q('#heading-number-style').textContent.slice(0,100));
    }
    runMenu('视图','headingNumber');await settle();
  });

  test('P3 稳定性','大文档与 22 标签：加载、末块编辑、撤销与 editorRoot LRU','3000 段大文档 + 22 标签',async()=>{
    const n=3000;const lines=[];
    for(let i=0;i<n;i++)lines.push('段落 '+i+' '+'x'.repeat(16));
    const large=lines.join('\n\n');
    const t0=performance.now();
    resetOne('p3-large.md',large);await settle();await sleep(250);
    const loadMs=Math.round(performance.now()-t0);
    const count=blocks().length;
    ok('P3 稳定性','3000 段文档加载为块列表','blocks >= 2900',count>=2900,String(count));
    ok('P3 稳定性','大文档加载耗时可控','< 45000ms',loadMs<45000,loadMs+'ms');
    ok('P3 稳定性','大文档序列化完整','长度接近原文',md().length>=large.length*0.95,md().length+'/'+large.length);
    const last=blocks()[blocks().length-1];
    if(last){A.focusBlock(last,0);S().activeBlock=last;await settle();typeText('X');await settle();}
    ok('P3 稳定性','末块输入不丢失','末尾块含 X',String(A.blockToMd(blocks()[blocks().length-1])).includes('X'),String(A.blockToMd(blocks()[blocks().length-1])).slice(-60));
    A.undo();await settle();
    ok('P3 稳定性','末块输入可撤销','末尾块不含 X',!String(A.blockToMd(blocks()[blocks().length-1])).includes('X'));

    resetOne('p3-tabs-0.md','# 标签 0\n\n内容 0');
    const first=A.listTabs()[0].id;
    for(let i=1;i<=21;i++){addSavedTab('p3-tabs-'+i+'.md','# 标签 '+i+'\n\n内容 '+i);await settle();}
    eq('P3 稳定性','创建 22 个标签','tabs=22',22,A.listTabs().length);
    ok('P3 稳定性','第 22 个标签为活动标签','filename=p3-tabs-21.md','p3-tabs-21.md'===S().filename,S().filename);
    const docs=A.DocStore.docs;
    ok('P3 稳定性','editorRoot 缓存不超过预算','root 数 <= 20',docs.filter(d=>d.editorRoot).length<=20,String(docs.filter(d=>d.editorRoot).length));
    ok('P3 稳定性','最早的标签根节点被 LRU 回收','first.editorRoot 为空',!docs.find(d=>d.id===first).editorRoot,'root='+!!docs.find(d=>d.id===first).editorRoot);
    await activateTab(first);
    ok('P3 稳定性','切回最早标签正文可恢复','含 内容 0',md().includes('内容 0'),md().slice(0,80));
    ok('P3 稳定性','切回后最新标签仍在','listTabs=22',A.listTabs().length===22,String(A.listTabs().length));
  });

  test('P3 稳定性','草稿配额降级、外部拖入 Markdown 与文件/工作区降级入口','localStorage 配额失败 + OS drop + picker 降级',async()=>{
    resetOne('p3-idb.md','# IDB\n\n初始');
    const idbDocId=A.DocStore.activeId;
    const savedSession=A.saveSession();
    const proto=W.Storage.prototype;const oldSet=proto.setItem;
    proto.setItem=function(){throw new W.DOMException('quota','QuotaExceededError');};
    try{
      A.loadMarkdown('# IDB\n\n需要兜底');S().dirty=true;A.saveDraftNow();await sleep(1500);
      const rec=await A.idbDraftGet(idbDocId);
      ok('P3 稳定性','localStorage 配额失败转存 IndexedDB','idb 草稿含 需要兜底',!!rec&&String(rec.md).includes('需要兜底'),JSON.stringify({doc:idbDocId,rec:rec&&String(rec.md).slice(0,60)}));
      ok('P3 稳定性','配额降级有可见提示','toast 含 本地数据库',qa('#toast-wrap .toast').some(x=>x.textContent.includes('本地数据库')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      ok('P3 稳定性','配额失败前已有会话可供恢复','saveSession 返回 tabs',!!savedSession&&!!savedSession.tabs,JSON.stringify(savedSession&&savedSession.tabs.length));
      const restored=A.restoreTabsFromSession();
      await waitFor(()=>md().includes('需要兜底'),6000);await settle();rebindEditor();
      ok('P3 稳定性','刷新会话时按 docId 恢复 IDB 新草稿','含 需要兜底',restored===true&&md().includes('需要兜底'),md().slice(0,100));
    }finally{
      proto.setItem=oldSet;await A.idbDraftClear();
    }

    resetOne('p3-drop-start.md','# 起点');
    const f=new W.File(['# 拖入\n\n拖入内容'],'p3-drop.md',{type:'text/markdown'});
    const dt=new W.DataTransfer();dt.items.add(f);
    q('#editor').dispatchEvent(new W.DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
    const dropped=await waitFor(()=>md().includes('拖入内容'),6000);await settle();rebindEditor();
    ok('P3 稳定性','外部拖入 Markdown 打开正文','含 拖入内容',dropped,md().slice(0,100));
    eq('P3 稳定性','外部拖入 Markdown 文件名','p3-drop.md','p3-drop.md',S().filename);

    resetOne('p3-picker-fallback.md','# 起点');
    const oldOpen=W.showOpenFilePicker;
    try{
      try{delete W.showOpenFilePicker;}catch(e){}
      const input=qa('input[type="file"]').find(x=>String(x.accept).includes('.md'));
      let clicked=0;const oldClick=W.HTMLInputElement.prototype.click;
      W.HTMLInputElement.prototype.click=function(){clicked++;};
      try{runMenu('文件','openFile');await settle();}
      finally{W.HTMLInputElement.prototype.click=oldClick;}
      ok('P3 稳定性','无 showOpenFilePicker 时回退隐藏 input','input accept 含 .md',!!input&&String(input.accept).includes('.md'),input&&input.accept);
      ok('P3 稳定性','无 showOpenFilePicker 时触发 input.click','clicked=1',clicked===1,String(clicked));
    }finally{
      if(oldOpen)W.showOpenFilePicker=oldOpen;else try{delete W.showOpenFilePicker;}catch(e){}
    }

    resetOne('p3-dir-fallback.md','# 起点');
    const oldDir=W.showDirectoryPicker;
    try{
      try{delete W.showDirectoryPicker;}catch(e){}
      clearToasts();runMenu('文件','open');await settle();
      ok('P3 稳定性','无 showDirectoryPicker 时提示改用打开文件','toast 含 打开文件',qa('#toast-wrap .toast').some(x=>x.textContent.includes('打开文件')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      if(oldDir)W.showDirectoryPicker=oldDir;else try{delete W.showDirectoryPicker;}catch(e){}
    }
  });

  test('P3 视觉排版','代码块长链接换行、行号对齐与中文加粗标签','长 URL 代码块 + **主题：**',async()=>{
    const longUrl='https://nebula-coder-maas.zte.com.cn/v1/chat/completions/very-long-endpoint-with-token-a1b2c3d4e5f6g7h8i9j0';
    load('**主题：** 周例会\n\n**时间：** 2026-12-11\n\n```bash\npython check_internal.py --base '+longUrl+' --model deepseek-v4-flash\nsecond line with another-long-token-abcdefghijklmnopqrstuvwxyz0123456789\nthird\n```');
    await settle();await sleep(350);

    const paras=qa('#editor .md-block[data-type="paragraph"]').filter(p=>p.textContent.trim());
    const visibleText=el=>{const c=el.cloneNode(true);qa('.md-marker',c).forEach(x=>x.remove());return c.textContent;};
    const markers=qa('#editor .md-block .md-marker');
    ok('P3 视觉排版','中文加粗标签渲染为 strong','strong >= 2',qa('#editor .md-block strong').length>=2,String(qa('#editor .md-block strong').length));
    ok('P3 视觉排版','中文加粗标签的标记默认不可见','marker 字号 0 或透明',markers.length>0&&markers.every(m=>{const cs=W.getComputedStyle(m);return parseFloat(cs.fontSize)===0||parseFloat(cs.opacity)===0;}),markers.map(m=>{const cs=W.getComputedStyle(m);return cs.fontSize+'/'+cs.opacity;}).join(','));
    ok('P3 视觉排版','中文加粗标签可见文本不含星号','移除 marker 后无 **',paras.length>=2&&!paras.slice(0,2).some(p=>visibleText(p).includes('**')),paras.slice(0,2).map(visibleText).join(' | '));
    ok('P3 视觉排版','中文加粗标签文本保持原样','主题：/时间：',paras[0]&&visibleText(paras[0]).includes('主题：')&&paras[1]&&visibleText(paras[1]).includes('时间：'),paras.slice(0,2).map(visibleText).join(' | '));

    const block=q('#editor .md-block[data-type="codeblock"]');
    ok('P3 视觉排版','代码块成功渲染','.md-block.codeblock',!!block,'codeblock 数='+qa('#editor .codeblock').length+' md='+mdTail().length+' 字符');
    const pre=block&&q('pre',block),code=block&&q('code',block);
    ok('P3 视觉排版','代码块默认横向滚动','code-nowrap',!!code&&code.classList.contains('code-nowrap'),'class='+(code?code.className:'无 code')+' scrollWidth='+(code?code.scrollWidth:'-'));
    ok('P3 视觉排版','代码块默认显示行号','show-ln',!!code&&code.classList.contains('show-ln'),'class='+(code?code.className:'-')+' 行号数='+qa('.ln-gutter span,.ln-gutter div',block||D).length);
    const gutter=block&&q('.ln-gutter',block);
    eq('P3 视觉排版','行号 gutter 数量等于逻辑行数','.ln-gutter span',3,gutter?qa('span',gutter).length:0);
    eq('P3 视觉排版','行号内容连续','1,2,3','1,2,3',gutter?qa('span',gutter).map(x=>x.textContent).join(','):'');

    const gutterLeft=gutter?gutter.getBoundingClientRect().left:0;
    if(pre)pre.scrollLeft=220;
    await settle();
    ok('P3 视觉排版','横向滚动时行号 gutter 固定','left 不变',!!gutter&&Math.abs(gutter.getBoundingClientRect().left-gutterLeft)<1,gutterLeft+' -> '+(gutter&&gutter.getBoundingClientRect().left));
    if(pre)pre.scrollLeft=0;

    const wrapBtn=block&&q('[data-p1c-code="wrap"]',block);
    ok('P3 视觉排版','代码块提供换行按钮','[data-p1c-code=wrap]',!!wrapBtn,'按钮数='+qa('[data-p1c-code=wrap]',block||D).length);
    clickEl(wrapBtn);await settle();await sleep(120);
    ok('P3 视觉排版','切换后进入自动换行','无 code-nowrap',!!code&&!code.classList.contains('code-nowrap'),'class='+(code?code.className:'-')+' scrollWidth='+(code?code.scrollWidth:'-'));
    ok('P3 视觉排版','换行模式移除固定 gutter','无 has-ln-gutter',!!block&&!block.classList.contains('has-ln-gutter'),'block.class='+(block?block.className:'-')+' gutter 数='+qa('.ln-gutter',block||D).length);
    ok('P3 视觉排版','长链接在编辑区内折行','scrollWidth <= clientWidth',!!pre&&pre.scrollWidth<=pre.clientWidth+2,pre&&(pre.scrollWidth+'/'+pre.clientWidth));

    const rects=qa('.ln',code).flatMap(ln=>{
      const range=D.createRange();range.selectNodeContents(ln);
      return Array.from(range.getClientRects()).filter(r=>r.height>2);
    });
    const byTop=new Map();
    for(const r of rects){const k=Math.round(r.top);if(!byTop.has(k))byTop.set(k,r.left);else byTop.set(k,Math.min(byTop.get(k),r.left));}
    const lineLefts=Array.from(byTop.values());
    const lnPad=code&&parseFloat(W.getComputedStyle(q('.ln',code)).paddingLeft)||0;
    const codeLeft=code?code.getBoundingClientRect().left:0;
    const aligned=lineLefts.length>0&&lineLefts.every(x=>Math.abs(x-(codeLeft+lnPad))<1.5);
    ok('P3 视觉排版','所有折行起点对齐行号右侧','tolerance < 1.5px',aligned,'pad='+lnPad+' lefts='+lineLefts.map(x=>x.toFixed(1)).join(','));
    eq('P3 视觉排版','换行后逻辑行号数量不变','.ln',3,qa('.ln',code).length);

    clickEl(wrapBtn);await settle();await sleep(120);
    ok('P3 视觉排版','切回横向滚动恢复 gutter','has-ln-gutter',!!block&&block.classList.contains('has-ln-gutter')&&!!q('.ln-gutter',block),'block.class='+(block?block.className:'-')+' gutter.left='+(q('.ln-gutter',block||D)?Math.round(q('.ln-gutter',block||D).getBoundingClientRect().left):'-'));
  });

  test('菜单结构','菜单信息架构：可点项上限、跨菜单去重、菜单内不滚动','文件/视图菜单逐项量化',async()=>{
    const menus=A.MENUS||[];
    eq('菜单结构','菜单数量','MENUS.length',7,menus.length);
    const actionable=items=>items.filter(it=>it!=='-').length;
    const limit=m=>m.label==='编辑'?14:12;
    const over=menus.filter(m=>actionable(m.items)>limit(m)).map(m=>m.label+':'+actionable(m.items)+'/'+limit(m));
    ok('菜单结构','每个菜单可点项不超过上限（编辑 14，其余 12）','逐菜单统计',over.length===0,over.join('|')||menus.map(m=>m.label+':'+actionable(m.items)).join(' '));
    const ids=[];
    const walk=items=>items.forEach(it=>{
      if(it==='-')return;
      if(typeof it==='string'){ids.push(it);return;}
      if(it.cmd)ids.push(it.cmd);
      if(it.sub&&Array.isArray(it.items))walk(it.items);
    });
    menus.forEach(m=>walk(m.items));
    const dup=[...new Set(ids.filter((id,i)=>ids.indexOf(id)!==i))];
    ok('菜单结构','同一命令只在一个菜单出现','全站命令去重',dup.length===0,dup.join(',')||('命令 '+ids.length+' 项，去重后 '+new Set(ids).size+' 项'));
    const fileRoot=menuRoot('文件');
    const fileDd=fileRoot.querySelector('.menu-dropdown');
    const rows=dd=>dd.querySelectorAll(':scope > .mi, :scope > .mi-sep').length;
    ok('菜单结构','文件菜单顶层行数不超过 16 行','含分隔线的顶层行数',rows(fileDd)<=16,'rows='+rows(fileDd)+' height='+fileDd.scrollHeight+'px');
    closeUI();
    const viewRoot=menuRoot('视图');
    const viewDd=viewRoot.querySelector('.menu-dropdown');
    ok('菜单结构','视图菜单顶层行数不超过 16 行','含分隔线的顶层行数',rows(viewDd)<=16,'rows='+rows(viewDd)+' height='+viewDd.scrollHeight+'px');
    closeUI();
  });

  test('菜单键盘','方向键在顶层菜单内移动、Esc 关闭并回焦','文件菜单 → ↓ / End / Home / Esc',async()=>{
    closeUI();
    const root=qa('.menu-root').find(r=>r.querySelector('.menu-trigger').textContent==='文件');
    const trig=root.querySelector('.menu-trigger'),dd=root.querySelector('.menu-dropdown');
    const items=[...dd.children].filter(x=>x.classList.contains('mi'));
    trig.focus();
    keydown(trig,'ArrowDown');await settle();
    ok('菜单键盘','↓ 打开菜单','root.open',root.classList.contains('open'),root.className);
    eq('菜单键盘','打开后 aria-expanded','↓ 打开菜单后读属性','true',trig.getAttribute('aria-expanded'));
    ok('菜单键盘','焦点落在第一项','activeElement=第一项',D.activeElement===items[0],(D.activeElement&&D.activeElement.textContent||'').slice(0,20));
    keydown(D.activeElement,'End');await settle();
    ok('菜单键盘','End 跳到末项','activeElement=末项',D.activeElement===items[items.length-1],(D.activeElement&&D.activeElement.textContent||'').slice(0,20));
    keydown(D.activeElement,'Home');await settle();
    ok('菜单键盘','Home 回到首项','activeElement=首项',D.activeElement===items[0],(D.activeElement&&D.activeElement.textContent||'').slice(0,20));
    keydown(D.activeElement,'ArrowDown');await settle();
    ok('菜单键盘','↓ 前移一项','activeElement=第二项',D.activeElement===items[1],(D.activeElement&&D.activeElement.textContent||'').slice(0,20));
    keydown(D.activeElement,'Escape');await settle();
    ok('菜单键盘','Esc 关闭菜单','root 无 open',!root.classList.contains('open'),root.className);
    ok('菜单键盘','Esc 后焦点回到触发器','activeElement=trigger',D.activeElement===trig,(D.activeElement&&D.activeElement.tagName)||'-');
  });

  test('菜单键盘','子菜单 → 展开、↓ 移动、← 收起回焦','视图 → 阅读 → → / ↓ / ←',async()=>{
    const root=menuRoot('视图');
    const sub=qa('.mi-sub',root).find(x=>x.textContent.includes('阅读'));
    if(!sub)throw new Error('阅读子菜单不存在');
    sub.focus();
    keydown(sub,'ArrowRight');await settle();
    const panel=sub.querySelector('.mi-sub-panel');
    const btns=[...panel.children].filter(x=>x.classList.contains('mi')&&!x.disabled);
    ok('菜单键盘','→ 展开子菜单','sub.open',sub.classList.contains('open'),sub.className);
    ok('菜单键盘','展开后焦点进入首项','activeElement=首项',D.activeElement===btns[0],(D.activeElement&&D.activeElement.textContent||'').slice(0,20));
    keydown(D.activeElement,'ArrowDown');await settle();
    ok('菜单键盘','↓ 在子菜单内移动','activeElement=第二项',D.activeElement===btns[1],(D.activeElement&&D.activeElement.textContent||'').slice(0,20));
    keydown(D.activeElement,'ArrowLeft');await settle();
    ok('菜单键盘','← 收起子菜单','sub 无 open',!sub.classList.contains('open'),sub.className);
    ok('菜单键盘','← 后焦点回到父项','activeElement=sub',D.activeElement===sub,(D.activeElement&&D.activeElement.tagName)||'-');
    closeUI();
  });

  test('菜单键盘','菜单语义：role=menuitem / aria-checked / aria-controls','视图菜单 DOM',async()=>{
    const root=menuRoot('视图');
    const trig=root.querySelector('.menu-trigger'),dd=root.querySelector('.menu-dropdown');
    eq('菜单键盘','dropdown 声明 role','读 dropdown 属性','menu',dd.getAttribute('role'));
    eq('菜单键盘','触发器 aria-controls 指向下拉','读触发器属性',dd.id,trig.getAttribute('aria-controls'));
    eq('菜单键盘','下拉 aria-labelledby 指回触发器','读 dropdown 属性',trig.id,dd.getAttribute('aria-labelledby'));
    const top=[...dd.children].filter(x=>x.classList.contains('mi'));
    ok('菜单键盘','顶层项均为 menuitem','逐个校验',top.length>0&&top.every(x=>x.getAttribute('role')==='menuitem'),top.length+' 项，缺 role '+top.filter(x=>x.getAttribute('role')!=='menuitem').length);
    const ro=dd.querySelector('[data-cmd="readOnly"]');
    A.State.view.readOnly=false;A.refreshMenuChecks();
    eq('菜单键盘','只读项 aria-checked（关闭态）','readOnly=false 后刷新','false',ro&&ro.getAttribute('aria-checked'));
    A.State.view.readOnly=true;A.refreshMenuChecks();
    eq('菜单键盘','只读项 aria-checked（开启态）','readOnly=true 后刷新','true',ro&&ro.getAttribute('aria-checked'));
    A.State.view.readOnly=false;A.refreshMenuChecks();
    closeUI();
  });

  test('右键菜单键盘','编辑器右键菜单：role/方向键/Esc 回焦/Enter 执行','Shift+F10 打开 → Home/End/↓ → Esc；选中 hello → Enter 执行加粗',async()=>{
    closeUI();load('hello world');await settle();
    const menu=q('#ctx-menu');
    eq('右键菜单键盘','菜单声明 role=menu','读 #ctx-menu 属性','menu',menu.getAttribute('role'));
    eq('右键菜单键盘','菜单有可读名称','aria-label','编辑器右键菜单',menu.getAttribute('aria-label'));
    const selectStr=str=>{const walker=D.createTreeWalker(editor,W.NodeFilter.SHOW_TEXT);let n;while(n=walker.nextNode()){const i=n.nodeValue.indexOf(str);if(i>=0){const r=D.createRange();r.setStart(n,i);r.setEnd(n,i+str.length);const s=W.getSelection();s.removeAllRanges();s.addRange(r);return true;}}return false;};
    ok('右键菜单键盘','选中 hello 文本','Range 选中 hello',selectStr('hello'),'selection='+String(W.getSelection()).slice(0,24));
    editor.focus();
    keydown(editor,'F10',{shiftKey:true});await settle();
    const items=qa('#ctx-menu button.mi');
    eq('右键菜单键盘','Shift+F10 打开右键菜单','#ctx-menu.show','true',String(menu.classList.contains('show')));
    eq('右键菜单键盘','所有项声明 role=menuitem','逐项统计',items.length+'/'+items.length,items.filter(x=>x.getAttribute('role')==='menuitem').length+'/'+items.length);
    eq('右键菜单键盘','分隔线声明 role=separator','separator 数=分隔线数',String(menu.querySelectorAll('.mi-sep').length),String(menu.querySelectorAll('[role="separator"]').length));
    eq('右键菜单键盘','打开后焦点落在首项','activeElement.dataset.cmd','bold',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'ArrowDown');await settle();
    eq('右键菜单键盘','↓ 移到下一项','activeElement.dataset.cmd','italic',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'End');await settle();
    eq('右键菜单键盘','End 跳到末项','activeElement=末项','true',String(D.activeElement===items[items.length-1]));
    keydown(D.activeElement,'Home');await settle();
    eq('右键菜单键盘','Home 回到首项','activeElement.dataset.cmd','bold',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'Enter');await settle();
    eq('右键菜单键盘','Enter 执行首项（加粗）','mdTail()','**hello** world',mdTail());
    eq('右键菜单键盘','执行后菜单关闭','#ctx-menu.show','false',String(menu.classList.contains('show')));
    eq('右键菜单键盘','执行后焦点回到编辑器','activeElement.id','editor',D.activeElement&&D.activeElement.id);
    // 鼠标右键打开同样把焦点送到首项；Esc 关闭并把焦点还给编辑器
    selectStr('world');editor.focus();
    editor.dispatchEvent(contextmenuEvent());await settle();
    eq('右键菜单键盘','鼠标右键打开也聚焦首项','activeElement.dataset.cmd','bold',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'Escape');await settle();
    eq('右键菜单键盘','Esc 关闭右键菜单','#ctx-menu.show','false',String(menu.classList.contains('show')));
    eq('右键菜单键盘','Esc 后焦点回到编辑器','activeElement.id','editor',D.activeElement&&D.activeElement.id);
    // ContextMenu 键等价于 Shift+F10；Tab 关闭菜单并回焦
    keydown(editor,'ContextMenu');await settle();
    eq('右键菜单键盘','ContextMenu 键打开菜单','#ctx-menu.show','true',String(menu.classList.contains('show')));
    keydown(D.activeElement,'Tab');await settle();
    eq('右键菜单键盘','Tab 关闭菜单','#ctx-menu.show','false',String(menu.classList.contains('show')));
    eq('右键菜单键盘','Tab 后焦点回到编辑器','activeElement.id','editor',D.activeElement&&D.activeElement.id);
  });

  test('选区工具栏键盘','选区浮动工具栏：role/Alt+F10/方向键/Esc','选中 hello → Alt+F10 → → / End / Home → Enter → Esc',async()=>{
    closeUI();load('hello world');await settle();
    const tb=q('#sel-toolbar');
    eq('选区工具栏键盘','工具栏声明 role=toolbar','读 #sel-toolbar 属性','toolbar',tb.getAttribute('role'));
    eq('选区工具栏键盘','工具栏有可读名称','aria-label','选区格式工具栏',tb.getAttribute('aria-label'));
    eq('选区工具栏键盘','工具栏声明快捷键 Alt+F10','aria-keyshortcuts','Alt+F10',tb.getAttribute('aria-keyshortcuts'));
    const selectStr=str=>{const walker=D.createTreeWalker(editor,W.NodeFilter.SHOW_TEXT);let n;while(n=walker.nextNode()){const i=n.nodeValue.indexOf(str);if(i>=0){const r=D.createRange();r.setStart(n,i);r.setEnd(n,i+str.length);const s=W.getSelection();s.removeAllRanges();s.addRange(r);return true;}}return false;};
    ok('选区工具栏键盘','选中 hello 文本','Range 选中 hello',selectStr('hello'),'selection='+String(W.getSelection()).slice(0,24));
    D.dispatchEvent(new W.Event('selectionchange'));await sleep(80);await settle();
    eq('选区工具栏键盘','选中文本后工具栏显示','#sel-toolbar.show','true',String(tb.classList.contains('show')));
    const btns=qa('#sel-toolbar .sel-btn');
    eq('选区工具栏键盘','8 个格式按钮','.sel-btn 数量','8',String(btns.length));
    eq('选区工具栏键盘','按钮均声明 type=button','逐项统计',btns.length+'/'+btns.length,btns.filter(b=>b.getAttribute('type')==='button').length+'/'+btns.length);
    eq('选区工具栏键盘','加粗按钮有可读名称（含快捷键）','aria-label','加粗（Ctrl+B）',(q('#sel-toolbar .sel-btn[data-cmd="bold"]')||{getAttribute:()=>''}).getAttribute('aria-label'));
    eq('选区工具栏键盘','分隔线声明 role=separator','separator 数','1',String(tb.querySelectorAll('[role="separator"]').length));
    editor.focus();
    keydown(editor,'F10',{altKey:true});await settle();
    eq('选区工具栏键盘','Alt+F10 聚焦首按钮','activeElement.dataset.cmd','bold',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'ArrowRight');await settle();
    eq('选区工具栏键盘','→ 移到下一按钮','activeElement.dataset.cmd','italic',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    const visBtns=btns.filter(b=>b.offsetParent!==null);
    keydown(D.activeElement,'End');await settle();
    eq('选区工具栏键盘','End 跳到末个可见按钮','activeElement.dataset.cmd',visBtns[visBtns.length-1].dataset.cmd,D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'Home');await settle();
    eq('选区工具栏键盘','Home 回到首按钮','activeElement.dataset.cmd','bold',D.activeElement&&D.activeElement.dataset?D.activeElement.dataset.cmd:'-');
    keydown(D.activeElement,'Enter');await settle();
    eq('选区工具栏键盘','Enter 执行加粗','mdTail()','**hello** world',mdTail());
    eq('选区工具栏键盘','执行后焦点回到编辑器','activeElement.id','editor',D.activeElement&&D.activeElement.id);
    // Esc 收起并回焦
    closeUI();load('hello world');await settle();
    ok('选区工具栏键盘','重新选中 hello 文本','Range 选中 hello',selectStr('hello'),'selection='+String(W.getSelection()).slice(0,24));
    D.dispatchEvent(new W.Event('selectionchange'));await sleep(80);await settle();
    eq('选区工具栏键盘','重新选中后工具栏再次显示','#sel-toolbar.show','true',String(tb.classList.contains('show')));
    editor.focus();keydown(editor,'F10',{altKey:true});await settle();
    keydown(D.activeElement,'Escape');await settle();
    eq('选区工具栏键盘','Esc 收起工具栏','#sel-toolbar.show','false',String(tb.classList.contains('show')));
    eq('选区工具栏键盘','Esc 后焦点回到编辑器','activeElement.id','editor',D.activeElement&&D.activeElement.id);
  });

  test('移动端菜单','390×844 下列宽菜单不产生内部滚动','iframe 缩到手机尺寸 → 文件 / 编辑 / 视图菜单',async()=>{
    const oldStyle=F.getAttribute('style')||'';
    F.style.width='390px';F.style.height='844px';
    await sleep(350);W.dispatchEvent(new W.Event('resize'));await settle();
    try{
      const measure=label=>{
        const root=qa('.menu-root').find(r=>r.querySelector('.menu-trigger').textContent===label);
        const trig=root.querySelector('.menu-trigger'),dd=root.querySelector('.menu-dropdown');
        trig.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true}));
        const res={scroll:dd.scrollHeight,client:dd.clientHeight,rows:dd.children.length,item:dd.querySelector('.mi')&&dd.querySelector('.mi').getBoundingClientRect().height,vh:W.innerHeight};
        trig.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true}));
        return res;
      };
      const file=measure('文件');
      ok('移动端菜单','390 宽下文件菜单无内部滚动','scroll <= client',file.scroll<=file.client+1,'scroll='+file.scroll+' client='+file.client+' vh='+file.vh+' rows='+file.rows);
      const edit=measure('编辑');
      ok('移动端菜单','390 宽下编辑菜单无内部滚动','scroll <= client',edit.scroll<=edit.client+1,'scroll='+edit.scroll+' client='+edit.client+' rows='+edit.rows);
      const view=measure('视图');
      ok('移动端菜单','390 宽下视图菜单无内部滚动','scroll <= client',view.scroll<=view.client+1,'scroll='+view.scroll+' client='+view.client+' rows='+view.rows);
      ok('移动端菜单','菜单项触控高度不小于 36px','首项高度',file.item>=36,'height='+file.item.toFixed(1)+'px');
    }finally{
      F.setAttribute('style',oldStyle);
      await sleep(350);W.dispatchEvent(new W.Event('resize'));await settle();
      closeUI();
    }
  });
  setJourneySuite('');
})();
