/* Auto-split from tests/user-journey.test.html — suite: 01-launch-edit-export */
(function(){
  setJourneySuite('01-launch-edit-export');
  test('启动与导航','打开应用后新建文档','文件 → 新建',async()=>{
    load('# Old title\n\nold body');
    runMenu('文件','new');
    await settle();
    editor=D.getElementById('editor');
    eq('启动与导航','新建清空正文','文件 → 新建','',mdTail());
    eq('启动与导航','新建文件名重置','文件 → 新建','untitled-2.md',S().filename);
    ok('启动与导航','新建后有可编辑块','文件 → 新建',blocks().length>=1&&!!editor.querySelector('.md-block'));
  });

  test('启动与导航','打开关于与侧栏','帮助 → 关于；视图 → 显示大纲；状态栏侧栏按钮',async()=>{
    load('# 一章\n\n正文\n\n## 小节');
    runMenu('帮助','about');await settle();
    ok('启动与导航','关于弹窗打开','帮助 → 关于',q('#about-modal').classList.contains('show'));
    eq('启动与导航','关于版本号','帮助 → 关于','V'+ev('APP_VERSION'),q('#about-version').textContent);
    clickEl(q('#about-modal [data-close]'));
    runMenu('视图','showOutline');await settle();
    ok('启动与导航','大纲面板激活','视图 → 显示大纲',q('#outline-pane').classList.contains('active'));
    await sleep(220);
    ok('启动与导航','大纲生成标题项','视图 → 显示大纲',!!q('#outline .ol-item'),'当前大纲项 '+qa('#outline .ol-item').length);
    const side=q('#st-sidebar');const beforeCollapsed=q('#sidebar').classList.contains('collapsed');
    clickEl(side);const afterCollapsed=q('#sidebar').classList.contains('collapsed');
    ok('启动与导航','侧栏按钮切换状态','点击状态栏侧栏按钮',afterCollapsed!==beforeCollapsed,'点击前 '+beforeCollapsed+'，点击后 '+afterCollapsed);
    clickEl(side);ok('启动与导航','再次点击恢复原状态','再次点击状态栏侧栏按钮',q('#sidebar').classList.contains('collapsed')===beforeCollapsed);
  });

  test('编辑与格式','输入、换行、撤销重做','点击正文输入 → Enter → Ctrl+Z/Ctrl+Y',async()=>{
    load('');
    focusAt(0,0);typeText('hello');keydown(editor,'Enter');typeText('world');await settle();
    eq('编辑与格式','输入与换行','输入 hello + Enter + world','hello\n\nworld',mdTail());
    keydown(editor,'z',{ctrlKey:true});await settle();
    eq('编辑与格式','Ctrl+Z 撤销','键盘 Ctrl+Z','hello',mdTail());
    keydown(editor,'y',{ctrlKey:true});await settle();
    eq('编辑与格式','Ctrl+Y 重做','键盘 Ctrl+Y','hello\n\nworld',mdTail());
  });

  test('编辑与格式','选区浮动工具栏与加粗','选中 world → 浮动工具栏 B → 取消格式',async()=>{
    load('hello world');
    selectBlock(0,6,11);await sleep(80);
    ok('编辑与格式','选区工具栏显示','选中 world',q('#sel-toolbar')&&q('#sel-toolbar').classList.contains('show'));
    const b=q('#sel-toolbar .sel-btn[data-cmd="bold"]');clickEl(b);await settle();
    eq('编辑与格式','浮动工具栏加粗','点击 B','hello **world**',mdTail());
    // 选中整个带标记的片段，再点一次取消
    selectBlock(0,6,15);await sleep(80);
    clickEl(q('#sel-toolbar .sel-btn[data-cmd="bold"]'));await settle();
    eq('编辑与格式','再次点击取消加粗','点击 B','hello world',mdTail());
  });

  test('编辑与格式','菜单格式：斜体/清除格式/链接','段落菜单与格式菜单',async()=>{
    load('hello world');
    selectBlock(0,6,11);
    runMenu('格式','italic');await settle();
    eq('编辑与格式','格式菜单斜体','格式 → 斜体','hello *world*',mdTail());
    selectBlock(0,0,mdTail().length);
    runMenu('格式','clearInline');await settle();
    eq('编辑与格式','清除格式','格式 → 清除格式','hello world',mdTail());

    load('访问');
    focusAt(0,2);
    runMenu('插入','link');await settle();
    ok('编辑与格式','链接弹窗打开','插入 → 链接',q('#link-modal').classList.contains('show'));
    q('#link-text').value='官网';q('#link-url').value='https://example.com';
    clickEl(q('#link-ok'));await settle();
    eq('编辑与格式','链接插入','填写文字与地址 → 确定','访问[官网](https://example.com)',mdTail());
  });

  test('编辑与格式','源码模式往返','视图 → 源码模式 → 编辑 → 切回渲染',async()=>{
    load('# 标题\n\n正文');
    const before=mdTail();
    runMenu('视图','source');await settle();
    ok('编辑与格式','进入源码模式','视图 → 源码模式',S().sourceMode===true);
    eq('编辑与格式','源码内容与正文一致','视图 → 源码模式',before,ta.value.replace(/\n+$/,''));
    ta.focus();ta.setSelectionRange(0,0);ta.value='# 新标题\n\n正文';ta.dispatchEvent(inputEvent('input',{inputType:'insertText'}));
    runMenu('视图','source');await settle();
    eq('编辑与格式','源码编辑回到渲染','切回渲染','# 新标题\n\n正文',mdTail());
  });

  test('剪贴板','粘贴纯文本/富文本/表格 Ctrl+V','ClipboardEvent 粘贴与表格内部剪贴板',async()=>{
    load('hello world');
    selectBlock(0,6,11);
    const dt=new W.DataTransfer();dt.setData('text/plain','Markdown');
    editor.dispatchEvent(new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));await settle();
    eq('剪贴板','纯文本粘贴替换选区','粘贴 Markdown','hello Markdown',mdTail());

    load('start');
    focusAt(0,5);
    const dt2=new W.DataTransfer();dt2.setData('text/html','<p><strong>粗</strong> <em>斜</em></p>');dt2.setData('text/plain','粗 斜');
    editor.dispatchEvent(new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt2}));await settle();
    eq('剪贴板','富文本粘贴转换','粘贴 HTML','start**粗** *斜*',mdTail());

    load('| A | B |\n| --- | --- |\n| 1 | 2 |');
    const tb=vb()[0];S().cellClipboard=[['x','y']];
    const cell=tb.querySelectorAll('td')[0];A.setCaret(cell,1);S().activeBlock=tb;
    cell.dispatchEvent(new W.KeyboardEvent('keydown',{key:'v',ctrlKey:true,bubbles:true,cancelable:true}));await settle();
    assert('剪贴板','表格内 Ctrl+V 粘贴','表格单元格 Ctrl+V',/\| x \| y \|/.test(md()),md());
  });

  test('表格','表格选择器插入 3×3 表格','插入 → 表格… → 选 3×3 → 插入',async()=>{
    load('前');
    focusAt(0,1);
    runMenu('插入','table');await settle();
    ok('表格','表格选择器打开','插入 → 表格…',q('#table-modal').classList.contains('show'));
    const c=qa('#table-grid .tg-cell').find(x=>x.dataset.r==='2'&&x.dataset.c==='2');
    c.dispatchEvent(new W.MouseEvent('mousemove',{bubbles:true,cancelable:true}));
    eq('表格','选择器尺寸提示','移动到 3×3','3 行 × 3 列（含表头）',q('#table-size').textContent);
    c.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));await settle();
    const tb=vb().find(b=>b.dataset.type==='table');
    ok('表格','插入表格块','点击选择器',!!tb);
    eq('表格','表头 3 列','点击选择器',3,tb&&tb.querySelectorAll('th').length);
    eq('表格','表体 2 行','点击选择器',2,tb&&tb.querySelectorAll('tbody tr').length);
    ok('表格','首格获得焦点','点击选择器',tb&&tb.querySelector('th')===A.activeCell());
  });

  test('表格','表格工具栏增删行/列','聚焦单元格 → + 行 / − 列 / 删除表',async()=>{
    load('| A | B |\n| --- | --- |\n| 1 | 2 |');
    const tb=vb()[0];A.setCaret(tb.querySelectorAll('td')[0],1);S().activeBlock=tb;
    clickEl(tb.querySelector('.tt-btn[data-act="row-add-below"]'));await settle();
    eq('表格','工具栏加行','点击 + 行',3,qa('tr',tb).length);
    clickEl(tb.querySelector('.tt-btn[data-act="col-del"]'));await settle();
    eq('表格','工具栏删列','点击 − 列',1,tb.querySelectorAll('th').length);
    clickEl(tb.querySelector('.tt-btn[data-act="delete"]'));await settle();
    ok('表格','工具栏删除整表','点击删除表',!editor.querySelector('.table-block'));
  });

  test('图片','粘贴图片文件','向空段落粘贴 PNG 文件',async()=>{
    load('图片：');
    focusAt(0,3);
    const b64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
    const bin=W.atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    const file=new W.File([bytes],'user.png',{type:'image/png'});
    const dt=new W.DataTransfer();dt.items.add(file);
    editor.dispatchEvent(new W.ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
    await sleep(500);await settle();
    ok('图片','粘贴后生成图片节点','Ctrl+V 粘贴 PNG',!!editor.querySelector('.md-img img'),'图片节点 '+(editor.querySelectorAll('.md-img').length));
    ok('图片','图片 Markdown 已嵌入','Ctrl+V 粘贴 PNG',/!\[user\.png\]\(data:image\/png;base64,/.test(md()),md().slice(0,120));
  });

  test('公式','插入块公式并提交','插入 → 公式块 → 输入 → Shift+Enter',async()=>{
    load('正文');
    focusAt(0,2);
    runMenu('插入','mathblock');await settle();
    ok('公式','公式块进入编辑','插入 → 公式块',!!editor.querySelector('.math-block'),'');
    const mb=editor.querySelector('.math-block');ok('公式','公式编辑器获得焦点','插入 → 公式块',S().editingMath===mb);
    const ta2=mb.querySelector('.math-src-edit');ta2.value='E=mc^2';
    ta2.dispatchEvent(new W.KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}));await settle();
    ok('公式','公式块提交','Shift+Enter',md().includes('$$\nE=mc^2\n$$'),md());
  });

  test('查找与替换','菜单查找与全部替换','编辑 → 查找；输入 alpha；替换为 beta',async()=>{
    load('alpha alpha\n\nend');
    runMenu('编辑','find');await settle();
    ok('查找与替换','查找栏打开','编辑 → 查找',q('#findbar').classList.contains('show'));
    q('#find-q').value='alpha';q('#find-q').dispatchEvent(inputEvent('input',{inputType:'insertText'}));await sleep(200);
    eq('查找与替换','匹配计数','输入 alpha','1 / 2',q('#find-count').textContent);
    clickEl(q('#find-next'));eq('查找与替换','下一处','点击下一条','2 / 2',q('#find-count').textContent);
    q('#find-rep').value='beta';clickEl(q('#find-replace-all'));await settle();
    eq('查找与替换','全部替换结果','替换为 beta','beta beta\n\nend',mdTail());
    eq('查找与替换','替换后无匹配','替换为 beta','无结果',q('#find-count').textContent);
  });

  test('设置与主题','设置字号与主题切换','帮助 → 设置；视图 → 主题',async()=>{
    runMenu('帮助','settings');await settle();
    ok('设置与主题','设置弹窗打开','帮助 → 设置',q('#settings-modal').classList.contains('show'));
    q('#set-editor-fs').value='20';clickEl(q('#settings-ok'));await settle();
    ok('设置与主题','字号设置生效','设置 20px',parseFloat(D.documentElement.style.getPropertyValue('--editor-fs'))===20,D.documentElement.style.getPropertyValue('--editor-fs'));
    runMenu('帮助','settings');q('#set-editor-fs').value='16';clickEl(q('#settings-ok'));await settle();
    themeMenu('GitHub Dark');await settle();
    eq('设置与主题','主题切换','视图 → 主题 → GitHub Dark','github-dark',D.documentElement.dataset.theme);
    themeMenu('GitHub Light');await settle();
    eq('设置与主题','主题恢复','视图 → 主题 → GitHub Light','github-light',D.documentElement.dataset.theme);
  });

  test('文件操作','模拟保存文件','文件 → 保存（替换系统文件选择器）',async()=>{
    let written='';
    const handle={name:'user-test.md',createWritable:async()=>({write:async c=>{written=String(c);},close:async()=>{}}),getFile:async()=>({lastModified:123})};
    W.showSaveFilePicker=async()=>handle;
    load('save me\n');
    runMenu('文件','save');await sleep(900);await settle();
    eq('文件操作','保存内容写入','文件 → 保存','save me\n',written);
    eq('文件操作','保存文件名更新','文件 → 保存','user-test.md',S().filename);
    delete W.showSaveFilePicker;S().fileHandle=null;S().lastSavedMtime=0;
  });

  test('导出','导出 HTML 下载内容与文件名','文件 → 导出为 HTML',async()=>{
    resetOne('报告.md','# 报告\n\n正文');
    clearToasts();
    const got=await withDownloads(async list=>{
      runMenu('文件','exportHtml');
      await waitFor(()=>list.length>0,4000);
    });
    const d=got.find(x=>x.name==='报告.html'),data=d?await d.ready:null,text=data?new W.TextDecoder().decode(data.bytes):'';
    ok('导出','导出 HTML 生成下载','文件 → 导出为 HTML',!!data,d?d.name:'无下载');
    eq('导出','导出 HTML 文件名','报告.md → 报告.html','报告.html',d&&d.name);
    ok('导出','导出 HTML MIME','text/html',!!data&&String(data.type).startsWith('text/html'),data&&data.type);
    ok('导出','导出 HTML 包含正文','# 报告 / 正文',text.includes('<h1')&&text.includes('报告')&&text.includes('正文'),text.slice(0,160));
    ok('导出','导出 HTML 提示','文件 → 导出为 HTML',qa('#toast-wrap .toast').some(x=>x.textContent.includes('HTML 已导出')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
  });

  test('导出与复制','导出 Word .docx 下载与 OOXML','文件 → 导出为 Word（.docx）',async()=>{
    resetOne('周报.md','# 周报\n\n正文 **加粗**\n\n| 项 | 值 |\n| --- | --- |\n| A | 1 |');
    clearToasts();
    const got=await withDownloads(async list=>{
      runMenu('文件','exportDocx');
      await waitFor(()=>list.length>0,10000);
    });
    const d=got.find(x=>x.name==='周报.docx'),data=d?await d.ready:null;
    ok('导出与复制','导出 .docx 生成下载','文件 → 导出为 Word（.docx）',!!data,d?d.name:'无下载');
    eq('导出与复制','导出 .docx 文件名','周报.md → 周报.docx','周报.docx',d&&d.name);
    eq('导出与复制','导出 .docx MIME','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.wordprocessingml.document',data&&data.type);
    ok('导出与复制','导出 .docx 是 ZIP 容器','PK\x03\x04 头',!!data&&data.bytes[0]===0x50&&data.bytes[1]===0x4b&&data.bytes[2]===0x03&&data.bytes[3]===0x04,data?Array.from(data.bytes.slice(0,4)).join(','):'null');
    const entries=data?new W.TextDecoder().decode(data.bytes):'';
    ok('导出与复制','导出 .docx 含 OOXML 条目','word/document.xml / [Content_Types].xml',entries.includes('word/document.xml')&&entries.includes('[Content_Types].xml'));
    ok('导出与复制','导出 .docx 提示','文件 → 导出为 Word（.docx）',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已导出 周报.docx')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
  });

  test('导出与复制','导出 Word .doc 兼容格式','文件 → 导出为 Word（.doc 兼容旧版）',async()=>{
    resetOne('兼容.md','# 兼容标题\n\n正文段落');
    clearToasts();
    const got=await withDownloads(async list=>{
      runMenu('文件','exportWord');
      await waitFor(()=>list.length>0,6000);
    });
    const d=got.find(x=>x.name==='兼容.doc'),data=d?await d.ready:null,text=data?new W.TextDecoder().decode(data.bytes):'';
    ok('导出与复制','导出 .doc 生成下载','文件 → 导出为 Word（.doc 兼容旧版）',!!data,d?d.name:'无下载');
    eq('导出与复制','导出 .doc 文件名','兼容.md → 兼容.doc','兼容.doc',d&&d.name);
    ok('导出与复制','导出 .doc MIME','application/msword',!!data&&String(data.type).startsWith('application/msword'),data&&data.type);
    ok('导出与复制','导出 .doc 包含标题与正文','HTML 文档含 兼容标题/正文段落',text.includes('<html')&&text.includes('兼容标题')&&text.includes('正文段落'),text.slice(0,160));
    ok('导出与复制','导出 .doc 带 Word 兼容头','mso/Word 标记',/xmlns:w|mso-|WordDocument/i.test(text),text.slice(0,300));
    ok('导出与复制','导出 .doc 提示','文件 → 导出为 Word（.doc 兼容旧版）',qa('#toast-wrap .toast').some(x=>x.textContent.includes('Word 文档已导出')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
  });

  test('导出与复制','导出可编辑 HTML 并重新打开','文件 → 导出为可编辑 HTML；用 iframe 打开导出文件',async()=>{
    resetOne('可编辑.md','# 可编辑标题\n\n正文 **保留**');
    clearToasts();
    const got=await withDownloads(async list=>{
      runMenu('文件','exportEditable');
      await waitFor(()=>list.length>0,12000);
    });
    const d=got.find(x=>x.name==='可编辑-editor.html'),data=d?await d.ready:null,text=data?new W.TextDecoder().decode(data.bytes):'';
    ok('导出与复制','导出可编辑 HTML 生成下载','文件 → 导出为可编辑 HTML',!!data,d?d.name:'无下载');
    eq('导出与复制','可编辑 HTML 文件名','可编辑.md → 可编辑-editor.html','可编辑-editor.html',d&&d.name);
    ok('导出与复制','可编辑 HTML 含文档载荷','me-export-doc + 正文',text.includes('id="me-export-doc"')&&text.includes('可编辑标题'));
    ok('导出与复制','可编辑 HTML 带导出标记','meta me-exported',text.includes('name="me-exported"'));
    let f2=null,url='';
    try{
      url=W.URL.createObjectURL(new W.Blob([text],{type:'text/html'}));
      f2=D.createElement('iframe');f2.style.cssText='width:600px;height:240px;position:fixed;left:-2000px;top:0';D.body.appendChild(f2);f2.src=url;
      const ready=await waitFor(()=>{try{return !!(f2.contentWindow.ME&&f2.contentWindow.ME.serialize().includes('可编辑标题'));}catch(e){return false;}},20000);
      const reopened=ready?f2.contentWindow.ME.serialize():'';
      let probe='';
      try{const w=f2.contentWindow;const mk=text.indexOf('name="me-exported"'),he=text.indexOf('</head>'),bd=text.indexOf('<body');const pay=(text.match(/id="me-export-doc">([^<]{0,100})/)||[])[1]||'';const domPay=(w.document.getElementById('me-export-doc')||{}).textContent||'';probe='marker='+mk+' head='+he+' body='+bd+' exact='+text.includes('<meta name="me-exported"')+' href='+String(w.location.href).slice(0,40)+' domMarker='+!!w.document.querySelector('meta[name="me-exported"]')+' payload='+pay.slice(0,60)+' domPayload='+String(domPay).slice(0,60)+' ME='+!!w.ME+' md='+String(w.ME?w.ME.serialize():'').slice(0,60)+' bodyText='+String(w.document.body.innerText||'').slice(0,40);}catch(e){probe=String(e);}
      ok('导出与复制','导出文件重新打开恢复正文','iframe 加载后 ME.serialize() 含标题',ready,probe);
      eq('导出与复制','导出文件正文与导出时一致','# 可编辑标题 / 正文 **保留**','# 可编辑标题\n\n正文 **保留**',ready?reopened.trim():'');
      eq('导出与复制','导出文件不继承主应用标签会话','仅 1 个标签 / document.md','1|document.md',ready?String(f2.contentWindow.document.querySelectorAll('#tab-list .tab-item').length)+'|'+(f2.contentWindow.document.querySelector('#tab-list .tab-name')||{}).textContent:'');
      ok('导出与复制','导出文件仍可编辑','#editor contenteditable=true',!!f2&&!!f2.contentWindow&&f2.contentWindow.document.getElementById('editor').getAttribute('contenteditable')==='true');
    }finally{if(f2)f2.remove();if(url)W.URL.revokeObjectURL(url);}
  });

  test('导出与复制','复制 Markdown 源码（渲染态/源码态）','文件 → 复制 Markdown 源码',async()=>{
    resetOne('copy.md','# 复制标题\n\n正文 **加粗**');
    await withClipboard(async c=>{
      runMenu('文件','copyMd');
      await waitFor(()=>c.text!=='',4000);
      eq('导出与复制','渲染态复制源码内容','与当前文档 Markdown 一致',md(),c.text);
      const copiedToast=await waitFor(()=>qa('#toast-wrap .toast').some(x=>x.textContent.includes('已复制 Markdown 源码')),2000);
      ok('导出与复制','渲染态复制源码提示','已复制 Markdown 源码',copiedToast,qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
      A.toggleSource();await settle();
      ta.value='# 源码标题\n\n直接编辑';ta.dispatchEvent(inputEvent('input',{inputType:'insertText'}));await settle();
      c.text='';
      runMenu('文件','copyMd');
      await waitFor(()=>c.text!=='',4000);
      eq('导出与复制','源码态复制未渲染修改','与 source-area 当前内容一致','# 源码标题\n\n直接编辑',c.text);
      A.toggleSource();await settle();
    });
  });

  test('导出与复制','复制富文本整篇/选区/快捷键','编辑 → 复制为富文本；Ctrl+Alt+C',async()=>{
    resetOne('rich.md','# 富文本标题\n\n正文 **粗体** 和 [链接](https://example.com)\n\n- 一\n- 二\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
    await withClipboard(async c=>{
      W.getSelection().removeAllRanges();
      runMenu('编辑','copyRich');
      await waitFor(()=>c.html!=='',4000);
      ok('导出与复制','富文本整篇写入 HTML','编辑 → 复制为富文本',c.html.includes('<h1')&&c.html.includes('<strong')&&c.html.includes('<ul')&&c.html.includes('<table'),c.html.slice(0,200));
      ok('导出与复制','富文本整篇保留纯文本','纯文本含 Markdown 标题/列表',c.plain.includes('# 富文本标题')&&c.plain.includes('- 一'),c.plain.slice(0,160));
      ok('导出与复制','富文本内联样式适配 Word','h1 font-weight / table border',/font-weight:\s*700/.test(c.html)&&/border-collapse:\s*collapse/.test(c.html),c.html.slice(0,240));
      ok('导出与复制','富文本不泄露内部标记','无 md-marker/md-hidden',!/md-marker|md-hidden|math-src|data-md-html/.test(c.html));
      c.html='';c.plain='';
      const para=vb()[1],strong=para.querySelector('strong'),sel=W.getSelection(),range=D.createRange();
      range.selectNodeContents(strong);sel.removeAllRanges();sel.addRange(range);S().activeBlock=para;
      runMenu('编辑','copyRich');
      await waitFor(()=>c.html!=='',4000);
      ok('导出与复制','选区富文本只含选中内容','选中“粗体”',c.html.includes('粗体')&&!c.html.includes('正文'),c.html.slice(0,160));
      W.getSelection().removeAllRanges();c.writes=0;
      keydown(editor,'c',{ctrlKey:true,altKey:true});
      await waitFor(()=>c.writes>0,4000);
      eq('导出与复制','Ctrl+Alt+C 触发富文本复制','一次 ClipboardItem 写入','1',String(c.writes));
      ok('导出与复制','快捷键复制提示','已复制为富文本',qa('#toast-wrap .toast').some(x=>x.textContent.includes('已复制为富文本')),qa('#toast-wrap .toast').map(x=>x.textContent).join('|'));
    });
  });
  setJourneySuite('');
})();
