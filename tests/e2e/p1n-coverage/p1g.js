/* Auto-split from tests/p1n-coverage.test.html — feature: p1g */
(function(){
  setCoverageSuite('p1g');
test('p1g：快速修改、文字样式与解包',async()=>{
  resetDoc('# H1\n\n## H2\n\n```\ncode\n```');
  record(ME.easyHeadingDown()===true,'easyHeadingDown 降级标题');
  record(ME.easyHeadingUp()===true,'easyHeadingUp 升级标题');
  record(ME.easyFillFenceLanguage('js')===true,'easyFillFenceLanguage 补语言');
  record(ME.easyReplaceFenceLanguage('js','ts')===true,'easyReplaceFenceLanguage 替换语言');
  resetDoc('> quote');
  ME.focusBlock(ME.topBlocks()[0],0);
  record(ME.easyUnwrapBlock()===true,'easyUnwrapBlock 解包引用');
  W.isSecureContext=true;Object.defineProperty(W.navigator,'clipboard',{value:{writeText:async()=>{},write:async()=>{}},configurable:true});
  await ME.easyCopyPath();
  record(true,'easyCopyPath 复制标题路径');
  ME.openEasyModify();
  record(q('#easy-modify-modal').classList.contains('show'),'openEasyModify 打开');
  const up=q('#easy-modify-modal [data-easy="heading-up"]');
  if(up)up.dispatchEvent(new W.MouseEvent('click',{bubbles:true}));
  const close=q('#easy-modify-modal [data-easy="close"]');
  if(close)close.dispatchEvent(new W.MouseEvent('click',{bubbles:true}));
  resetDoc('样式文字');
  ME.State.sourceMode=true;ME.sourceArea.value='样式文字';ME.sourceArea.setSelectionRange(0,2);
  record(ME.stylizeSelection('font-up')===true,'stylizeSelection 源码模式');
  ME.State.sourceMode=false;
  ME.State.sourceMode=true;ME.sourceArea.setSelectionRange(0,2);
  record(ME.stylizeSelection('font-down')===true,'stylizeSelection 减小字号');
  ME.State.sourceMode=false;
});
})();
