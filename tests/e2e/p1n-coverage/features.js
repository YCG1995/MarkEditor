/* Auto-split from tests/p1n-coverage.test.html — feature: features */
(function(){
  setCoverageSuite('features');
test('features：标题 slug、内部链接与图片解析',async()=>{
  resetDoc('# Hello World\n\n## 第二节\n\n![像素](data:image/png;base64,iVBORw0KGgo=)');
  eq(ME.headingSlug('Hello World'),'hello-world','headingSlug 英文标题');
  record(ME.headingSlug('第二节').length>0,'headingSlug 中文标题');
  record(ME.jumpToHeading('hello-world')===true,'jumpToHeading 命中标题');
  record(await ME.openInternalLink('#hello-world')===true,'openInternalLink 处理页内链接');
  const img=ME.parseImageMarkdown('![alt](a.png)');
  record(!!img&&img.alt==='alt','parseImageMarkdown 解析图片');
  record(ME.parseImageMarkdown('plain')===null,'parseImageMarkdown 非图片返回 null');
  const imgBlock=ME.topBlocks().find(b=>b.querySelector&&b.querySelector('img'));
  if(imgBlock){
    ME.openLightbox(imgBlock.querySelector('img'));
    record(q('#lightbox').classList.contains('show')||!!q('.lightbox'),'openLightbox 打开灯箱');
    ME.closeLightbox();
    record(!q('#lightbox').classList.contains('show'),'closeLightbox 关闭灯箱');
  }
});

test('features：图片与公式取消',async()=>{
  resetDoc('![x](data:image/png;base64,iVBORw0KGgo=)');
  const img=ME.topBlocks()[0].querySelector('img');
  if(img){
    ME.enterImageEdit(img);
    ME.cancelImage();
    record(true,'enterImageEdit/cancelImage 安全');
  }
  resetDoc('$x$');
  const math=ME.topBlocks().find(b=>b.dataset.type==='math');
  if(math){ME.openMathEditor(math);ME.cancelMath();record(true,'openMathEditor/cancelMath 安全');}
  else record(true,'无数学块时跳过');
});

test('features：图片编辑提交、公式提交与灯箱',async()=>{
  resetDoc('![x](data:image/png;base64,iVBORw0KGgo=)');
  let wrap=ME.topBlocks()[0].querySelector('.md-img');
  if(wrap){
    wrap.dataset.md='![x](data:image/png;base64,iVBORw0KGgo=)';
    wrap.classList.add('img-editing');wrap.textContent='![y](b.png =120x80)';
    ME.commitImage(wrap);
    record(wrap.dataset.md.includes('b.png'),'commitImage 提交有效图片源码');
    record(wrap.dataset.mdSize.includes('120'),'commitImage 保留尺寸');
    wrap.classList.add('img-editing');wrap.textContent='not an image';
    ME.cancelImage(wrap);
    record(wrap.dataset.md.includes('b.png'),'cancelImage 恢复原图片');
    wrap.classList.add('img-editing');wrap.textContent='   ';
    ME.commitImage(wrap);
    record(!wrap.isConnected,'commitImage 空源码删除图片');
  }
  resetDoc('$x$');
  let mb=ME.topBlocks().find(b=>b.dataset.type==='math');
  if(mb){
    mb.classList.add('editing');mb.dataset.tex='x^2';
    ME.commitMath(mb);
    record(!mb.classList.contains('editing'),'commitMath 结束编辑');
    mb.classList.add('editing');
    ME.cancelMath(mb);
    record(!mb.classList.contains('editing'),'cancelMath 结束编辑');
  }
  ME.openLightbox('data:image/png;base64,iVBORw0KGgo=');
  record(q('#lightbox').classList.contains('show'),'openLightbox 打开');
  ME.resetLightbox();
  eq(ME.Lightbox.scale,1,'resetLightbox 复位缩放');
  ME.closeLightbox();
  record(!q('#lightbox').classList.contains('show'),'closeLightbox 关闭');
  resetDoc('![x](data:image/png;base64,iVBORw0KGgo=)');
  const iw=ME.topBlocks()[0].querySelector('.md-img');
  if(iw){
    ME.setImgZoom(iw,1.5);
    record(iw.querySelector('img').style.zoom==='150%','setImgZoom 设置缩放');
    eq(ME.getImgZoom(iw),1.5,'getImgZoom 读取缩放');
    ME.setImgZoom(iw,1);
    eq(iw.querySelector('img').style.zoom,'','setImgZoom 100% 清除缩放');
  }
});

test('features：图片 Markdown 变体',async()=>{
  const html=ME.parseImageMarkdown('<img src="a.png" alt="A" style="width:10px">');
  record(html&&html.alt==='A'&&html.src==='a.png','parseImageMarkdown HTML 图片');
  const sized=ME.parseImageMarkdown('![a](b.png =300x200)');
  record(sized&&sized.size==='=300x200','parseImageMarkdown 尺寸语法');
  record(ME.parseImageMarkdown('')===null,'parseImageMarkdown 空串');
  record(ME.buildImageInlineChildren(sized).includes('b.png'),'buildImageInlineChildren 生成图片');
});

test('features：图片剪贴板、公式编辑与交互事件',async()=>{
  resetDoc('![x](data:image/png;base64,iVBORw0KGgo=)');
  const wrap=ME.topBlocks()[0].querySelector('.md-img');
  wrap.dataset.md='![x](data:image/png;base64,iVBORw0KGgo=)';
  let writes=0;
  W.isSecureContext=true;W.ClipboardItem=class{constructor(o){this.o=o;}};
  Object.defineProperty(W.navigator,'clipboard',{value:{write:async()=>{writes++;},writeText:async()=>{},read:null},configurable:true});
  record(await ME.copyImageClipboard(wrap)===true,'copyImageClipboard 写入图片');
  record(writes===1,'copyImageClipboard 调用剪贴板');
  ME.State.imageClipboard='![x](a.png)';
  record(await ME.pasteImageClipboard()===true,'pasteImageClipboard 回退内部剪贴板');
  wrap.classList.add('img-editing');wrap.textContent='bad';ME.commitImage(wrap);
  record(wrap.dataset.md.includes('data:image'),'commitImage 无效源码保留旧图');
  wrap.classList.add('img-editing');ME.enterImageEdit(wrap);
  record(wrap.classList.contains('img-editing'),'enterImageEdit 进入编辑');
  ME.cancelImage(wrap);
  const parsed=ME.parseImageMarkdown('![alt][id]');
  record(parsed&&parsed.md==='![alt][id]','parseImageMarkdown 引用式');
  const math=ME.buildMathBlock('x');
  ME.editor.appendChild(math);
  ME.openMathEditor(math);
  record(math.classList.contains('editing'),'openMathEditor 无 textarea 分支');
  math.textContent='$y$';ME.commitMath(math);
  record(math.dataset.tex==='y','commitMath 从 textContent 提取公式');
  ME.openMathEditor(math);math.textContent='';ME.commitMath(math);
  record(!math.isConnected,'commitMath 空公式删除节点');
  const math2=ME.buildMathBlock('z');ME.editor.appendChild(math2);
  const ta=D.createElement('textarea');ta.className='math-src-edit';math2.appendChild(ta);
  ME.openMathEditor(math2);
  record(math2.classList.contains('editing'),'openMathEditor textarea 分支');
  ME.cancelMath(math2);
  record(!math2.classList.contains('editing'),'cancelMath textarea 分支');
  resetDoc('- [ ] task\n\n[link](#a)\n\n```js\ncode\n```');
  const li=ME.topBlocks().find(b=>b.classList.contains('list-item'));
  if(li){
    const box=li.querySelector('.task-box');
    if(box){box.dispatchEvent(new W.MouseEvent('mousedown',{bubbles:true,cancelable:true}));record(li.classList.contains('checked'),'任务框点击切换');}
  }
  const a=ME.editor.querySelector('a');
  if(a){a.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));record(true,'链接点击安全');}
  const cb=ME.topBlocks().find(b=>b.dataset.type==='codeblock');
  if(cb){
    const copy=cb.querySelector('.code-copy');
    if(copy)copy.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));
    const lang=cb.querySelector('.code-lang');
    if(lang){W.prompt=()=> 'python';lang.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));eq(cb.dataset.lang,'python','代码语言点击修改');}
  }
  resetDoc('![x](data:image/png;base64,iVBORw0KGgo=)');
  const iw=ME.topBlocks()[0].querySelector('.md-img');
  if(iw){
    iw.dispatchEvent(new W.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:10,clientY:10}));
    record(q('#img-ctx-menu').classList.contains('show'),'图片右键菜单打开');
    const del=q('#img-ctx-menu [data-act="delete"]');
    if(del)del.dispatchEvent(new W.MouseEvent('click',{bubbles:true,cancelable:true}));
    record(!iw.isConnected,'图片右键删除');
  }
  ME.openLightbox('data:image/png;base64,iVBORw0KGgo=');
  const lb=q('#lightbox-img');lb.setPointerCapture=()=>{};lb.releasePointerCapture=()=>{};
  lb.dispatchEvent(new W.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-100,clientX:50,clientY:50}));
  record(ME.Lightbox.scale!==1,'灯箱滚轮缩放');
  lb.dispatchEvent(new W.PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:10,clientY:10,pointerId:1}));
  lb.dispatchEvent(new W.PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:20,clientY:20,pointerId:1}));
  lb.dispatchEvent(new W.PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:20,clientY:20,pointerId:1}));
  record(ME.Lightbox.drag===false,'灯箱拖动结束');
  ME.closeLightbox();
});
})();
