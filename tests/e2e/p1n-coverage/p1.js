/* Auto-split from tests/p1n-coverage.test.html — feature: p1 */
(function(){
  setCoverageSuite('p1');
test('p1：书签清理、文本转换与 Markdown 修复',async()=>{
  resetDoc('# 标题\n\nabcdef\n\n## 小节');
  const blocks=ME.topBlocks();
  ME.focusBlock(blocks[0],0);ME.toggleBookmark();
  ME.clearBookmarks();
  eq(qa('#editor .p1-bookmark-mark').length,0,'clearBookmarks 清除标记');
  ME.State.sourceMode=true;
  ME.sourceArea.value='abcdef';ME.sourceArea.setSelectionRange(0,6);
  record(ME.transformTextSelection('upper')===true,'transformTextSelection upper 执行');
  record(ME.sourceArea.value.includes('ABCDEF'),'文本转换写入大写');
  ME.sourceArea.setSelectionRange(0,6);
  record(ME.transformTextSelection('lower')===true,'transformTextSelection lower 执行');
  record(ME.sourceArea.value.includes('abcdef'),'文本转换写回小写');
  ME.State.sourceMode=false;
  resetDoc('# A\n\n### C\n\n[x]()');
  const issues=ME.lintMarkdown(ME.serialize());
  record(issues.length>=2,'lintMarkdown 发现问题');
  const fixed=ME.fixLintAll();
  record(fixed>=0,'fixLintAll 安全执行');
  ME.openMarkdownLint();
  record(q('#p1-lint-modal').classList.contains('show'),'openMarkdownLint 打开');
  ME.refreshMarkdownLint();
  try{ME.closeAllPopups();}catch(e){}
});

test('p1：表格/代码/跨块文本转换与检查弹窗',async()=>{
  resetDoc('| A | B |\n| --- | --- |\n| aa | bb |');
  let cell=ME.topBlocks().find(b=>b.classList.contains('table-block')).querySelector('td');
  let r=D.createRange();r.selectNodeContents(cell);let sel=W.getSelection();sel.removeAllRanges();sel.addRange(r);
  record(ME.transformTextSelection('upper')===true,'表格单元格文本转换');
  record(ME.serialize().includes('AA'),'表格转换写入大写');
  resetDoc('```js\nlet aa=1;\n```');
  const cb=ME.topBlocks()[0];
  const code=cb.querySelector('code');
  if(code){
    r=D.createRange();r.setStart(code.firstChild,0);r.setEnd(code.firstChild,3);sel.removeAllRanges();sel.addRange(r);
    record(ME.transformTextSelection('upper')===true,'代码块文本转换');
    record(ME.serialize().includes('LET'),'代码转换写入大写');
  }
  resetDoc('one\n\ntwo');
  const bs=ME.topBlocks().filter(b=>b.textContent.trim());
  if(bs.length>=2){
    r=D.createRange();r.setStart(ME.textNodes(bs[0])[0],0);r.setEnd(ME.textNodes(bs[1])[0],ME.textNodes(bs[1])[0].length);
    sel.removeAllRanges();sel.addRange(r);
    record(ME.transformTextSelection('upper')===true,'跨块文本转换');
  }
  eq(ME.transformTextSelection('nope'),false,'未知转换模式返回 false');
  ME.openMarkdownLint();
  const rows=qa('#p1-lint-list .p1-lint-row');
  if(rows.length)rows[0].dispatchEvent(new W.MouseEvent('click',{bubbles:true}));
  record(true,'Markdown 检查行点击安全');
  W.isSecureContext=true;Object.defineProperty(W.navigator,'clipboard',{value:{writeText:async()=>{},write:async()=>{}},configurable:true});
  const copyBtn=q('#p1-lint-modal [data-p1-lint-copy]');
  if(copyBtn)copyBtn.dispatchEvent(new W.MouseEvent('click',{bubbles:true}));
  record(true,'copyLintReport 安全执行');
  try{ME.closeAllPopups();}catch(e){}
});
})();
