/* Auto-split from tests/p1n-coverage.test.html — feature: block-build */
(function(){
  setCoverageSuite('block-build');
test('block-build：紧凑投影、展开与空行折叠',async()=>{
  const p=ME.buildTextBlock('**bold**');ME.editor.appendChild(p);
  p.dataset.blank='1';
  const prefix=D.createElement('span');prefix.className='block-prefix';prefix.textContent='';p.prepend(prefix);
  const compact=ME.compactBlock(p,'**bold**');
  record(compact.classList.contains('cx'),'compactBlock 添加 cx');
  record(compact.dataset.blank===undefined&&compact.classList.contains('blank1'),'compactBlock 折叠 blank=1');
  record(ME.getBlockBlank(compact)===1,'getBlockBlank 读取 class 空行');
  record(ME.isStrippedCompact(compact)===true,'isStrippedCompact 识别源码缓存');
  record(typeof ME.getCompactSource(compact)==='string','getCompactSource 读取源码');
  const expanded=ME.expandCompactBlock(compact);
  record(expanded.textContent.includes('bold'),'expandCompactBlock 恢复文本');
  ME.ensureCompactEditable(compact);
  record(!!compact.querySelector('.block-content'),'ensureCompactEditable 补内容容器');
  const frag=D.createDocumentFragment();
  const a=ME.buildTextBlock('A');a.dataset.blank='0';frag.appendChild(a);
  const empty=ME.buildTextBlock('');empty.dataset.blank='1';frag.appendChild(empty);
  const b=ME.buildTextBlock('B');b.dataset.blank='0';frag.appendChild(b);
  ME.compactFragment(frag);
  record(b.classList.contains('blank2'),'compactFragment 折叠空段落为 blank2');
  record(frag.lastElementChild&&frag.lastElementChild.dataset.type==='paragraph','compactFragment 补文末锚点');
  ME.setCompactMode(true);
  record(ME.isCompactMd('x'.repeat(200001))===true,'isCompactMd 识别大文档');
  record(ME.isCompactMd('short')===false,'isCompactMd 识别小文档');
  ME.setCompactMode(false);
});
})();
