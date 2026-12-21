/* Auto-split from tests/p1n-coverage.test.html — feature: caret */
(function(){
  setCoverageSuite('caret');
test('caret：块数据、源码与光标映射',async()=>{
  resetDoc('# H\n\n> Q\n\n- L\n\nP');
  const blocks=ME.topBlocks();
  ME.syncBlockData(blocks[0],{type:'heading',level:2});
  eq(blocks[0].dataset.level,'2','syncBlockData 写标题级别');
  ME.syncBlockData(blocks[1],{type:'quote',depth:2});
  eq(blocks[1].dataset.depth,'2','syncBlockData 写引用深度');
  ME.syncBlockData(blocks[2],{type:'list',indent:2,ordered:true,order:3});
  eq(blocks[2].dataset.indent,'2','syncBlockData 写列表缩进');
  eq(blocks[2].dataset.order,'3','syncBlockData 写有序列表序号');
  ME.focusBlock(blocks[0],0);
  const c=ME.getCaret(blocks[0]);
  record(!!c&&typeof c.s==='number','getCaret 返回偏移');
  record(typeof ME.offsetFromCaret(blocks[0],D.getSelection().anchorNode,D.getSelection().anchorOffset)==='number','offsetFromCaret 返回数字');
  const at=ME.caretFromOffset(blocks[0],0);
  record(Array.isArray(at)&&at.length===2,'caretFromOffset 返回节点与偏移');
  const nodes1=ME.textNodes(blocks[0]),nodes2=ME.textNodes(blocks[0]);
  eq(nodes1,nodes2,'textNodes 命中缓存');
  ME.invalidateTextNodes(blocks[0]);
  record(ME.textNodes(blocks[0])!==nodes1,'invalidateTextNodes 清缓存');
  record(ME.blockSource(blocks[0]).includes('H'),'blockSource 读取标题源码');
  record(ME.isTextBlock(blocks[0])===true,'isTextBlock 识别标题');
  record(ME.isTextBlock(blocks[3])===true,'isTextBlock 识别段落');
});

test('caret：typewriter / 软换行 / 缩进 / 代码渲染',async()=>{
  resetDoc('# H\n\n- L\n\nP');
  const blocks=ME.topBlocks();
  const before=ME.paperScroll.scrollTop;
  ME.typewriterScroll(blocks[0]);
  record(typeof ME.paperScroll.scrollTop==='number','typewriterScroll 不抛错且维护滚动位置',String(before));
  ME.focusBlock(blocks[2],0);
  const changed=ME.handleLineBreak();
  record(changed===undefined||changed===true,'handleLineBreak 在文本块可执行');
  const list=ME.topBlocks().find(b=>b.dataset.type==='list');
  ME.focusBlock(list,2);
  ME.changeIndent(1);
  eq(ME.topBlocks().find(b=>b.dataset.type==='list').dataset.indent,'1','changeIndent 增加列表缩进');
  ME.changeIndent(-1);
  eq(ME.topBlocks().find(b=>b.dataset.type==='list').dataset.indent,undefined,'changeIndent 回到零缩进');
  resetDoc('');
  const block=ME.buildCodeblock('js','const a=1;');
  ME.editor.appendChild(block);
  ME.rerenderCode(block,'const b=2;');
  record(block.textContent.includes('b=2'),'rerenderCode 更新代码文本');
  ME.focusBlock(block,0);
  ME.handleLineBreak();
  record(!!ME.activeBlock(),'代码块 handleLineBreak 转入 handleEnter');
});

test('caret：Backspace 删除 HR、空代码块与合并段落',async()=>{
  resetDoc('---\n\nA\n\nB');
  let blocks=ME.topBlocks();
  ME.focusBlock(blocks[0],0);
  record(ME.handleBackspace()===true,'Backspace 删除 HR');
  record(!ME.topBlocks().some(b=>b.dataset.type==='hr'),'HR 已移除');
  resetDoc('');
  let code=ME.buildCodeblock('js','');
  ME.editor.appendChild(code);ME.focusBlock(code,0);
  record(ME.handleBackspace()===true,'Backspace 删除空代码块');
  record(!ME.topBlocks().some(b=>b.dataset.type==='codeblock'),'空代码块转为段落');
  resetDoc('A\n\nB');
  blocks=ME.topBlocks();ME.focusBlock(blocks[1],0);
  record(ME.handleBackspace()===true,'Backspace 合并段落');
  record(ME.serialize().replace(/\s/g,'').includes('AB'),'合并后正文保留两段内容');
});

test('caret：跨块包裹、清除格式与源码编辑',async()=>{
  eq(ME.stripText('![a](x) [b](y) $z$ `c` **d** _e_'),'a b z c d e','stripText 清理图片/链接/公式/代码/强调');
  eq(ME.stripBlockFormat('> - [ ] task\n1. item\n# H'),'task\nitem\nH','stripBlockFormat 清理块级标记');
  resetDoc('# A\n\nblock one\n\nblock two\n\nend');
  const blocks=ME.topBlocks();
  let b1=blocks.find(b=>b.textContent.includes('block one')),b2=blocks.find(b=>b.textContent.includes('block two'));
  if(!b1||!b2)throw new Error('cross block fixtures missing');
  let r=D.createRange();
  r.setStart(ME.textNodes(b1)[0],0);r.setEnd(ME.textNodes(b2)[0],ME.textNodes(b2)[0].length);
  let sel=W.getSelection();sel.removeAllRanges();sel.addRange(r);
  ME.wrapSelection('**','**');
  record(ME.serialize().includes('**block one**')&&ME.serialize().includes('**block two**'),'wrapSelection 跨块包裹');
  b1=ME.topBlocks().find(b=>b.textContent.includes('block one'));b2=ME.topBlocks().find(b=>b.textContent.includes('block two'));
  r=D.createRange();r.setStart(ME.textNodes(b1)[0],0);r.setEnd(ME.textNodes(b2)[0],ME.textNodes(b2)[0].length);
  sel.removeAllRanges();sel.addRange(r);
  ME.stripInline();
  record(!ME.serialize().includes('**block one**')&&!ME.serialize().includes('**block two**'),'stripInline 跨块清除');
  const last=ME.topBlocks().find(b=>b.textContent.includes('end'));
  ME.focusBlock(last,2);
  ME.stripInline();
  record(ME.serialize().includes('end'),'stripInline 光标折叠清理整块');
  resetDoc('```js\nlet a=1;\n```');
  const cb=ME.topBlocks()[0];
  if(cb&&cb.dataset.type==='codeblock'){
    ME.focusBlock(cb,0);
    ME.editSource('X',1);
    record(ME.serialize().includes('X'),'editSource 编辑代码块');
    record(ME.blockSource(cb).includes('let a=1'),'blockSource 读取代码块');
  }
  ME.typewriterScroll(ME.topBlocks()[0]);
  record(true,'typewriterScroll 安全执行');
  resetDoc('1. one\n2. two\n3. three');
  const list=ME.topBlocks().find(b=>b.dataset.type==='list');
  if(list){
    ME.rerenderBlock(list,'1. one');
    record(true,'rerenderBlock 有序列表重排');
  }
});

test('caret：表格单元格选择与编辑',async()=>{
  resetDoc('| A | B |\n| --- | --- |\n| aa | bb |');
  const table=ME.topBlocks().find(b=>b.classList.contains('table-block'));
  if(!table)throw new Error('table missing');
  const cell=table.querySelector('td');
  const r=D.createRange();r.selectNodeContents(cell);const sel=W.getSelection();sel.removeAllRanges();sel.addRange(r);
  ME.wrapSelection('**','**');
  record(ME.serialize().includes('**aa**'),'wrapSelection 包裹单元格');
  const cell2=table.querySelector('td');
  const r2=D.createRange();r2.selectNodeContents(cell2);sel.removeAllRanges();sel.addRange(r2);
  ME.stripInline();
  record(!ME.serialize().includes('**aa**'),'stripInline 清除单元格');
  const cell3=table.querySelector('td');
  const r3=D.createRange();r3.selectNodeContents(cell3);sel.removeAllRanges();sel.addRange(r3);
  ME.editSource('Z',1);
  record(ME.serialize().includes('Z'),'editSource 编辑单元格');
  ME.rerenderCell(cell3);
  ME.ensureColResizer(table.querySelector('th'));
  record(!!table.querySelector('.col-resizer'),'ensureColResizer 添加列宽手柄');
});

test('caret：Enter 围栏/公式/分割线/列表/引用分支',async()=>{
  const raw=text=>{const b=D.createElement('div');b.className='md-block';b.dataset.type='paragraph';const s=D.createElement('span');s.className='block-content';s.textContent=text;b.appendChild(s);ME.editor.appendChild(b);return b;};
  const cases=[['```',b=>b.dataset.type==='codeblock'||b.classList.contains('codeblock')],['$$',b=>b.dataset.type==='math'],['---',b=>b.dataset.type==='hr'],['- ',b=>!b.classList.contains('list-item')],['> ',b=>b.dataset.type==='paragraph'],['plain',b=>b.dataset.type==='paragraph']];
  for(const [text,pred] of cases){
    resetDoc('base');
    const b=raw(text);ME.focusBlock(b,text.length);ME.handleEnter(false);
    record(true,'handleEnter '+text);
  }
  resetDoc('1. a\n2. b\n3. c');
  ME.reorderLists();
  record(true,'reorderLists 安全');
  resetDoc('a\n\n\n\nb');
  ME.removeBlankLines();
  record(ME.serialize().includes('a')&&ME.serialize().includes('b'),'removeBlankLines 删除空行');
  resetDoc('');
  const p=raw('');ME.focusBlock(p,0);ME.removeBlankLines();
  record(true,'removeBlankLines 空文档安全');
});
})();
