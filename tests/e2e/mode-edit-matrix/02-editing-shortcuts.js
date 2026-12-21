/* Auto-split from tests/mode-edit-matrix.test.html — suite: 02-editing-shortcuts */
(function(){
  setModeMatrixSuite('02-editing-shortcuts');

  // 6. 编辑动作后切换
  msg('编辑后切换','渲染输入 → 源码 → 渲染','输入后不丢内容与光标',async()=>{
    load('alpha');focusBlock(0,5);typeText('X');await settle();
    A.toggleSource();await settle();
    eq('编辑后切换','渲染输入后源码文本','含 X', 'alphaX', mdTail());
    eq('编辑后切换','渲染输入后源码光标','光标在插入后',6,ta.selectionStart);
    A.toggleSource();await settle();
    eq('编辑后切换','回渲染光标','块内偏移',6,A.getCaret(vb()[0]).s);
  });

  msg('编辑后切换','源码输入 → 渲染 → 源码','源码输入后不丢内容与光标',async()=>{
    load('alpha');A.toggleSource();await settle();
    taReplace(5,5,'X');await sleep(30);await settle();
    eq('编辑后切换','源码输入文本','含 X','alphaX',mdTail());
    A.toggleSource();await settle();
    eq('编辑后切换','源码输入回到渲染','含 X','alphaX',mdTail());
    eq('编辑后切换','源码输入回渲染光标','偏移 6',6,A.visibleCanonicalBookmark().start);
    A.toggleSource();await settle();
    eq('编辑后切换','源码输入再回源码光标','偏移 6',6,ta.selectionStart);
  });

  msg('编辑后切换','源码删除 → 渲染','删除一个字符后光标',async()=>{
    load('alphaX');A.toggleSource();await settle();
    taReplace(5,6,'');await sleep(30);await settle();
    A.toggleSource();await settle();
    eq('编辑后切换','源码删除回渲染','alpha','alpha',mdTail());
    eq('编辑后切换','源码删除回渲染光标','偏移 5',5,A.visibleCanonicalBookmark().start);
  });

  msg('编辑后切换','渲染格式 → 源码 → 渲染','加粗后源码标记与光标',async()=>{
    load('alpha beta');selectBlock(0,6,10);pressHotId('bold');await settle();
    eq('编辑后切换','渲染加粗文本','alpha **beta**','alpha **beta**',mdTail());
    A.toggleSource();await settle();
    eq('编辑后切换','渲染加粗后源码','标记保留','alpha **beta**',mdTail());
    eq('编辑后切换','渲染加粗后源码光标','光标在选区末端',12,ta.selectionEnd);
    A.toggleSource();await settle();
    eq('编辑后切换','加粗回渲染文本','标记保留','alpha **beta**',mdTail());
  });

  msg('编辑后切换','源码格式 → 渲染 → 源码','源码加粗后 DOM 与光标',async()=>{
    load('alpha beta');A.toggleSource();await settle();taSet(6,10);pressHotId('bold',ta);await settle();
    eq('编辑后切换','源码加粗文本','alpha **beta**','alpha **beta**',mdTail());
    A.toggleSource();await settle();
    eq('编辑后切换','源码加粗回渲染','alpha **beta**','alpha **beta**',mdTail());
    ok('编辑后切换','渲染 DOM 有 strong','源码加粗后',!!vb()[0].querySelector('strong'));
    A.toggleSource();await settle();
    eq('编辑后切换','源码加粗回源码选区','起点/终点',8,ta.selectionStart);
  });

  // 7. 快捷键执行：渲染格式
  msg('快捷键执行·渲染','行内格式六键','选中 beta → 快捷键',async()=>{
    const cases=ModeMatrixCases.inlineShortcutCases;
    for(const [id,label,want,cancelStart,cancelEnd] of cases){
      load('alpha beta');selectBlock(0,6,10);pressHotId(id);await settle();
      eq('快捷键执行·渲染',label+' 加格式','选中 beta',want,mdTail());
      selectVisible(0,'beta');pressHotId(id);await settle();
      eq('快捷键执行·渲染',label+' 取消格式','再次按键','alpha beta',mdTail());
    }
  });

  // 8. 快捷键执行：源码格式
  msg('快捷键执行·源码','行内格式六键','源码 textarea 选中 beta → 快捷键',async()=>{
    const cases=ModeMatrixCases.sourceInlineShortcutCases;
    for(const [id,label,want,cs,ce] of cases){
      load('alpha beta');A.toggleSource();await settle();taSet(6,10);pressHotId(id,ta);await settle();
      eq('快捷键执行·源码',label+' 加格式','选中 beta',want,mdTail());
      taSet(cs,ce);pressHotId(id,ta);await settle();
      eq('快捷键执行·源码',label+' 取消格式','再次按键','alpha beta',mdTail());
      A.toggleSource();await settle();
    }
  });

  // 9. 快捷键执行：段落块
  msg('快捷键执行·渲染','标题/段落/引用/列表','正文快捷键',async()=>{
    const cases=ModeMatrixCases.renderBlockShortcutCases;
    for(const [id,label,want] of cases){
      load('alpha');focusBlock(0,0);pressHotId(id);await settle();
      eq('快捷键执行·渲染',label,'普通段落',want,mdTail());
    }
    load('# alpha');focusBlock(0,0);pressHotId('text');await settle();
    eq('快捷键执行·渲染','Ctrl+0 正文','标题转正文','alpha',mdTail());
  });

  msg('快捷键执行·源码','标题/引用/列表','源码行首快捷键',async()=>{
    const cases=ModeMatrixCases.sourceBlockShortcutCases;
    for(const [id,label,want] of cases){
      load('alpha');A.toggleSource();await settle();taSet(0);
      pressHotId(id,ta);await settle();
      eq('快捷键执行·源码',label,'源码行首',want,mdTail());
      A.toggleSource();await settle();
    }
  });

  // 10. 视图/模式快捷键
  msg('快捷键执行·视图','源码/侧栏/专注/打字机/缩放/设置/查找','状态切换',async()=>{
    load('alpha');
    pressHotId('source');await settle();
    eq('快捷键执行·视图','Ctrl+/ 渲染→源码','Enter source',true,S().sourceMode);
    pressHotId('source',ta);await settle();
    eq('快捷键执行·视图','Ctrl+/ 源码→渲染','Leave source',false,S().sourceMode);

    const beforeSide=q('#sidebar').classList.contains('collapsed');
    pressHotId('sidebar');await settle();
    ok('快捷键执行·视图','Ctrl+Shift+L 侧栏切换','状态翻转',q('#sidebar').classList.contains('collapsed')!==beforeSide);
    pressHotId('sidebar');await settle();

    pressHotId('focus');await settle();
    ok('快捷键执行·视图','F8 专注模式','State/class',S().focusMode===true&&q('#app').classList.contains('focus-mode'));
    pressHotId('focus');await settle();

    pressHotId('typewriter');await settle();
    eq('快捷键执行·视图','F9 打字机模式','State.typewriter',true,S().typewriter);
    pressHotId('typewriter');await settle();

    const z0=S().zoom;
    pressHotId('zoomIn');await settle();ok('快捷键执行·视图','Ctrl+Shift+= 放大','zoom 增加',S().zoom>z0);
    pressHotId('zoomReset');await settle();eq('快捷键执行·视图','Ctrl+Shift+0 重置缩放','zoom=1',1,S().zoom);

    pressHotId('find');await settle();ok('快捷键执行·视图','Ctrl+F 查找','findbar 打开',q('#findbar').classList.contains('show'));
  });

  msg('快捷键执行·视图2','替换/命令面板/设置','弹窗类状态',async()=>{
    load('alpha alpha');
    pressHotId('replace');await settle();
    ok('快捷键执行·视图2','Ctrl+H 替换','findbar 打开且替换框可见',q('#findbar').classList.contains('show')&&!!q('#find-rep'));
    pressHotId('palette');await settle();
    ok('快捷键执行·视图2','Ctrl+Shift+P 命令面板','cmdk 打开',q('#cmdk').classList.contains('show'));
    pressHotId('settings');await settle();
    ok('快捷键执行·视图2','Ctrl+, 设置','settings 打开',q('#settings-modal').classList.contains('show'));
    q('#settings-modal').classList.remove('show');
  });

  // 11. 撤销/重做跨模式
  msg('撤销重做','渲染编辑→源码→撤销/重做','两模式内容与光标',async()=>{
    load('alpha');focusBlock(0,5);typeText('X');await settle();
    pressHotId('undo');await settle();
    eq('撤销重做','渲染撤销','alpha','alpha',mdTail());
    pressHotId('redo');await settle();
    eq('撤销重做','渲染重做','alphaX','alphaX',mdTail());
    A.toggleSource();await settle();
    pressHotId('undo',ta);await settle();
    eq('撤销重做','源码撤销','alpha','alpha',mdTail());
    pressHotId('redo',ta);await settle();
    eq('撤销重做','源码重做','alphaX','alphaX',mdTail());
  });
  setModeMatrixSuite('');
})();
