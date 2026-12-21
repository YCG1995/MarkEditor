/* Auto-split from tests/p1n-coverage.test.html — feature: p0 */
(function(){
  setCoverageSuite('p0');
test('p0：阅读视图、页宽、排版与折叠',async()=>{
  resetDoc('# H\n\n中文abc\n\n![x](data:image/png;base64,iVBORw0KGgo=)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
  ME.toggleReadOnly(true);
  record(ME.State.view.readOnly===true&&D.body.classList.contains('p0-readonly'),'toggleReadOnly 开启只读');
  record(ME.editor.contentEditable==='false','只读模式禁用编辑区');
  eq(ME.formatDocument(),false,'只读模式拒绝排版');
  ME.toggleReadOnly(false);
  record(ME.editor.contentEditable==='true','退出只读恢复编辑');
  ME.toggleNoImage(true);
  record(D.body.classList.contains('p0-no-image'),'toggleNoImage 隐藏图片');
  record(!!ME.topBlocks().find(b=>b.querySelector('.md-img'))?.querySelector('.md-img')?.dataset.alt,'隐藏图片保留 alt');
  ME.toggleNoImage(false);
  ME.toggleBlur(true);
  record(D.body.classList.contains('p0-blur'),'toggleBlur 开启模糊');
  ME.toggleBlur(false);
  ME.toggleRightOutline(true);
  record(q('#right-outline').classList.contains('show'),'toggleRightOutline 打开大纲');
  ME.refreshRightOutline();
  ME.toggleRightOutline(false);
  ME.setPageWidthPx(9999);
  eq(ME.State.pageWidthPx,1500,'setPageWidthPx 上限');
  ME.setPageWidthPx(1);
  eq(ME.State.pageWidthPx,560,'setPageWidthPx 下限');
  resetDoc('中文abc测试');
  eq(ME.formatDocument(),true,'formatDocument 优化中英混排');
  record(ME.serialize().includes('中文 abc'),'formatDocument 插入空格');
  eq(ME.formatDocument(),false,'formatDocument 无变化返回 false');
  resetDoc('![x](data:image/png;base64,iVBORw0KGgo=)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
  ME.ensureCollapseControls();
  const iw=ME.topBlocks().find(b=>b.querySelector('.md-img')).querySelector('.md-img');
  ME.toggleImageCollapse(iw);
  record(iw.classList.contains('p0-img-collapsed'),'toggleImageCollapse 折叠');
  const tb=ME.topBlocks().find(b=>b.classList.contains('table-block'));
  if(tb){ME.toggleTableCollapse(tb);record(tb.classList.contains('table-collapsed'),'toggleTableCollapse 折叠');}
  ME.collapseAllBlocks(true);
  record(iw.classList.contains('p0-img-collapsed'),'collapseAllBlocks 折叠图片');
  ME.collapseAllBlocks(false);
  record(!iw.classList.contains('p0-img-collapsed'),'collapseAllBlocks 展开图片');
});

test('p0：模板与快捷键',async()=>{
  resetDoc('# 模板正文');
  ME.openTemplateModal();
  record(q('#p0-template-modal').classList.contains('show'),'openTemplateModal 打开');
  W.prompt=()=> '单元模板';
  record(ME.saveCurrentTemplate()===true,'saveCurrentTemplate 保存');
  record((W.localStorage.getItem('me-p0-templates')||'').includes('单元模板'),'模板写入 localStorage');
  W.confirm=()=>true;
  record(ME.applyTemplate({name:'空白',filename:'空白',md:'# 新模板'})===true,'applyTemplate 应用模板');
  record(ME.serialize().includes('新模板'),'模板正文载入');
  ME.openHotkeyModal();
  record(q('#hotkey-modal, #p0-hotkey-modal')!==null,'openHotkeyModal 打开');
  record(ME.setCommandHotkey('bold','Ctrl+Alt+B')===true,'setCommandHotkey 设置');
  ME.applyHotkeyOverrides();
  ME.resetCommandHotkey('bold');
  record(true,'resetCommandHotkey 安全');
  try{ME.closeAllPopups();}catch(e){}
});

test('p0：右侧大纲四种数据源与跳转',async()=>{
  resetDoc('# H1\n\n![x](data:image/png;base64,iVBORw0KGgo=)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```js\ncode\n```\n\n```mermaid\ngraph TD; A-->B;\n```');
  ME.toggleRightOutline(true);
  await sleep(150);
  const tabs=qa('#right-outline .p0-ro-tab');
  for(const tab of tabs){tab.dispatchEvent(new W.MouseEvent('click',{bubbles:true}));await sleep(120);}
  record(qa('#right-outline .p0-ro-item').length>0,'右侧大纲生成条目');
  const items=qa('#right-outline .p0-ro-item');
  if(items.length)items[0].dispatchEvent(new W.MouseEvent('click',{bubbles:true}));
  ME.State.sourceMode=true;ME.sourceArea.value='# A\n## B';ME.refreshRightOutline();await sleep(150);
  const srcItems=qa('#right-outline .p0-ro-item');
  if(srcItems.length)srcItems[0].dispatchEvent(new W.MouseEvent('click',{bubbles:true}));
  ME.State.sourceMode=false;ME.toggleRightOutline(false);
  record(true,'源码模式大纲跳转安全');
});
})();
