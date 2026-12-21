/* Auto-split from tests/mode-edit-matrix.test.html — suite: 06-tabs-layout-workspace */
(function(){
  setModeMatrixSuite('06-tabs-layout-workspace');

  // 28g. 多标签：新建、正文隔离、脏标记与关闭
  msg('多标签','新建/切换/正文隔离/关闭','DocStore',async()=>{
    A.loadMarkdown('first doc');await settle();A.markSaved();
    const firstId=A.listTabs()[0].id;
    const secondId=A.tabNew();await settle();
    eq('多标签','新建后标签数','2',2,A.listTabs().length);
    ok('多标签','新标签自动激活','active',!!A.listTabs().find(d=>d.id===secondId&&d.active));
    ok('多标签','新标签有独立撤销栈','History.stack ≥ 1',A.History.stack.length>=1);
    A.loadMarkdown('second doc');await settle();A.markDirty();A.commitHistory('struct');
    ok('多标签','第二标签变脏','dirty',!!A.listTabs().find(d=>d.id===secondId&&d.dirty));
    const secondStack=A.History.stack;
    A.switchToDoc(firstId);await settle();
    ok('多标签','标签间撤销栈不共享','first stack !== second stack',A.History.stack!==secondStack);
    eq('多标签','切回第一标签正文','first doc','first doc',mdTail().trim());
    ok('多标签','第一标签仍为干净','dirty=false',!A.listTabs().find(d=>d.id===firstId).dirty);
    A.switchToDoc(secondId);await settle();
    eq('多标签','切回第二标签正文','second doc','second doc',mdTail().trim());
    A.markSaved();
    A.tabClose(secondId);await settle();
    eq('多标签','关闭后标签数','1',1,A.listTabs().length);
    eq('多标签','关闭后激活第一标签','firstId',firstId,A.listTabs()[0].id);
    ok('多标签','快捷键已注册','CmdMap tabNew/tabClose',!!A.CmdMap.tabNew&&!!A.CmdMap.tabClose);
  });

  // 29. 安全 / Markdown 稀有边界
  msg('安全边界','原始 HTML / javascript 链接','不执行、不导航',async()=>{
    load('<img src=x onerror="window.__xss=1">');
    ok('安全边界','原始 HTML img 不进入 DOM','load 原始 img','无 img 执行',!q('#editor img')&&!q('#editor [onerror]'),'html='+q('#editor').innerHTML.slice(0,80));
    load('[x](javascript:alert(1))');const a=q('#editor a');
    ok('安全边界','javascript 链接被安全降级','load javascript: 链接','href 非 javascript',!a||!/^javascript:/i.test(a.getAttribute('href')||''),a?a.getAttribute('href'):'no anchor');
  });

  msg('Markdown边界','Setext/FrontMatter/硬换行','用户常见但少测的语法',async()=>{
    load('Title\n===');const setext=mdTail();
    ok('Markdown边界','Setext 标题保留','load Title\\n===','以 Title 和 = 行结尾',setext.startsWith('Title\n')&&/=+$/.test(setext),setext);
    load('---\ntitle: x\n---\n\nalpha');const fm=vb()[0];
    eq('Markdown边界','Front Matter 块类型','load frontmatter','frontmatter',fm&&fm.dataset.type);
    ok('Markdown边界','Front Matter 内容保留','title/alpha 均存在','内容保留',mdTail().includes('title: x')&&mdTail().includes('alpha'),mdTail().slice(0,80));
    load('a  \nb');
    ok('Markdown边界','两空格硬换行保留','load a  \\n b','canonical 含两空格',/a  \nb/.test(mdTail()),JSON.stringify(mdTail()));
  });

  // 30. 会话性能
  msg('会话性能','大文档末尾输入延迟','2000 块内键入',async()=>{
    const doc=Array.from({length:2000},(_,i)=>'line '+i).join('\n\n');load(doc);
    const last=vb()[vb().length-1];A.focusBlock(last,last.textContent.length);S().activeBlock=last;
    const t=performance.now();typeText('abcde');await settle();const ms=performance.now()-t;
    ok('会话性能','2000 块末尾输入 5 字符','末尾键入 abcde','< 1500ms',ms<1500,ms.toFixed(0)+'ms');
  });

  // 31. 多标签栏：只覆盖正文，标签右键菜单可用
  msg('多标签','标签栏布局与右键菜单','tabbar in main + contextmenu',async()=>{
    const bar=q('#tabbar'),main=q('#main'),sidebar=q('#sidebar');
    const wasCollapsed=sidebar.classList.contains('collapsed');
    if(wasCollapsed){A.toggleSidebar();await settle();}
    ok('多标签','标签栏位于正文容器内','#tabbar.parentElement','#main',bar&&bar.parentElement===main);
    ok('多标签','左侧栏处于展开状态','#sidebar width > 100',sidebar.getBoundingClientRect().width>100,
      sidebar.getBoundingClientRect().width);
    const br=bar.getBoundingClientRect(),sr=sidebar.getBoundingClientRect();
    if(W.innerWidth>820){
      ok('多标签','标签栏不覆盖左侧大纲','#tabbar.left >= #sidebar.right',br.left>=sr.right-2,br.left+'/'+sr.right);
    }else{
      ok('多标签','移动端侧栏为覆盖抽屉','不适用桌面左右分栏',true,'viewport='+W.innerWidth);
    }
    A.tabNew();A.tabNew();await settle();
    const items=qa('#tab-list .tab-item');
    eq('多标签','新建两个标签后总数','tab count','3',items.length);
    const first=items[0];
    first.dispatchEvent(new W.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:120,clientY:80,button:2}));
    const menu=q('#tab-ctx-menu');
    ok('多标签','标签右键菜单打开','#tab-ctx-menu.show',menu.classList.contains('show'),menu.className);
    ok('多标签','菜单含关闭右侧','contextmenu item',!!menu.querySelector('[data-act="close-right"]'));
    ok('多标签','菜单含关闭其他/全部','contextmenu items',!!menu.querySelector('[data-act="close-others"]')&&!!menu.querySelector('[data-act="close-all"]'));
    ok('多标签','菜单含复制文件名','contextmenu copy',!!menu.querySelector('[data-act="copy-name"]'));
    menu.querySelector('[data-act="close-right"]').click();await settle();
    eq('多标签','关闭右侧后只剩当前标签','tab count','1',qa('#tab-list .tab-item').length);
    ok('多标签','选择菜单项后菜单关闭','#tab-ctx-menu', !menu.classList.contains('show'));
    const ids=A.DocStore.docs.map(d=>d.id);
    for(const id of ids.slice(1))A.tabClose(id);
    if(A.DocStore.docs[0])A.switchToDoc(A.DocStore.docs[0].id);
    if(wasCollapsed&&!sidebar.classList.contains('collapsed'))A.toggleSidebar();
    if(W.innerWidth<=820&&!sidebar.classList.contains('collapsed'))A.toggleSidebar();
    await settle();
  });

  // 32. 渲染后的长表格/大图不得超出纸张
  msg('渲染布局','长表格与大图不超出纸张','table/image overflow',async()=>{
    const head=Array.from({length:36},(_,i)=>'c'+i);
    const line='| '+head.join(' | ')+' |\n| '+head.map(()=>'---').join(' | ')+' |\n| '+head.map(()=> 'x').join(' | ')+' |';
    load(line);await settle();
    const editorRect=q('#editor').getBoundingClientRect();
    const block=q('.table-block'),scroll=q('.table-scroll');
    ok('渲染布局','表格存在独立滚动容器','.table-scroll',!!scroll);
    ok('渲染布局','长表格不突破正文','table-block.right <= editor.right',
      block.getBoundingClientRect().right<=editorRect.right+1,
      block.getBoundingClientRect().right+'/'+editorRect.right);
    ok('渲染布局','长表格在容器内横向滚动','scrollWidth > clientWidth',
      scroll.scrollWidth>scroll.clientWidth+1,scroll.scrollWidth+'/'+scroll.clientWidth);

    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="120"><rect width="3000" height="120" fill="#cde"/></svg>';
    const url='data:image/svg+xml;base64,'+W.btoa(svg);
    load('before\n\n![wide]('+url+')');await settle();await sleep(120);
    const img=q('.md-img img'),wrap=q('.md-img');
    ok('渲染布局','大图已渲染','.md-img img',!!img);
    if(img){
      const ir=img.getBoundingClientRect(),wr=wrap.getBoundingClientRect();
      const er=q('#editor').getBoundingClientRect();
      ok('渲染布局','图片宽度不超过容器','img.width <= .md-img.width',ir.width<=wr.width+1,ir.width+'/'+wr.width);
      ok('渲染布局','图片不突破正文','img.right <= editor.right',ir.right<=er.right+1,ir.right+'/'+er.right);
    }
    const ps=q('#paper-scroll');
    ok('渲染布局','正文区域无横向溢出','paper-scroll.scrollWidth <= clientWidth',ps.scrollWidth<=ps.clientWidth+1,ps.scrollWidth+'/'+ps.clientWidth);
  });

  // 33. 表格工具栏可命中、可点击
  msg('表格工具栏','聚焦后可见且按钮可点击','toolbar geometry/action',async()=>{
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');await settle();
    const block=q('.table-block'),cell=q('td',block);
    A.setCaret(cell,0);S().activeBlock=block;cell.focus();
    cell.dispatchEvent(new W.FocusEvent('focusin',{bubbles:true}));
    await settle();
    const tools=q('.table-tools',block);
    ok('表格工具栏','聚焦后工具条显示','has-focus + display',block.classList.contains('has-focus')&&W.getComputedStyle(tools).display!=='none',
      block.className+'/'+W.getComputedStyle(tools).display);
    const btn=q('.tt-btn[data-act="row-add-below"]',block);
    const r=btn.getBoundingClientRect();
    const hit=W.document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    ok('表格工具栏','按钮没有被滚动容器裁剪','elementFromPoint hits button',hit===btn||btn.contains(hit),
      hit&&hit.className||'none');
    const mdEv=new W.MouseEvent('mousedown',{bubbles:true,cancelable:true});
    btn.dispatchEvent(mdEv);
    ok('表格工具栏','按下按钮不丢失活动单元格','mousedown defaultPrevented',mdEv.defaultPrevented);
    const before=qa('tr',block).length;
    btn.click();await settle();
    eq('表格工具栏','点击 + 行 生效','tr count',String(before+1),qa('tr',block).length);
  });

  // 34. 表格复制粘贴：系统剪贴板 TSV/HTML，外部网格自动扩列扩行
  msg('表格剪贴板','范围复制 + 外部 TSV 扩列扩行','copy/paste clipboard',async()=>{
    load('| h1 | h2 |\n| --- | --- |\n| a | b |\n| c | d |');await settle();
    const block=q('.table-block'),cells=qa('td',block);
    A.cellSel.anchor=cells[0];A.cellSel.table=block;A.cellSel.active=true;
    A.paintCellRangeTo(cells[1]);
    eq('表格剪贴板','范围选中 2 格','.cell-selected','2',qa('.cell-selected',block).length);
    const copyDt=new W.DataTransfer();
    const copyEv=new W.ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:copyDt});
    q('#editor').dispatchEvent(copyEv);
    ok('表格剪贴板','copy 事件被接管','defaultPrevented',copyEv.defaultPrevented);
    eq('表格剪贴板','复制范围写入 TSV','text/plain','a\tb',copyDt.getData('text/plain'));
    ok('表格剪贴板','复制范围写入 HTML 表格','text/html',/<table/i.test(copyDt.getData('text/html')),copyDt.getData('text/html').slice(0,80));

    const target=cells[3];A.setCaret(target,0);S().activeBlock=block;
    const pasteDt=new W.DataTransfer();pasteDt.setData('text/plain','x\ty\tz\n1\t2\t3');
    const pasteEv=new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:pasteDt});
    target.dispatchEvent(pasteEv);await settle();
    ok('表格剪贴板','外部 TSV paste 被接管','defaultPrevented',pasteEv.defaultPrevented);
    eq('表格剪贴板','自动扩到 4 列','th count','4',qa('th',block).length);
    eq('表格剪贴板','自动扩到 4 行','tr count','4',qa('tr',block).length);
    assert('表格剪贴板','目标右侧列被写入','x/y/z 网格',/\| c \| x \| y \| z \|/.test(md()),md());
    assert('表格剪贴板','新增行写入第二行网格','1/2/3 网格',/\| 1 \| 2 \| 3 \|/.test(md()),md());
  });

  // 35. 启动工作区权限恢复：无权限时先挂起，点击后主动 requestPermission
  msg('工作区权限','启动恢复挂起 + 点击请求权限','restoreWorkspaceRecord',async()=>{
    const id='workspace-auth-probe';let granted=false;const calls={request:0};
    const handle={
      kind:'directory',name:'ProbeWS',
      isSameEntry:async other=>other===handle,
      queryPermission:async()=>granted?'granted':'prompt',
      requestPermission:async()=>{calls.request++;granted=true;return 'granted';},
      values:async function*(){},
    };
    const rec={id,kind:'workspace',handle,name:'ProbeWS',expanded:[''],currentPath:'',ts:Date.now()};
    A.State.workspaceRoot=null;A.State.dirHandle=null;A.State.workspaceWritable=false;A.State.currentPath='';
    const name=q('#workspace-name');name.textContent='未打开工作区';name.className='workspace-name';
    const restored=await A.restoreWorkspaceRecord(rec);
    ok('工作区权限','无权限时不直接恢复','restoreWorkspaceRecord',!restored,'restored='+restored);
    ok('工作区权限','启动恢复进入待授权','workspace-name.needs-auth',name.classList.contains('needs-auth'),name.className);
    eq('工作区权限','待授权阶段不弹权限请求','requestPermission 次数','0',calls.request);
    name.click();await sleep(60);
    eq('工作区权限','点击后主动请求权限','requestPermission 次数','1',calls.request);
    ok('工作区权限','授权后恢复工作区','State.workspaceRoot',A.State.workspaceRoot===handle,'root='+(A.State.workspaceRoot&&A.State.workspaceRoot.name));
    eq('工作区权限','恢复后名称','workspace-name','ProbeWS',name.textContent);
    ok('工作区权限','恢复后为可写','workspaceWritable',A.State.workspaceWritable===true);
    A.State.workspaceRoot=null;A.State.dirHandle=null;A.State.workspaceWritable=false;
  });

  // 32. 启动 autoAsk：浏览器拒绝无手势请求时，仍进入待授权而不是静默失败
  msg('工作区权限','启动自动请求被拒后挂起','restoreWorkspaceRecord autoAsk',async()=>{
    const handle={
      kind:'directory',name:'ProbeWS2',
      isSameEntry:async other=>other===handle,
      queryPermission:async()=>'prompt',
      requestPermission:async()=>{const e=new Error('User activation is required');e.name='SecurityError';throw e;},
      values:async function*(){},
    };
    const rec={id:'workspace-auth-probe-2',kind:'workspace',handle,name:'ProbeWS2',expanded:[''],currentPath:'',ts:Date.now()};
    A.State.workspaceRoot=null;A.State.dirHandle=null;A.State.workspaceWritable=false;A.State.currentPath='';
    const name=q('#workspace-name');name.textContent='未打开工作区';name.className='workspace-name';
    const restored=await A.restoreWorkspaceRecord(rec,{autoAsk:true});
    ok('工作区权限','无手势请求被拒后不恢复','restoreWorkspaceRecord',!restored,'restored='+restored);
    ok('工作区权限','无手势请求被拒后进入待授权','workspace-name.needs-auth',name.classList.contains('needs-auth'),name.className);
    A.cancelPendingWorkspaceRestore();
    A.State.workspaceRoot=null;A.State.dirHandle=null;A.State.workspaceWritable=false;
  });
  T.push({category:'块解析',name:'列表/引用内的围栏代码块',steps:'loadMarkdown 容器内 ``` 后检查块类型与源码往返',fn:async()=>{
    load('- item\n  ```js\n  const a=1;\n  ```');
    await settle();
    const cb=q('#editor .codeblock');
    ok('块解析','列表内代码块渲染为 codeblock','codeblock',!!cb,cb&&cb.className);
    ok('块解析','列表内代码块保留容器前缀','data-container-prefix',!!cb&&cb.dataset.containerPrefix==='  ',cb&&cb.dataset.containerPrefix);
    eq('块解析','列表内代码块源码往返','保留 2 空格缩进','- item\n  ```js\n  const a=1;\n  ```',mdTail());
    load('> quote\n>\n> ```js\n> const b=2;\n> ```');
    await settle();
    const qb=q('#editor .codeblock');
    ok('块解析','引用内代码块渲染为 codeblock','codeblock',!!qb,qb&&qb.className);
    ok('块解析','引用内代码块保留引用前缀','data-container-prefix',!!qb&&qb.dataset.containerPrefix==='> ',qb&&qb.dataset.containerPrefix);
    eq('块解析','引用内代码块源码往返','保留 > 前缀','> quote\n>\n> ```js\n> const b=2;\n> ```',mdTail());
  }});

  T.push({category:'交互',name:'编辑器右键菜单底部夹取',steps:'在视口底部触发 contextmenu 后检查双列与边界',fn:async()=>{
    load('右键菜单边界');
    await settle();
    const host=q('#editor');
    host.dispatchEvent(new W.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:120,clientY:W.innerHeight-4,button:2}));
    await sleep(80);
    const menu=q('#ctx-menu'),r=menu.getBoundingClientRect();
    ok('交互','菜单打开','#ctx-menu.show',menu.classList.contains('show'),menu.className);
    ok('交互','菜单项较多时双列压缩','#ctx-menu.two-col',menu.classList.contains('two-col'),menu.className);
    ok('交互','菜单底部不超出视口','bottom <= innerHeight - 8',r.bottom<=W.innerHeight-8+1,Math.round(r.bottom)+'/'+W.innerHeight);
    ok('交互','菜单顶部不超出视口','top >= 8',r.top>=7,Math.round(r.top));
  }});

  T.push({category:'样式',name:'代码块排版与编辑焦点',steps:'加载代码块后检查无外框、字号、行高、内边距与聚焦轮廓',fn:async()=>{
    load('```js\nconst a=1;\nconst b=2;\n```');
    await settle();
    const b=q('#editor .codeblock'),pre=b&&b.querySelector('pre'),code=b&&b.querySelector('code'),ln=b&&b.querySelector('.ln');
    ok('样式','代码块已渲染','.codeblock',!!b,b&&b.className);
    if(!b)return;
    const cs=W.getComputedStyle(b),ps=W.getComputedStyle(pre),ls=W.getComputedStyle(ln);
    eq('样式','代码块无可见外框','border-top-width','0px',cs.borderTopWidth);
    ok('样式','代码字号 14px','font-size',Math.abs(parseFloat(ls.fontSize)-14)<.1,ls.fontSize);
    ok('样式','代码行高不低于 22px','line-height',parseFloat(ls.lineHeight)>=22,ls.lineHeight);
    ok('样式','代码内边距不低于 16px','padding-top',parseFloat(ps.paddingTop)>=16,ps.paddingTop);
    code.focus();
    const focusOutline=W.getComputedStyle(code).outlineStyle;
    ok('样式','编辑聚焦不显示黑色轮廓','outline-style:none',focusOutline==='none',focusOutline);
    const gutter=b.querySelector('.ln-gutter');
    if(gutter){
      const num=gutter.querySelector('span'),nr=num.getBoundingClientRect(),lr=ln.getBoundingClientRect();
      eq('样式','固定行号 gutter 已启用','.ln-gutter',true,true);
      ok('样式','gutter 行号与代码行垂直对齐','top 差',Math.abs(nr.top-lr.top)<2,nr.top+'/'+lr.top);
    }else{
      const numPs=W.getComputedStyle(ln,'::before');
      eq('样式','行号使用 flex 垂直居中','display','flex',numPs.display);
      eq('样式','行号贴合行顶','top','0px',numPs.top);
      eq('样式','行号贴合行底','bottom','0px',numPs.bottom);
    }
  }});

  setModeMatrixSuite('');
})();
