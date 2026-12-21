/* Auto-split from tests/p1n-coverage.test.html — feature: tabs */
(function(){
  setCoverageSuite('tabs');
test('tabs：新建、前进、后退、关闭与脏标签确认',async()=>{
  oneDoc();
  const first=ME.DocStore.docs[0].id;
  ME.tabNew();await frame();
  const second=ME.DocStore.activeId;
  ME.tabNew();await frame();
  eq(ME.DocStore.docs.length,3,'tabNew 增加三个标签');
  record(ME.tabNext(1)===true,'tabNext 正向切换');
  record(ME.DocStore.activeId!==second,'正向切换改变活动文档');
  record(ME.tabNext(-1)===true,'tabNext 反向切换');
  const dirty=ME.DocStore.docs.find(d=>d.id===ME.DocStore.activeId);
  dirty.dirty=true;W.confirm=()=>false;
  eq(ME.tabClose(dirty.id),false,'脏标签取消关闭');
  W.confirm=()=>true;
  record(ME.tabClose(dirty.id)===true,'脏标签确认后关闭');
  record(ME.DocStore.docs.some(d=>d.id===first),'首标签仍保留');
});

test('tabs：关闭最后一个标签会保留编辑区',async()=>{
  oneDoc();
  const id=ME.DocStore.activeId;
  while(ME.DocStore.docs.length>1)ME.tabClose(ME.DocStore.docs[1].id);
  W.confirm=()=>true;
  record(ME.tabCloseActive()===true,'关闭最后一个标签');
  eq(ME.DocStore.docs.length,1,'仍保留一个标签');
  record(ME.DocStore.docs[0].id!==id,'关闭最后标签后生成新文档');
});

test('tabs：会话与草稿恢复',async()=>{
  oneDoc();
  const data=ME.saveSession();
  record(Array.isArray(data.tabs)&&data.tabs.length>=1,'saveSession 返回标签元数据');
  const key='me-draft:coverage-session';
  W.localStorage.setItem(key,JSON.stringify({md:'# 恢复\n\n内容',filename:'恢复.md',dirty:true}));
  W.localStorage.setItem('me-session-v2',JSON.stringify({version:2,activeId:'doc-session',tabs:[{id:'doc-session',filename:'原.md',draftKey:key,mode:'source'}]}));
  record(ME.restoreTabsFromSession()===true,'restoreTabsFromSession 恢复成功');
  eq(ME.DocStore.docs.length,1,'会话恢复一个标签');
  record(ME.DocStore.docs[0].md.includes('恢复'),'会话恢复读取草稿正文');
  record(ME.DocStore.docs[0].filename==='恢复.md','草稿文件名优先');
  record(ME.DocStore.docs[0].mode==='source','会话恢复模式');
  W.localStorage.setItem(key,'{bad json');
  W.localStorage.setItem('me-session-v2',JSON.stringify({version:2,activeId:'doc-bad',tabs:[{id:'doc-bad',filename:'bad.md',draftKey:key}]}));
  record(ME.restoreTabsFromSession()===true,'损坏草稿仍可恢复标签');
  eq(ME.DocStore.docs[0].md,'','损坏草稿正文为空');
});
})();
