/* Auto-split from tests/user-journey.test.html — suite: 05-search-view-tools */
(function(){
  setJourneySuite('05-search-view-tools');

  test('搜索入口','Ctrl+P 快速打开文件并回车打开','编辑器聚焦 → Ctrl+P → 输入 → Enter',async()=>{
    resetOne('search-before.md','# Before');
    const root=await setupSearchWorkspace();
    try{
      editor.focus();
      keydown(editor,'p',{ctrlKey:true});await sleep(160);await settle();
      ok('搜索入口','Ctrl+P 打开快速打开','#file-search.show',q('#file-search').classList.contains('show'),'class='+q('#file-search').className+' 结果数='+qa('#file-search-list li').length);
      eq('搜索入口','默认按文件名搜索','quick aria-pressed','true',q('#file-search-scope-quick').getAttribute('aria-pressed'));
      ok('搜索入口','文件名占位提示','placeholder 含 文件名',q('#file-search-input').placeholder.includes('文件名'),q('#file-search-input').placeholder);
      setSearchInput('beta');await sleep(240);await settle();
      ok('搜索入口','文件名搜索命中 beta.md','结果含 beta.md',searchPaths().some(p=>p.includes('beta.md')),searchPaths().join('|'));
      ok('搜索入口','文件名命中高亮','mark',!!q('#file-search-list .fs-path mark'),'mark 数='+qa('#file-search-list .fs-path mark').length+' 首项='+String(q('#file-search-list .fs-path')?.textContent||'').slice(0,40));
      keydown(q('#file-search-input'),'Enter');await sleep(700);await settle();
      ok('搜索入口','Enter 打开结果并关闭面板','#file-search 关闭',!q('#file-search').classList.contains('show'),'class='+q('#file-search').className+' 当前文件='+S().filename);
      eq('搜索入口','打开结果的文件名','beta.md','beta.md',S().filename);
      ok('搜索入口','打开结果加载正文','正文含 beta',md().includes('beta'),md().slice(0,80));
    }finally{await teardownSearchWorkspace();}
  });

  test('搜索入口','Ctrl+Shift+F 全局内容搜索','编辑器聚焦 → Ctrl+Shift+F → 多关键词',async()=>{
    resetOne('search-global.md','# Before');
    const root=await setupSearchWorkspace();
    try{
      editor.focus();
      keydown(editor,'F',{ctrlKey:true,shiftKey:true});await sleep(160);await settle();
      ok('搜索入口','Ctrl+Shift+F 打开内容搜索','#file-search.show',q('#file-search').classList.contains('show'),'class='+q('#file-search').className+' 命中数='+qa('#file-search-list li').length);
      eq('搜索入口','默认按内容搜索','global aria-pressed','true',q('#file-search-scope-global').getAttribute('aria-pressed'));
      ok('搜索入口','内容占位提示','placeholder 含 内容',q('#file-search-input').placeholder.includes('内容'),q('#file-search-input').placeholder);
      setSearchInput('alpha beta');await sleep(600);await settle();
      eq('搜索入口','AND 语义命中三个文件','结果数','3',String(searchPaths().length));
      ok('搜索入口','内容搜索显示预览高亮','preview mark',!!q('#file-search-list .fs-preview mark'),'preview mark 数='+qa('#file-search-list .fs-preview mark').length);
      setSearchInput('alpha missing');await sleep(600);await settle();
      eq('搜索入口','缺一个关键词不命中','结果数','0',String(searchPaths().length));
      ok('搜索入口','无结果提示','cmdk-empty',q('#file-search-list .cmdk-empty')?.textContent.includes('0 个文件')||q('#file-search-list .cmdk-empty')?.textContent.includes('没有'),q('#file-search-list').textContent.slice(0,80));
    }finally{await teardownSearchWorkspace();}
  });

  test('搜索入口','搜索 scope/大小写/键盘上下选择','scope + Aa + ArrowDown/Up',async()=>{
    resetOne('search-scope.md','# Before');
    const root=await setupSearchWorkspace();
    try{
      A.openWorkspaceSearch('quick');await sleep(160);await settle();
      setSearchInput('alpha');await sleep(260);await settle();
      const all=searchPaths().length;
      ok('搜索入口','快速打开命中多个 Alpha','>=2',all>=2,String(all));
      q('#file-search-scope-global').click();await sleep(500);await settle();
      eq('搜索入口','切换到内容搜索','global aria-pressed','true',q('#file-search-scope-global').getAttribute('aria-pressed'));
      ok('搜索入口','内容搜索出现预览','preview',!!q('#file-search-list .fs-preview'),'预览条数='+qa('#file-search-list .fs-preview').length);
      setSearchInput('Alpha');await sleep(500);await settle();
      const insensitive=searchPaths().length;
      q('#file-search-case').click();await sleep(500);await settle();
      eq('搜索入口','区分大小写后只保留精确大小写','结果数','1',String(searchPaths().length));
      ok('搜索入口','区分大小写排除 docs/Alpha.md','路径不含 docs/Alpha.md',!searchPaths().some(p=>p.includes('docs/Alpha.md')),searchPaths().join('|'));
      q('#file-search-case').click();await sleep(500);await settle();
      ok('搜索入口','取消区分大小写恢复','结果数 >=2',searchPaths().length>=2,`${insensitive}->${searchPaths().length}`);
      q('#file-search-scope-quick').click();await sleep(500);await settle();
      eq('搜索入口','切回文件名搜索','quick aria-pressed','true',q('#file-search-scope-quick').getAttribute('aria-pressed'));
      const results=qa('#file-search-list .fs-result');
      ok('搜索入口','搜索结果有首项 active','active',!!results[0]?.classList.contains('active'),'结果数='+results.length+' active 数='+qa('#file-search-list li.active').length);
      if(results.length>1){
        keydown(q('#file-search-input'),'ArrowDown');await settle();
        eq('搜索入口','ArrowDown 移动选中项','activeIndex','1',String(qa('#file-search-list .fs-result').findIndex(x=>x.classList.contains('active'))));
        keydown(q('#file-search-input'),'ArrowUp');await settle();
        eq('搜索入口','ArrowUp 回到首项','activeIndex','0',String(qa('#file-search-list .fs-result').findIndex(x=>x.classList.contains('active'))));
      }
    }finally{await teardownSearchWorkspace();}
  });

  test('搜索入口','无工作区提示与 Escape 关闭','无 workspace → Ctrl+P / Esc',async()=>{
    resetOne('search-none.md','# Before');
    S().workspaceRoot=null;S().workspaceFiles=[];
    editor.focus();
    keydown(editor,'p',{ctrlKey:true});await sleep(120);await settle();
    ok('搜索入口','无工作区不打开搜索面板','#file-search 关闭',!q('#file-search').classList.contains('show'),'class='+q('#file-search').className+' toast='+qa('#toast-wrap .toast').length);
    ok('搜索入口','无工作区提示','toast 含 请先打开工作区',qa('#toast-wrap .toast').some(x=>x.textContent.includes('请先打开工作区')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    await setupSearchWorkspace();
    A.openWorkspaceSearch('quick');await sleep(160);await settle();
    ok('搜索入口','有工作区可打开搜索','#file-search.show',q('#file-search').classList.contains('show'),'class='+q('#file-search').className);
    q('#file-search-input').dispatchEvent(new W.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await settle();
    ok('搜索入口','Escape 关闭搜索','#file-search 关闭',!q('#file-search').classList.contains('show'),'class='+q('#file-search').className);
    await teardownSearchWorkspace();
  });

  test('版本与备份','创建快照、预览并恢复旧版本','版本历史 → 预览 → 恢复',async()=>{
    const name='flow-version-'+Date.now()+'.md';
    resetOne(name,'# V1\n\n旧内容');
    const snap=await A.snapshotVersion('流程测试快照','# V1\n\n旧内容');
    ok('版本与备份','创建快照成功','snapshotVersion',!!(snap&&snap.ok&&!snap.skipped),JSON.stringify(snap));
    A.loadMarkdown('# V2\n\n新内容');A.markSaved(A.serialize());S().filename=name;
    await A.openVersionHistory();await sleep(500);await settle();
    ok('版本与备份','版本历史面板打开','#version-modal',q('#version-modal').classList.contains('show'));
    const row=qa('#version-list .version-item').find(x=>x.textContent.includes('流程测试快照'));
    ok('版本与备份','列表包含新建快照','快照标签',!!row,qa('#version-list .version-item').map(x=>x.textContent).join('|'));
    if(row){
      await A.previewVersion(row.dataset.id);await settle();
      ok('版本与备份','预览显示旧版本内容','预览包含 V1',q('#version-preview').textContent.includes('V1'),q('#version-preview').textContent);
      W.confirm=()=>true;
      const restored=await A.restoreVersion(row.dataset.id);await sleep(300);await settle();
      ok('版本与备份','恢复版本返回成功','restoreVersion=true',restored===true,String(restored));
      ok('版本与备份','恢复后正文回到旧版本','正文包含旧内容',md().includes('旧内容'),md());
      ok('版本与备份','恢复后关闭版本面板','modal 隐藏',!q('#version-modal').classList.contains('show'));
    }
    A.closeVersionHistory();
  });

  test('版本与备份','导出本地备份包含标签与草稿','文件 → 导出本地备份',async()=>{
    resetOne('backup.md','# 备份\n\n正文');
    const oldCreate=W.URL.createObjectURL,oldRevoke=W.URL.revokeObjectURL;
    const oldClick=W.HTMLAnchorElement.prototype.click;
    let blob=null;
    W.URL.createObjectURL=b=>{blob=b;return 'blob:flow-backup';};
    W.URL.revokeObjectURL=()=>{};
    W.HTMLAnchorElement.prototype.click=function(){};
    try{
      runMenu('文件','backupExport');await sleep(1000);await settle();
      ok('版本与备份','备份导出已触发','生成 Blob',!!blob);
      const payload=blob?JSON.parse(await blob.text()):null;
      eq('版本与备份','备份 schema 正确','markeditor-backup','markeditor-backup',payload&&payload.schema);
      ok('版本与备份','备份包含会话标签','session.tabs 非空',!!(payload&&payload.session&&Array.isArray(payload.session.tabs)&&payload.session.tabs.length),JSON.stringify(payload&&payload.session).slice(0,160));
      ok('版本与备份','备份包含正文草稿','drafts 非空',!!(payload&&payload.drafts&&Object.keys(payload.drafts).length),JSON.stringify(payload&&payload.drafts).slice(0,160));
      ok('版本与备份','导出后提示成功','toast 包含已导出备份',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已导出备份')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    }finally{
      W.URL.createObjectURL=oldCreate;W.URL.revokeObjectURL=oldRevoke;W.HTMLAnchorElement.prototype.click=oldClick;
    }
  });

  test('版本与备份','导出包可再次导入并恢复正文','导出 → 再次导入',async()=>{
    resetOne('roundtrip-source.md','# 往返\n\n正文');
    const payload=await A.exportBackup();
    ok('版本与备份','导出返回完整备份对象','payload.schema=markeditor-backup',!!payload&&payload.schema==='markeditor-backup',payload&&payload.schema);
    resetOne('roundtrip-target.md','# Target');
    const beforeTabs=A.listTabs().length;
    const res=await A.importBackupText(JSON.stringify(payload),{skipConfirm:true,skipWorkspaceRestore:true});
    ok('版本与备份','导出的备份可再次导入','import ok=true',!!res&&res.ok===true,JSON.stringify(res&&res.stats));
    eq('版本与备份','再次导入新增标签','标签数+1',String(beforeTabs+1),String(A.listTabs().length));
    ok('版本与备份','再次导入恢复正文','正文含 往返',md().includes('往返'),md().slice(0,80));
    ok('版本与备份','再次导入完成提示','toast 含备份导入完成',qa('#toast-wrap .toast').some(x=>x.textContent.includes('备份导入完成')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
  });

  test('书签与折叠','添加块书签、列表、下一个与清空','块书签 → 书签列表 → 下一个 → 清空',async()=>{
    const name='flow-bookmark-'+Date.now()+'.md';
    resetOne(name,'# 一\n\n正文\n\n## 二\n\n内容');
    focusAt(0,0);
    ok('书签与折叠','添加第一个书签','toggleBookmark',A.toggleBookmark()===true);
    eq('书签与折叠','第一个书签已标记','.p1-bookmarked 数量',1,qa('#editor .p1-bookmarked').length);
    focusAt(2,0);A.toggleBookmark();await settle();
    eq('书签与折叠','添加第二个书签','.p1-bookmarked 数量',2,qa('#editor .p1-bookmarked').length);
    A.openBookmarkList();await settle();
    ok('书签与折叠','书签列表面板打开','#p1-bookmark-modal',q('#p1-bookmark-modal').classList.contains('show'));
    eq('书签与折叠','书签列表显示两行','.p1-bookmark-row',2,qa('#p1-bookmark-list .p1-bookmark-row').length);
    qa('#toast-wrap .toast').forEach(x=>x.remove());
    ok('书签与折叠','下一个书签可跳转','nextBookmark',A.nextBookmark(1)===true);
    ok('书签与折叠','跳转后提示书签','toast 包含书签',qa('#toast-wrap .toast').some(x=>x.textContent.includes('书签')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    W.confirm=()=>true;A.clearBookmarks();await settle();
    eq('书签与折叠','清空书签标记','.p1-bookmarked 数量',0,qa('#editor .p1-bookmarked').length);
    const modal=q('#p1-bookmark-modal');if(modal)modal.classList.remove('show');
  });

  test('书签与折叠','标题折叠与全部展开','点击 heading-fold → expandAllFolds',async()=>{
    resetOne('fold.md','# 一\n\n正文\n\n## 二\n\n内容');await sleep(300);
    const heading=qa('#editor .md-block[data-type="heading"]')[0];
    const btn=heading&&heading.querySelector('.heading-fold');
    ok('书签与折叠','标题折叠按钮存在','.heading-fold',!!btn);
    if(btn){
      clickEl(btn);await settle();
      ok('书签与折叠','点击后出现折叠隐藏块','.fold-hidden',qa('#editor .md-block.fold-hidden').length>=1,String(qa('#editor .md-block.fold-hidden').length));
      clickEl(btn);await settle();
      eq('书签与折叠','再次点击展开','.fold-hidden',0,qa('#editor .md-block.fold-hidden').length);
      A.expandAllFolds();await settle();
      eq('书签与折叠','全部展开保持无隐藏块','expandAllFolds',0,qa('#editor .md-block.fold-hidden').length);
    }
  });

  test('插入入口','菜单插入日期时间','插入 → 插入日期时间',async()=>{
    resetOne('insert-date.md','日期：');
    focusAt(0,3);
    const before=md();
    runMenu('插入','dateTime');await settle();
    const after=md();
    ok('插入入口','日期时间插入正文','正文长度增加',after.length>before.length,before.length+' -> '+after.length);
    ok('插入入口','日期时间包含四位年份','\d{4}',/\d{4}/.test(after),after.slice(0,80));
    ok('插入入口','日期时间保留原前缀','以 日期： 开头',after.trimStart().startsWith('日期：'),after.slice(0,80));
  });

  test('插入入口','菜单插入分割线与目录','插入 → 分割线 / 目录',async()=>{
    resetOne('insert-hr.md','第一段');
    focusAt(0,3);
    runMenu('插入','hr');await settle();
    ok('插入入口','分割线块已插入','.hr-block',!!q('#editor .hr-block'));
    ok('插入入口','正文包含分割线源码','---',md().includes('---'),md().slice(0,80));
    resetOne('insert-toc.md','# 第一章\n\n正文\n\n## 1.1\n\n内容');
    focusAt(1,0);
    runMenu('插入','toc');await sleep(300);await settle();
    ok('插入入口','目录块已插入','.toc-block',!!q('#editor .toc-block'));
    ok('插入入口','目录列出文档标题','.toc-list a >= 2',qa('#editor .toc-block .toc-list a').length>=2,String(qa('#editor .toc-block .toc-list a').length));
    ok('插入入口','正文包含目录源码','[TOC]',md().includes('[TOC]'),md().slice(0,80));
  });

  test('插入入口','菜单插入 Mermaid 图表','插入 → 流程图 / 图表',async()=>{
    resetOne('insert-mermaid-menu.md','正文');
    focusAt(0,2);
    runMenu('插入','mermaidblock');
    const ready=await waitFor(()=>!!q('#editor .mermaid-block'),5000);await settle();
    ok('插入入口','Mermaid 块已插入','.mermaid-block',ready);
    const block=q('#editor .mermaid-block');
    ok('插入入口','Mermaid 使用默认模板','dataset.code 含 flowchart',!!block&&String(block.dataset.code||'').includes('flowchart'),block&&block.dataset.code);
    ok('插入入口','正文包含 Mermaid 围栏','```mermaid',md().includes('```mermaid'),md().slice(0,100));
  });

  test('插入入口','菜单减少列表缩进','段落 → 减少缩进',async()=>{
    resetOne('insert-outdent.md','- 父项\n  - 子项\n    - 孙项');await sleep(250);
    ok('插入入口','初始子项有缩进','  - 子项',md().includes('  - 子项'),md().slice(0,120));
    focusAt(1,0);
    runMenu('段落','outdent');await settle();
    const after=md();
    ok('插入入口','减少缩进后子项顶格','\\n- 子项',/\n- 子项/.test(after),after.slice(0,120));
    ok('插入入口','减少缩进不丢孙项','含 孙项',after.includes('孙项'),after.slice(0,120));
  });

  test('视图与大纲','标题自动编号与起始级别','视图 → 标题自动编号 / 起始级别',async()=>{
    resetOne('heading-number.md','# 一\n\n## 1.1\n\n### 1.1.1');
    runMenu('视图','headingNumber');await settle();
    ok('视图与大纲','标题自动编号开启','State.hn.enabled',S().hn.enabled===true,String(S().hn.enabled));
    const style=()=>q('#heading-number-style');
    ok('视图与大纲','编号样式注入 h1 计数器','counter(h1)',!!style()&&style().textContent.includes('counter(h1)'),style()&&style().textContent.slice(0,100));
    ok('视图与大纲','状态栏显示编号 H1','#st-hn',q('#st-hn').style.display!=='none'&&q('#st-hn').textContent.includes('H1'),q('#st-hn').style.display+'|'+q('#st-hn').textContent);
    runMenu('视图','headingStart2');await settle();
    eq('视图与大纲','编号起始级别切换为 H2','State.hn.startLevel','2',String(S().hn.startLevel));
    ok('视图与大纲','编号样式切换到 h2','counter(h2)',!!style()&&style().textContent.includes('counter(h2)'),style()&&style().textContent.slice(0,120));
    ok('视图与大纲','状态栏显示编号 H2','#st-hn',q('#st-hn').textContent.includes('H2'),q('#st-hn').textContent);
    runMenu('视图','headingNumber');await settle();
    ok('视图与大纲','关闭编号清空样式','#heading-number-style 为空',!!style()&&style().textContent==='',style()&&style().textContent.slice(0,80));
  });

  test('视图与大纲','专注、打字机、只读、页宽、缩放、右侧大纲','视图菜单连续切换',async()=>{
    resetOne('view.md','# 视图\n\n正文');
    runMenu('视图','focus');await settle();
    ok('视图与大纲','专注模式开启','#app.focus-mode',q('#app').classList.contains('focus-mode'));
    runMenu('视图','focus');await settle();
    ok('视图与大纲','专注模式关闭','#app 不含 focus-mode',!q('#app').classList.contains('focus-mode'));
    runMenu('视图','typewriter');await settle();
    ok('视图与大纲','打字机模式开启','State.typewriter',S().typewriter===true,String(S().typewriter));
    runMenu('视图','typewriter');await settle();
    runMenu('视图','readOnly');await settle();
    ok('视图与大纲','只读状态已写入 State.view','readOnly=true',S().view&&S().view.readOnly===true,JSON.stringify(S().view));
    eq('视图与大纲','只读模式关闭编辑','contentEditable','false',editor.contentEditable);
    runMenu('视图','readOnly');await settle();
    eq('视图与大纲','退出只读恢复编辑','contentEditable','true',editor.contentEditable);
    runMenu('视图','pageWide');await settle();
    eq('视图与大纲','宽页模式设置 --paper-max','1100px','1100px',D.documentElement.style.getPropertyValue('--paper-max'));
    runMenu('视图','pageNarrow');await settle();
    eq('视图与大纲','窄页模式设置 --paper-max','680px','680px',D.documentElement.style.getPropertyValue('--paper-max'));
    runMenu('视图','pageFull');await settle();
    eq('视图与大纲','全屏页宽清除 --paper-max','none','none',D.documentElement.style.getPropertyValue('--paper-max'));
    runMenu('视图','pageStandard');await settle();
    eq('视图与大纲','标准页宽恢复 --paper-max','860px','860px',D.documentElement.style.getPropertyValue('--paper-max'));
    const beforeZoom=S().zoom;
    runMenu('视图','zoomIn');await settle();
    ok('视图与大纲','放大后 zoom 增加','zoom > before',S().zoom>beforeZoom,beforeZoom+' -> '+S().zoom);
    A.setZoom(1);await settle();
    runMenu('视图','zoomOut');await settle();
    eq('视图与大纲','缩小后 zoom 为 90%','zoom','90',String(Math.round(S().zoom*100)));
    A.setZoom(1);await settle();
    runMenu('视图','rightOutline');await settle();await sleep(160);
    ok('视图与大纲','右侧大纲显示','#right-outline.show',q('#right-outline').classList.contains('show'));
    ok('视图与大纲','右侧大纲包含标题项','.p0-ro-item',qa('#right-outline .p0-ro-item').length>=1,String(qa('#right-outline .p0-ro-item').length));
    runMenu('视图','rightOutline');await settle();
    const beforeSpell=S().spellcheck;
    runMenu('编辑','spellcheck');await settle();
    ok('视图与大纲','拼写检查切换生效','State.spellcheck 改变',S().spellcheck!==beforeSpell,String(beforeSpell)+' -> '+String(S().spellcheck));
    ok('视图与大纲','拼写检查同步到编辑器','editor.spellcheck 等于 State',editor.spellcheck===S().spellcheck,String(editor.spellcheck));
    runMenu('编辑','spellcheck');await settle();
  });

  test('检查与组件','Markdown 检查与全部修复','Markdown 检查 → 全部修复',async()=>{
    resetOne('lint.md','# A\n\n### C\n\n正文 \n\n[文本] (https://a.com)');await sleep(400);
    A.openMarkdownLint();await sleep(300);await settle();
    ok('检查与组件','Markdown 检查面板打开','#p1-lint-modal',q('#p1-lint-modal').classList.contains('show'));
    ok('检查与组件','检查列出可修复问题','.p1-lint-fix',qa('#p1-lint-list .p1-lint-fix').length>=2,String(qa('#p1-lint-list .p1-lint-fix').length));
    q('[data-p1-lint-fixall]').click();await sleep(500);await settle();
    ok('检查与组件','全部修复标题层级','### C -> ## C',md().includes('## C'),md());
    ok('检查与组件','全部修复链接空格','[文本](https://a.com)',md().includes('[文本](https://a.com)'),md());
    const close=q('[data-p1-lint-close]');if(close)close.click();
  });

  test('检查与组件','表格右键菜单与增强面板','表格右键 → 表格增强',async()=>{
    resetOne('table.md','| A | B |\n| --- | --- |\n| 1 | 2 |');await sleep(300);
    const cell=q('#editor table td');
    ok('检查与组件','表格已渲染','td 存在',!!cell);
    if(cell){
      cell.dispatchEvent(contextmenuEvent());await settle();
      ok('检查与组件','表格右键菜单打开','#p1b-table-ctx',q('#p1b-table-ctx').classList.contains('show'));
      ok('检查与组件','右键菜单包含增强项','[data-p1b-act="enhance"]',!!q('#p1b-table-ctx [data-p1b-act="enhance"]'));
      q('#p1b-table-ctx [data-p1b-act="enhance"]').click();await sleep(300);await settle();
      ok('检查与组件','表格增强面板打开','#p1b-table-modal',q('#p1b-table-modal').classList.contains('show'));
      A.closeTableEnhance();await settle();
      cell.dispatchEvent(contextmenuEvent());await settle();
      W.confirm=()=>true;
      q('#p1b-table-ctx [data-p1b-act="delete"]').click();await sleep(300);await settle();
      ok('检查与组件','右键删除表格生效','正文不再有 table-block',!q('#editor .table-block'));
    }
  });

  test('检查与组件','Mermaid 切换编辑并提交','Mermaid 操作栏 → 编辑 → Shift+Enter',async()=>{
    resetOne('mermaid.md','```mermaid\nflowchart LR\n  A-->B\n```');
    await sleep(1400);
    const block=q('#editor .mermaid-block');
    ok('检查与组件','Mermaid 图表已渲染','.mermaid-block',!!block);
    if(block){
      const toggle=block.querySelector('.mermaid-toggle');
      ok('检查与组件','Mermaid 操作栏存在','.mermaid-toggle',!!toggle);
      if(toggle){
        clickEl(toggle);await settle();
        const area=block.querySelector('.mermaid-edit');
        ok('检查与组件','Mermaid 编辑框可见','.mermaid-edit 非 hidden',!!area&&!area.hidden,String(area&&area.hidden));
        if(area){
          area.value='flowchart LR\n  A-->C';
          area.dispatchEvent(new W.KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}));
          await sleep(1400);await settle();
          const code=block.dataset.code||'';
          ok('检查与组件','Shift+Enter 提交 Mermaid 代码','dataset.code 包含 A-->C',code.includes('A-->C'),code);
          ok('检查与组件','提交后 SVG 重绘','.mermaid-svg svg',await waitFor(()=>!!q('#editor .mermaid-block .mermaid-svg svg'),12000));
        }
      }
    }
  });

  test('模板与打印','打开模板面板并应用模板','文件 → 模板 → 应用模板',async()=>{
    W.confirm=()=>true;A.openTemplateModal();await settle();
    ok('模板与打印','模板面板打开','#p0-template-modal',q('#p0-template-modal').classList.contains('show'));
    const cards=qa('#p0-template-modal .p0-tpl-card');
    ok('模板与打印','模板面板包含模板卡片','.p0-tpl-card',cards.length>=1,String(cards.length));
    const card=cards.find(x=>x.textContent.includes('会议记录'))||cards[1]||cards[0];
    if(card){
      card.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));await sleep(900);await settle();
      ok('模板与打印','应用模板后生成正文','正文非空',md().length>0,md().slice(0,80));
      ok('模板与打印','应用模板后关闭面板','modal 隐藏',!q('#p0-template-modal').classList.contains('show'));
    }
  });

  test('模板与打印','打印命令注入打印设置并调用打印','文件 → 打印',async()=>{
    resetOne('print.md','# 打印\n\n正文');
    let called=false;const oldPrint=W.print;W.print=()=>{called=true;};
    try{
      runMenu('文件','print');await settle();
      ok('模板与打印','文件菜单打印调用 window.print','window.print 被调用',called===true);
      ok('模板与打印','打印设置样式已注入','#temp-print-settings',!!q('#temp-print-settings'));
      const css=q('#temp-print-settings')?q('#temp-print-settings').textContent:'';
      ok('模板与打印','打印样式包含纸张设置','@page',css.includes('@page'),css.slice(0,80));
    }finally{
      W.print=oldPrint;q('#temp-print-settings')?.remove();
    }
  });

  test('系统入口','F11 触发全屏请求','编辑器 → F11',async()=>{
    resetOne('fullscreen.md','# 全屏');
    let calls=0;const el=D.documentElement,old=el.requestFullscreen,oldWebkit=el.webkitRequestFullscreen;
    try{
      el.requestFullscreen=function(){calls++;return Promise.resolve();};
      try{el.webkitRequestFullscreen=undefined;}catch(e){}
      editor.focus();
      keydown(editor,'F11');await sleep(120);await settle();
      ok('系统入口','F11 调用 requestFullscreen','calls=1',calls===1,String(calls));
    }finally{
      if(old)el.requestFullscreen=old;else try{delete el.requestFullscreen;}catch(e){}
      if(oldWebkit)el.webkitRequestFullscreen=oldWebkit;else try{delete el.webkitRequestFullscreen;}catch(e){}
    }
  });

  test('系统入口','无边框窗口调用 window.open','视图 → 无边框应用窗口',async()=>{
    let args=null;const old=W.open;
    W.open=(url,name,features)=>{args={url,name,features};return {};};
    try{
      runMenu('视图','appWindow');await sleep(120);await settle();
      ok('系统入口','无边框窗口已发起','window.open 被调用',!!args,JSON.stringify(args));
      eq('系统入口','无边框窗口名称','MarkEditorApp','MarkEditorApp',args&&args.name);
      ok('系统入口','无边框窗口尺寸','features 含 width=1280',!!args&&String(args.features).includes('width=1280'),args&&args.features);
    }finally{W.open=old;}
  });

  test('系统入口','安装引导与不支持时降级','帮助 → 安装为应用',async()=>{
    clearToasts();
    runMenu('帮助','installGuide');await settle();
    ok('系统入口','安装引导弹窗打开','#install-modal.show',q('#install-modal').classList.contains('show'));
    ok('系统入口','安装状态说明当前浏览器','#install-status',q('#install-status').textContent.includes('当前浏览器'),q('#install-status').textContent);
    ok('系统入口','无安装事件时一键安装隐藏','#install-native hidden',q('#install-native').hidden===true,String(q('#install-native').hidden));
    const installed=await A.promptInstall();await settle();
    eq('系统入口','无安装事件时安装返回 false','false','false',String(installed));
    ok('系统入口','无安装事件时提示手动安装','toast 含未提供自动安装入口',qa('#toast-wrap .toast').some(x=>x.textContent.includes('未提供自动安装入口')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    clickEl(q('#install-modal [data-close]'));await settle();
    ok('系统入口','关闭安装引导','modal 隐藏',!q('#install-modal').classList.contains('show'));
  });
  setJourneySuite('');
})();
