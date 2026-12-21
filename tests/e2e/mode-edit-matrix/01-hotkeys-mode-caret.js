/* Auto-split from tests/mode-edit-matrix.test.html — suite: 01-hotkeys-mode-caret */
(function(){
  setModeMatrixSuite('01-hotkeys-mode-caret');
  msg('快捷键映射','45 个快捷键逐项匹配','读取 Cmds._hot → matchHotkey',async()=>{
    const hots=A.Cmds.filter(c=>c._hot);
    ok('快捷键映射','快捷键数量','Cmds.filter(_hot)',hots.length>=40,'实际 '+hots.length+' 个');
    for(const c of hots){
      const matched=A.matchHotkey({key:c._hot.key,ctrlKey:!!c._hot.ctrl,altKey:!!c._hot.alt,shiftKey:!!c._hot.shift});
      eq('快捷键映射',(c.hot||'')+' '+c.title,'matchHotkey',c.id,matched&&matched.id);
    }
  });

  // 2. 模式切换文本一致性
  msg('模式切换','格式文本双向往返','渲染→源码→渲染',async()=>{
    const cases=ModeMatrixCases.modeSwitchCases;
    for(const [label,src] of cases){
      load(src);const before=md();const n=blocks().length;
      A.toggleSource();await settle();
      eq('模式切换',label+' 渲染→源码','切换后文本',before,md());
      eq('模式切换',label+' 渲染→源码（textarea）','切换后 textarea',encodeURIComponent(before),encodeURIComponent(ta.value));
      A.toggleSource();await settle();
      eq('模式切换',label+' 源码→渲染','切回文本',before,md());
      eq('模式切换',label+' 源码→渲染（块数）','切回块数',n,blocks().length);
    }
    // 图片使用源码占位符，不在正文里塞 base64
    const img='data:image/png;base64,'+'A'.repeat(2200);
    const src='pic ![alt]('+img+')';
    load(src);const before=md();
    A.toggleSource();await settle();
    assert('模式切换','图片 渲染→源码占位','图片源码使用 <image:0>',/<image:0>/.test(ta.value),ta.value.slice(0,80));
    eq('模式切换','图片源码可解码','decodeImages',before,md());
    A.toggleSource();await settle();
    eq('模式切换','图片切回渲染完整','base64 不丢失',before,md());
  });

  // 3. 渲染光标 → 源码
  msg('渲染光标→源码','段落/标题/列表/引用/代码块','焦点块内偏移 → 切源码 → 回渲染',async()=>{
    const cases=ModeMatrixCases.renderCaretCases;
    for(const [label,src,bi,off] of cases)await renderCaretCase(src,bi,off,label);
  });

  msg('渲染光标→源码','行内格式','在标记内部/边界处切源码',async()=>{
    const cases=ModeMatrixCases.renderInlineCaretCases;
    for(const [label,src,bi,off] of cases)await renderCaretCase(src,bi,off,label);
  });

  msg('中文标点兼容','**标签：**正文','全角冒号闭合粗体 + 紧跟正文；渲染/源码往返',async()=>{
    const src='**主题：**VSWe告警优化\n\n**时间：**2022-06-02 16:30-17:00\n\n**地点：**研二407-4';
    load(src);await settle();
    eq('中文标点兼容','加载后源码不被改写','原文',src,mdTail());
    eq('中文标点兼容','三行都渲染为 strong','strong 数量',3,qa('.block-content strong').length);
    eq('中文标点兼容','首个 strong 文本','主题：',('' + (qa('.block-content strong')[0]?.textContent||'')).replace(/\*/g,''),'主题：');
    A.toggleSource();await settle();
    eq('中文标点兼容','源码模式保留原写法','切源码',src,mdTail());
    A.toggleSource();await settle();
    eq('中文标点兼容','切回渲染仍为 strong','strong 数量',3,qa('.block-content strong').length);
    eq('中文标点兼容','往返后源码一致','原文',src,mdTail());
  });

  // 4. 源码光标 → 渲染
  msg('源码光标→渲染','段落/标题/列表/引用/代码/表格/公式/空行','源码偏移 → 切渲染 → 回源码',async()=>{
    const cases=ModeMatrixCases.sourceCaretCases;
    for(const [label,src,pos,want] of cases)await sourceCaretCase(src,pos,label,want);
  });

  msg('源码光标→渲染','行内格式内部/边界','源码偏移落在标记与文字之间',async()=>{
    const cases=ModeMatrixCases.sourceInlineCaretCases;
    for(const [label,src,pos] of cases)await sourceCaretCase(src,pos,label,pos);
  });

  // 5. 选区往返
  msg('选区往返','渲染/源码选区端点','选区起点终点同时校验',async()=>{
    await sourceRangeCase('alpha **bold** beta',7,15,'段落内跨格式选区');
    await sourceRangeCase('| Alpha | B |\n| --- | --- |\n| 1 | 2 |',2,7,'表格单元格多字符选区');
    await sourceRangeCase('```js\nlet x=1;\n```',7,13,'代码块内选区');
    await sourceRangeCase('alpha\n\nbeta',2,8,'跨块选区');
    await renderRangeCase('alpha **bold** beta',0,7,15,'渲染跨格式选区');
    await renderCrossBlockCase('alpha\n\nbeta',2,1,'渲染跨块选区');
  });
  setModeMatrixSuite('');
})();
