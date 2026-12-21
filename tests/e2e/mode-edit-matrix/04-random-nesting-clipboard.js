/* Auto-split from tests/mode-edit-matrix.test.html — suite: 04-random-nesting-clipboard */
(function(){
  setModeMatrixSuite('04-random-nesting-clipboard');

  // 18. 随机操作序列（固定种子，可复现）
  function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  const badMarkers=s=>/\*\*\s*\*\*|__\s*__|~~\s*~~|``\s*``/.test(s)||/[\uFFFD]/.test(s)||/\[object Object\]/.test(s)||/undefined/.test(s);
  async function randomCase(seed,steps,label){
    load('alpha beta gamma\n\ndelta epsilon');
    const rng=mulberry32(seed);
    const tokens=['x','中','Z','1',' ','-','_','*','`','😀'];
    for(let i=0;i<steps;i++){
      const kind=Math.floor(rng()*7),b=vb()[Math.floor(rng()*vb().length)];
      if(kind===0){
        const src=A.blockToMd(b),pos=Math.floor(rng()*(src.length+1));
        A.focusBlock(b,pos);S().activeBlock=b;typeText(tokens[Math.floor(rng()*tokens.length)]);
      }else if(kind===1){
        const src=A.blockToMd(b);if(src.length){const pos=Math.floor(rng()*src.length);A.focusBlock(b,pos+1);S().activeBlock=b;keydown(editor,'Backspace');}
      }else if(kind===2){
        const src=A.blockToMd(b);const a=Math.floor(rng()*(src.length+1));A.setCaret(b,a,Math.min(src.length,a+1+Math.floor(rng()*3)));S().activeBlock=b;
        pressHotId(['bold','italic','strike','underline'][Math.floor(rng()*4)]);await settle();
      }else if(kind===3){
        A.setCaret(b,0,0);S().activeBlock=b;pressHotId(['h1','h2','ul','ol','quote','text'][Math.floor(rng()*6)]);await settle();
      }else if(kind===4){
        A.setCaret(b,0,0);S().activeBlock=b;keydown(editor,'Enter');await settle();
      }else if(kind===5){
        A.focusBlock(b,0);S().activeBlock=b;pressHotId(rng()<0.5?'undo':'redo');await settle();
      }else{
        if(S().sourceMode){A.toggleSource();await settle();}else{A.toggleSource();await settle();A.toggleSource();await settle();}
      }
      ok('随机序列',label+' 第'+(i+1)+'步无空标记/坏字符','canonical 不出现空标记或替换符',!badMarkers(mdTail()));
    }
    if(S().sourceMode){A.toggleSource();await settle();}
    const final=mdTail();
    ok('随机序列',label+' 收尾非空','内容仍存在',!!final.trim());
    load(final);
    eq('随机序列',label+' 收尾重解析稳定','canonical 重新加载不变',final,mdTail());
  }

  msg('随机序列','固定种子随机编辑 01/02/03','插入/删除/格式/块类型/Enter/撤销/模式切换',async()=>{
    await randomCase(20260911,14,'seed-20260911');
    await randomCase(42,14,'seed-0042');
    await randomCase(777,14,'seed-0777');
  });

  // 19. 嵌套语法稳定性
  msg('嵌套语法','Callout/引用/列表/代码/表格/脚注/HTML/公式','源码↔渲染往返不漂移',async()=>{
    await modeStableCase(':::info\n- one\n- two\n:::', 'callout+list');
    await modeStableCase('> - one\n> - two', 'quote+list');
    await modeStableCase('- item\n\n    ```js\n    x\n    ```', 'list+code');
    await modeStableCase('alpha[^1]\n\n[^1]: [link](https://example.com)', 'footnote+link');
    await modeStableCase('<div class="note">alpha</div>', 'HTML block');
    await modeStableCase('alpha &amp; beta', 'HTML entity');
    await modeStableCase('$x+y$ and $$z$$', 'inline+block math');
    await modeStableCase('> | A | B |\n> | --- | --- |\n> | 1 | 2 |', 'quote+table');
  });

  msg('嵌套语法','行内嵌套组合','强调/删除线/链接/图片/代码',async()=>{
    for(const [src,label] of [
      ['***both***','bold+italic'],
      ['~~strike **bold**~~','strike+bold'],
      ['[**bold** link](https://example.com)','link+bold'],
      ['![alt *x*](img.png)','image+italic'],
      ['`**not bold**`','code literal'],
      ['**alpha *beta* gamma**','bold+italic inner'],
    ])await modeStableCase(src,label);
  });

  // 20. Unicode / 序列化
  msg('Unicode/序列化','emoji/代理对/组合字符/零宽/制表/CRLF/BOM','canonical 与 DOM 稳定',async()=>{
    for(const [src,want,label] of [
      ['alpha 😀 beta','alpha 😀 beta','emoji'],
      ['👨‍👩‍👧‍👦 family','👨‍👩‍👧‍👦 family','ZWJ family'],
      ['e\u0301','e\u0301','combining accent'],
      ['a\u200Bb','a\u200Bb','zero width space'],
      ['a\tb','a\tb','tab'],
      ['a\r\n\r\nb','a\n\nb','CRLF'],
      ['\uFEFFalpha','alpha','BOM'],
    ]){load(src);eq('Unicode/序列化',label,'canonical',want,mdTail());}
    load('| a \\| b | c |\n| --- | --- |\n| 1 | 2 |');
    eq('Unicode/序列化','表格转义竖线','保留 \\|','| a \\| b | c |\n| --- | --- |\n| 1 | 2 |',mdTail());
    load('```\n😀\n```');
    eq('Unicode/序列化','代码块 emoji','原样保留','```\n😀\n```',mdTail());
    const long='x'.repeat(12000);load(long);
    eq('Unicode/序列化','12k 超长单行','长度不截断',12000,mdTail().length);
  });

  // 21. 大文档与滚动性能
  msg('大文档/滚动','10k 块加载/模式切换/底部滚动','性能与位置',async()=>{
    const huge=Array.from({length:10000},(_,i)=>'line '+i+' 中文内容').join('\n\n');
    const t0=performance.now();load(huge);await settle();const loadMs=performance.now()-t0;
    eq('大文档/滚动','10k 块加载','块数 10000',10000,vb().length);
    ok('大文档/滚动','10k 块加载耗时','< 60000ms（整套 headless 回归放宽）',loadMs<60000,loadMs.toFixed(0)+'ms');
    const last=vb()[9999];last.scrollIntoView({block:'end'});await settle();
    const t1=performance.now();A.toggleSource();await settle();A.toggleSource();await settle();
    const switchMs=performance.now()-t1;
    ok('大文档/滚动','10k 块双切耗时','< 5000ms',switchMs<5000,switchMs.toFixed(0)+'ms');
    const rect=last.getBoundingClientRect();
    ok('大文档/滚动','底部滚动位置恢复','最后块仍在视口附近',rect.top<W.innerHeight+200&&rect.bottom>-200,Math.round(rect.top)+'/'+W.innerHeight);
  });

  msg('大文档/滚动','1MB 文档/长距离跨块选区/撤销栈','大文本与端点',async()=>{
    let big='';for(let i=0;i<12000;i++)big+='para '+i+' '+('x'.repeat(80))+'\n\n';
    const t0=performance.now();load(big);await settle();const ms=performance.now()-t0;
    ok('大文档/滚动','1MB 文档加载','完成且 < 8000ms',ms<8000,ms.toFixed(0)+'ms');
    ok('大文档/滚动','1MB 文档长度','canonical > 900k',mdTail().length>900000,mdTail().length);
    const b0=vb()[0],b1=vb()[vb().length-1];
    A.setCaret(b0,0,0);A.setCaret(b0,0,mdTail().length);S().activeBlock=b0;
    // 用真实 Range 覆盖首个到最后一个块，验证书签不丢失终点
    const n0=firstTextNode(b0),n1=firstTextNode(b1);
    const r=D.createRange();r.setStart(n0,0);r.setEnd(n1,n1.nodeValue.length);
    const sel=W.getSelection();sel.removeAllRanges();sel.addRange(r);
    const bm=A.visibleCanonicalBookmark();
    A.toggleSource();await settle();
    eq('大文档/滚动','长距离跨块选区→源码','起点 0',0,ta.selectionStart);
    ok('大文档/滚动','长距离跨块选区→源码','终点在文末',ta.selectionEnd>900000,ta.selectionEnd);
    A.toggleSource();await settle();
    const back=A.visibleCanonicalBookmark();
    eq('大文档/滚动','长距离跨块选区回渲染','起点 0',0,back.start);
    ok('大文档/滚动','长距离跨块选区回渲染','终点保持',back.end>900000,back.end);
  });

  // 22. 真实剪贴板/拖放（合成 ClipboardEvent/DataTransfer，非系统剪贴板）
  function makeDT(data){
    const dt=new DataTransfer();
    if(data.text!=null)dt.setData('text/plain',data.text);
    if(data.html!=null)dt.setData('text/html',data.html);
    if(data.uri!=null)dt.setData('text/uri-list',data.uri);
    return dt;
  }
  function synPaste(data,target=editor){
    const e=new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(e,'clipboardData',{value:makeDT(data)});
    target.dispatchEvent(e);
  }
  function synDrop(data,target=editor){
    const e=new Event('drop',{bubbles:true,cancelable:true});
    Object.defineProperty(e,'dataTransfer',{value:makeDT(data)});
    target.dispatchEvent(e);
  }

  msg('剪贴板/拖放','富文本/嵌套列表/表格/图片/代码/XSS','paste DataTransfer → Markdown',async()=>{
    load('alpha');focusBlock(0,5);synPaste({html:'<p>Hello <b>world</b></p>'});await settle();
    eq('剪贴板/拖放','Word 加粗富文本','行内粘贴','alphaHello **world**',mdTail());
    load('alpha');focusBlock(0,5);synPaste({html:'<ul><li>one<ul><li>two</li></ul></li></ul>'});await settle();
    eq('剪贴板/拖放','飞书/网页嵌套列表','列表粘连','alpha\n\n- one\n  - two',mdTail());
    load('alpha');focusBlock(0,5);synPaste({html:'<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>'});await settle();
    eq('剪贴板/拖放','HTML 表格','转 Markdown 表格','alpha\n\n| A | B |\n| --- | --- |\n| 1 | 2 |',mdTail());
    load('alpha');focusBlock(0,5);synPaste({html:'<img src="https://example.com/x.png" alt="x">'});await settle();
    eq('剪贴板/拖放','图片 HTML','保留路径/alt','alpha![x](https://example.com/x.png)',mdTail());
    load('alpha');focusBlock(0,5);synPaste({html:'<pre><code>a &lt; b</code></pre>'});await settle();
    eq('剪贴板/拖放','代码块字面量','不执行 HTML','alpha\n\n```\na < b\n```',mdTail());
    load('alpha');focusBlock(0,5);synPaste({html:'<img src=x onerror=alert(1)><script>alert(1)<\/script><p>safe</p>'});await settle();
    ok('剪贴板/拖放','XSS HTML 清洗','无 script/onerror 节点',!q('#editor script')&&!q('#editor [onerror]'),q('#editor').innerHTML.slice(0,160));
  });

  msg('剪贴板/拖放','纯文本/源码模式/拖放文本与图片 URI','事件入口',async()=>{
    load('alpha');focusBlock(0,5);synPaste({text:'a\n\nb'});await settle();
    eq('剪贴板/拖放','纯文本段落粘贴','段落切分','alphaa\n\nb',mdTail());
    load('alpha');A.toggleSource();await settle();taSet(5);const before=ta.value;
    const e=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(e,'clipboardData',{value:makeDT({text:'ZZ'})});ta.dispatchEvent(e);await settle();
    eq('剪贴板/拖放','源码 textarea paste 不被渲染 handler 接管','值不变（交给原生）',before,ta.value);
    A.toggleSource();await settle();
    load('alpha');focusBlock(0,5);synDrop({text:'DROP'});await settle();
    eq('剪贴板/拖放','拖放纯文本','插入到光标','alphaDROP',mdTail());
    load('alpha');focusBlock(0,5);synDrop({uri:'https://example.com/y.png'});await settle();
    eq('剪贴板/拖放','拖放图片 URI','生成图片语法','alpha![](https://example.com/y.png)',mdTail());
    load('alpha');const n=firstTextNode(vb()[0]);const r=D.createRange();r.setStart(n,1);r.setEnd(n,4);const sel=W.getSelection();sel.removeAllRanges();sel.addRange(r);S().activeBlock=vb()[0];
    synDrop({text:'http://example.com'});await settle();
    eq('剪贴板/拖放','拖放 URL 替换选区','纯 URL','ahttp://example.coma',mdTail());
  });

  // 23. 移动端触摸/软键盘（headless 只能验证事件不破坏状态，真实手势/软键盘需真机）
  msg('移动端触摸/软键盘','合成触摸事件与源码组合输入','无崩溃/不误改文本',async()=>{
    load('alpha beta');
    const b=vb()[0],n=firstTextNode(b);
    const touch=new W.Touch({identifier:1,target:b,clientX:10,clientY:10});
    const ts=new W.TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[touch],changedTouches:[touch]});ts.preventDefault();
    b.dispatchEvent(ts);
    const te=new W.TouchEvent('touchend',{bubbles:true,cancelable:true,touches:[],changedTouches:[touch]});te.preventDefault();
    b.dispatchEvent(te);
    await settle();
    ok('移动端触摸/软键盘','touchstart/end 合成事件链','无异常（真实手势/选择手柄需真机）',true,'DOM='+editor.textContent.slice(0,40));
    ok('移动端触摸/软键盘','touch 事件后 editor 仍存在','DOM 未崩溃',!!D.getElementById('editor'),'editor='+!!D.getElementById('editor'));
    const pe=new W.PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',clientX:10,clientY:10});pe.preventDefault();
    n.parentElement.dispatchEvent(pe);await settle();
    ok('移动端触摸/软键盘','pointerdown 触摸事件链','无异常（真实点选需真机）',true,'DOM='+editor.textContent.slice(0,40));
    ok('移动端触摸/软键盘','pointer 事件后 editor 仍存在','DOM 未崩溃',!!D.getElementById('editor'),'editor='+!!D.getElementById('editor'));
    A.toggleSource();await settle();taSet(5);compStart();ta.value='alpha中';ta.setSelectionRange(6,6);
    ta.dispatchEvent(inputEvent('input',{inputType:'insertCompositionText',data:'中'}));compEnd('中');await settle();
    eq('移动端触摸/软键盘','移动端源码 textarea 组合输入','alpha中', 'alpha中',mdTail());
  });
  setModeMatrixSuite('');
})();
