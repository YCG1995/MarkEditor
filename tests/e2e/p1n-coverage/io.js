/* Auto-split from tests/p1n-coverage.test.html — feature: io */
(function(){
  setCoverageSuite('io');
test('io：新建、欢迎页与文件选择',async()=>{
  resetDoc('old');
  W.confirm=()=>true;
  ME.fileNew();
  eq(ME.State.filename,'untitled.md','fileNew 重置文件名');
  ME.loadWelcome();
  record(D.body.classList.contains('welcome-doc'),'loadWelcome 标记欢迎页');
  ME.setWelcomeDoc(false);
  record(!D.body.classList.contains('welcome-doc'),'setWelcomeDoc 关闭标记');
  const fh=makeFileHandle('picked.md','# picked');
  W.showOpenFilePicker=async()=>[fh];
  await ME.fileOpenFile();
  eq(ME.State.filename,'picked.md','fileOpenFile 打开文件');
  const root=makeDirHandle('ws-root',[makeFileHandle('a.md','# A')]);
  W.showDirectoryPicker=async()=>root;
  await ME.fileOpen();
  eq(ME.State.workspaceRoot,root,'fileOpen 打开工作区');
  ME.pickImage();
  record(true,'pickImage 安全触发');
});

test('io：导出装配与图片去重',async()=>{
  resetDoc('# 导出\n\n正文\n\n![x](data:image/png;base64,iVBORw0KGgo=)');
  const html=await ME.buildEditableHtml();
  record(typeof html==='string'&&html.includes('me-export-doc'),'buildEditableHtml 生成离线 HTML');
  record(html.includes('me-config'),'buildEditableHtml 写入视图配置');
  const body='<img src="data:image/png;base64,AAA">';
  const one=ME.dedupExportImages('![a](data:image/png;base64,AAA)',body);
  record(one.ok===true&&one.md.includes('me-img://0'),'dedupExportImages 替换唯一图片');
  const two=ME.dedupExportImages('![a](data:image/png;base64,AAA)\n\n![b](data:image/png;base64,BBB)',body);
  record(two.ok===false&&two.md.includes('data:image'),'dedupExportImages 数量不匹配时回退');
  const none=ME.dedupExportImages('plain',body);
  record(none.count===1,'dedupExportImages 无 Markdown 图片时计数');
  const ns=D.createElement('noscript');ns.innerHTML='<img src="data:image/png;base64,AAA">';D.body.appendChild(ns);
  eq(ME.restoreExportImages('![a](me-img://0)'),'![a](data:image/png;base64,AAA)','restoreExportImages 还原占位');
  ns.remove();
  const fallback=ME.buildNoscriptFallback('<p>ok</p>');
  record(fallback.includes('ok')&&fallback.includes('<noscript'),'buildNoscriptFallback 生成静态兜底');
  ME.exportHtml();
  record(true,'exportHtml 安全执行');
  await ME.exportDocx();
  record(true,'exportDocx 安全执行');
  await ME.exportWord();
  record(true,'exportWord 安全执行');
});
})();
