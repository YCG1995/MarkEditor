/* Auto-split from tests/user-journey.test.html — suite: 03-tabs */
(function(){
  setJourneySuite('03-tabs');

  test('多标签流程','标签右键关闭右侧/其他/全部','标签右键 → 关闭右侧 → 关闭其他 → 关闭全部',async()=>{
    resetOne('tab-0.md','# 0');
    for(let i=1;i<=3;i++)addSavedTab('tab-'+i+'.md','# '+i);
    await settle();
    eq('多标签流程','准备四个标签','新建 3 个标签',4,A.listTabs().length);
    qa('#tab-list .tab-item')[1].dispatchEvent(contextmenuEvent());
    await settle();
    ok('多标签流程','标签右键菜单打开','右键第 2 个标签',q('#tab-ctx-menu').classList.contains('show'));
    q('#tab-ctx-menu [data-act="close-right"]').click();await settle();
    eq('多标签流程','关闭右侧标签','close-right',2,A.listTabs().length);
    qa('#tab-list .tab-item')[0].dispatchEvent(contextmenuEvent());
    await settle();
    q('#tab-ctx-menu [data-act="close-others"]').click();await settle();
    eq('多标签流程','关闭其他标签','close-others',1,A.listTabs().length);
    addSavedTab('tab-x.md','# x');await settle();
    eq('多标签流程','重新准备两个标签','新建一个标签',2,A.listTabs().length);
    qa('#tab-list .tab-item')[0].dispatchEvent(contextmenuEvent());
    await settle();
    q('#tab-ctx-menu [data-act="close-all"]').click();await settle();
    eq('多标签流程','关闭全部标签后保留空白文档','close-all',1,A.listTabs().length);
    ok('多标签流程','关闭全部后为未命名文档','文件名以 untitled 开头',/^untitled/i.test(S().filename),S().filename);
    resetOne('flow.md','# flow');
  });

  test('多标签流程','Ctrl+T / Ctrl+W / Ctrl+S','标签快捷键与保存快捷键',async()=>{
    resetOne('shortcut.md','# 快捷键');
    const base=A.listTabs().length;
    keydown(editor,'t',{ctrlKey:true});await settle();rebindEditor();
    eq('多标签流程','Ctrl+T 新建标签','Ctrl+T',base+1,A.listTabs().length);
    keydown(editor,'w',{ctrlKey:true});await settle();rebindEditor();
    eq('多标签流程','Ctrl+W 关闭标签','Ctrl+W',base,A.listTabs().length);
    const target=makeFileHandle('shortcut-saved.md','');
    S().fileHandle=target.handle;S().filename='shortcut-saved.md';
    A.loadMarkdown('# 快捷键保存');A.markDirty();rebindEditor();
    keydown(editor,'s',{ctrlKey:true});await sleep(700);
    ok('多标签流程','Ctrl+S 写入句柄','Ctrl+S',target.state.text.includes('# 快捷键保存'),target.state.text);
    S().fileHandle=null;S().lastSavedMtime=0;
  });

  // 标签切换：鼠标、快捷键、键盘模型、关闭邻接、模式/光标/脏标记隔离
function tabSig(){
  const tabs=A.listTabs();
  return 'tabs='+tabs.length+' active='+A.DocStore.activeId+' ids='+tabs.map(t=>t.id).join(',');
}
  test('标签切换','点击标签切换内容与活动态','点击 B → A → B',async()=>{
    resetOne('switch-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-b.md','# B\n\nbeta');
    await activateTab(idA);
    clickTab(idB);await settle();
    eq('标签切换','点击 B 后活动标签','activeId',idB,A.DocStore.activeId);
    ok('标签切换','点击 B 后正文为 B','正文含 beta',mdTail().includes('beta'),mdTail());
    ok('标签切换','B 标签 active 类','.tab-item.active',tabItem(idB)?.classList.contains('active'),'active 数='+qa('.tab-item.active').length+' / '+tabSig());
    eq('标签切换','B aria-selected','aria-selected','true',tabItem(idB)?.getAttribute('aria-selected'));
    eq('标签切换','B tabIndex','tabIndex','0',String(tabItem(idB)?.tabIndex));
    clickTab(idA);await settle();
    ok('标签切换','点击 A 后正文为 A','正文含 alpha',mdTail().includes('alpha'),mdTail());
    eq('标签切换','A tabIndex 恢复','tabIndex','0',String(tabItem(idA)?.tabIndex));
    eq('标签切换','B tabIndex 变 -1','tabIndex','-1',String(tabItem(idB)?.tabIndex));
  });

  test('标签切换','编辑器内 Ctrl+Tab / Ctrl+Shift+Tab 循环','编辑器聚焦 → Ctrl+Tab → Ctrl+Shift+Tab',async()=>{
    resetOne('switch-key-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-key-b.md','# B\n\nbeta');
    const idC=addSavedTab('switch-key-c.md','# C\n\ngamma');
    await activateTab(idA);
    focusAt(0,0);
    keydown(editor,'Tab',{ctrlKey:true});await settle();rebindEditor();
    eq('标签切换','编辑器内 Ctrl+Tab 切到下一个','activeId',idB,A.DocStore.activeId);
    keydown(editor,'Tab',{ctrlKey:true,shiftKey:true});await settle();rebindEditor();
    eq('标签切换','编辑器内 Ctrl+Shift+Tab 切回上一个','activeId',idA,A.DocStore.activeId);
    keydown(editor,'Tab',{ctrlKey:true});await settle();rebindEditor();
    keydown(editor,'Tab',{ctrlKey:true});await settle();rebindEditor();
    eq('标签切换','Ctrl+Tab 可循环到第三个','activeId',idC,A.DocStore.activeId);
  });

  test('标签切换','源码模式内 Ctrl+Tab 切换','源码聚焦 → Ctrl+Tab',async()=>{
    resetOne('switch-source-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-source-b.md','# B\n\nbeta');
    await activateTab(idA);
    A.toggleSource();await settle();rebindEditor();
    ok('标签切换','A 进入源码模式','State.sourceMode',S().sourceMode===true,'sourceMode='+String(S().sourceMode)+' paper.source='+q('#paper').classList.contains('source'));
    ta.focus();
    keydown(ta,'Tab',{ctrlKey:true});await settle();rebindEditor();
    eq('标签切换','源码内 Ctrl+Tab 切到 B','activeId',idB,A.DocStore.activeId);
    ok('标签切换','B 为渲染模式','paper 无 source',!q('#paper').classList.contains('source'),'sourceMode='+String(S().sourceMode)+' '+tabSig());
  });

  test('标签切换','标签栏键盘模型：方向键/Home/End','聚焦标签 → 左右/Home/End',async()=>{
    resetOne('switch-nav-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-nav-b.md','# B\n\nbeta');
    const idC=addSavedTab('switch-nav-c.md','# C\n\ngamma');
    await activateTab(idA);
    let item=tabItem(idA);
    item.focus();keydown(item,'ArrowRight');await settle();
    eq('标签切换','ArrowRight 切到 B','activeId',idB,A.DocStore.activeId);
    item=tabItem(idB);keydown(item,'End');await settle();
    eq('标签切换','End 切到最后一个','activeId',idC,A.DocStore.activeId);
    item=tabItem(idC);keydown(item,'Home');await settle();
    eq('标签切换','Home 切到第一个','activeId',idA,A.DocStore.activeId);
    item=tabItem(idA);keydown(item,'ArrowLeft');await settle();
    eq('标签切换','ArrowLeft 循环到最后一个','activeId',idC,A.DocStore.activeId);
  });

  test('标签切换','Enter/Space 激活标签，Delete 关闭标签','聚焦非活动标签 → Enter/Space/Delete',async()=>{
    resetOne('switch-enter-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-enter-b.md','# B\n\nbeta');
    const idC=addSavedTab('switch-enter-c.md','# C\n\ngamma');
    await activateTab(idA);
    let item=tabItem(idB);item.focus();keydown(item,'Enter');await settle();
    eq('标签切换','Enter 激活 B','activeId',idB,A.DocStore.activeId);
    item=tabItem(idA);item.focus();keydown(item,' ');await settle();
    eq('标签切换','Space 激活 A','activeId',idA,A.DocStore.activeId);
    item=tabItem(idB);item.focus();keydown(item,'Delete');await settle();
    eq('标签切换','Delete 关闭 B','标签数',String(2),String(A.listTabs().length));
    ok('标签切换','Delete 后不再有 B','B 已移除',!A.listTabs().some(t=>t.id===idB),tabSig());
  });

  test('标签切换','关闭活动标签后选右邻居，末标签回退左邻居','关闭 B → 关闭 D',async()=>{
    resetOne('switch-close-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-close-b.md','# B\n\nbeta');
    const idC=addSavedTab('switch-close-c.md','# C\n\ngamma');
    const idD=addSavedTab('switch-close-d.md','# D\n\ndelta');
    await activateTab(idB);
    tabItem(idB).querySelector('.tab-close').click();await settle();
    eq('标签切换','关闭活动 B 选右邻居 C','activeId',idC,A.DocStore.activeId);
    await activateTab(idD);
    tabItem(idD).querySelector('.tab-close').click();await settle();
    eq('标签切换','关闭末标签 D 回退 C','activeId',idC,A.DocStore.activeId);
  });

  test('标签切换','鼠标中键关闭非活动标签不切换','中键点击 B',async()=>{
    resetOne('switch-middle-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-middle-b.md','# B\n\nbeta');
    const idC=addSavedTab('switch-middle-c.md','# C\n\ngamma');
    await activateTab(idA);
    const name=tabItem(idB).querySelector('.tab-name');
    name.dispatchEvent(new W.MouseEvent('auxclick',{bubbles:true,cancelable:true,button:1}));await settle();
    ok('标签切换','中键关闭 B','B 已移除',!A.listTabs().some(t=>t.id===idB),tabSig());
    eq('标签切换','中键关闭后仍停留 A','activeId',idA,A.DocStore.activeId);
    eq('标签切换','中键关闭后标签数','标签数',String(2),String(A.listTabs().length));
  });

  test('标签切换','各标签源码/渲染模式独立','A 源码 → 新建 B → 切回 A',async()=>{
    resetOne('switch-mode-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    A.toggleSource();await settle();rebindEditor();
    ok('标签切换','A 源码模式','source',S().sourceMode===true,'sourceMode='+String(S().sourceMode)+' paper.source='+q('#paper').classList.contains('source'));
    const idB=addSavedTab('switch-mode-b.md','# B\n\nbeta');
    ok('标签切换','新建 B 为渲染模式','paper 无 source',!q('#paper').classList.contains('source'),'sourceMode='+String(S().sourceMode)+' '+tabSig());
    await activateTab(idA);
    ok('标签切换','切回 A 仍为源码','paper.source',q('#paper').classList.contains('source'),'sourceMode='+String(S().sourceMode)+' '+tabSig());
    ok('标签切换','A 源码内容保留','textarea 含 alpha',String(ta.value).includes('alpha'),ta.value.slice(0,60));
    await activateTab(idB);
    ok('标签切换','再切 B 恢复渲染','paper 无 source',!q('#paper').classList.contains('source'),'sourceMode='+String(S().sourceMode)+' '+tabSig());
  });

  test('标签切换','各标签光标位置独立保留','A 光标 2 → B → A',async()=>{
    resetOne('switch-caret-a.md','alpha beta');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-caret-b.md','# B\n\nbeta');
    await activateTab(idA);
    focusAt(0,2);S().activeBlock=vb()[0];D.dispatchEvent(new W.Event('selectionchange'));await settle();
    eq('标签切换','A 光标初始为 2','caret',2,A.getCaret(A.activeBlock())?.s);
    await activateTab(idB);
    await activateTab(idA);
    await sleep(250);
    eq('标签切换','切回 A 光标仍为 2','caret',2,A.getCaret(A.activeBlock())?.s);
  });

  test('标签切换','脏标记随标签独立保留','A 编辑 → B → A',async()=>{
    resetOne('switch-dirty-a.md','alpha');
    const idA=A.listTabs()[0].id;
    const idB=addSavedTab('switch-dirty-b.md','beta');
    await activateTab(idA);
    focusAt(0,5);typeText('!');await settle();
    ok('标签切换','A 变脏','State.dirty',S().dirty===true,'dirty='+String(S().dirty)+' '+tabSig());
    ok('标签切换','A 标签显示脏标记','.tab-item.dirty',tabItem(idA)?.classList.contains('dirty'),'dirty 标签数='+qa('.tab-item.dirty').length+' '+tabSig());
    await activateTab(idB);
    ok('标签切换','B 不脏','B 无 dirty',!tabItem(idB)?.classList.contains('dirty'),'dirty 标签数='+qa('.tab-item.dirty').length);
    ok('标签切换','切到 B 后 A 仍显示脏','A dirty',tabItem(idA)?.classList.contains('dirty'),'dirty 标签数='+qa('.tab-item.dirty').length+' '+tabSig());
    await activateTab(idA);
    ok('标签切换','切回 A 保留未保存内容','含 alpha!',mdTail().includes('alpha!'),mdTail());
  });

  test('标签切换','多标签溢出时活动标签滚入可视区','18 标签 → 首/末切换',async()=>{
    resetOne('switch-scroll-0.md','# 0');
    for(let i=1;i<18;i++)addSavedTab('switch-scroll-'+i+'.md','# '+i);
    await settle();
    const ids=A.listTabs().map(t=>t.id);
    const list=q('#tab-list');
    await activateTab(ids[0]);await sleep(220);
    ok('标签切换','切到首标签横向滚动回起点','scrollLeft',list.scrollLeft<=2,String(list.scrollLeft));
    await activateTab(ids[ids.length-1]);await sleep(220);
    ok('标签切换','切到末标签后横向滚动','scrollLeft>0',list.scrollLeft>0,String(list.scrollLeft));
    const r=tabItem(ids[ids.length-1]).getBoundingClientRect(),lr=list.getBoundingClientRect();
    ok('标签切换','活动标签在列表可视范围内','边界',r.left>=lr.left-1&&r.right<=lr.right+1,`${r.left}-${r.right}/${lr.left}-${lr.right}`);
  });

  test('标签切换','新建标签按钮与连续切换','点击 + → A/B 快速切换',async()=>{
    resetOne('switch-new-a.md','# A\n\nalpha');
    const idA=A.listTabs()[0].id;
    const before=A.listTabs().length;
    q('#tab-new').click();await settle();rebindEditor();
    eq('标签切换','点击 + 新建一个标签','标签数',String(before+1),String(A.listTabs().length));
    ok('标签切换','新建标签为活动标签','active',A.listTabs().find(t=>t.active)?.id===A.DocStore.activeId,tabSig());
    const idB=A.listTabs()[1].id;
    await activateTab(idA);await activateTab(idB);await activateTab(idA);await activateTab(idB);await settle();
    eq('标签切换','连续切换最终落在 B','activeId',idB,A.DocStore.activeId);
    ok('标签切换','连续切换后编辑器仍可用','#editor .md-block',!!q('#editor .md-block'),'块数='+qa('#editor .md-block').length+' '+tabSig());
  });
  setJourneySuite('');
})();
