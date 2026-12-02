/* 文档根节点缓存预算。
   当前产品上限是 20 标签，因此默认保留全部 20 个根节点，保证 1 MB 大文档
   的切换仍走 attach，不走 1–3 秒的整篇重建。这里的预算只在未来提高标签
   上限或主动降低内存时才需要淘汰；淘汰时释放 DOM，保留 Doc 模型与视图状态。 */
export const MAX_EDITOR_ROOTS=20;

export function selectEvictedRoots(docs,activeId,maxRoots=MAX_EDITOR_ROOTS){
  const list=Array.isArray(docs)?docs.filter(Boolean):[];
  const limit=Math.max(1,Number(maxRoots)||MAX_EDITOR_ROOTS);
  const active=list.find(d=>d.id===activeId);
  // 活跃标签如果已有根节点，也占一个预算；源码模式下没有根节点则不占。
  const keepInactive=Math.max(0,limit-(active&&active.editorRoot?1:0));
  const candidates=list.filter(d=>d.id!==activeId&&d.editorRoot);
  candidates.sort((a,b)=>(b.rootLastUsed||0)-(a.rootLastUsed||0));
  return candidates.slice(keepInactive);
}
