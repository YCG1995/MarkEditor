/* 草稿：localStorage 快速兜底 + IndexedDB 版本化存储。 */
import { persistedMd, State, idbDraftPut, toast } from '../core.js';
import { scheduleAutoSave } from './autosave.js';
export function saveDraft(){
  if(State.settings&&State.settings.markdown&&State.settings.markdown.autoDraft===false)return;
  scheduleAutoSave();
  clearTimeout(State.savedTimer);
  State.savedTimer=setTimeout(async()=>{
    const md=persistedMd();
    const base={filename:State.filename,currentPath:State.currentPath,spellcheck:State.spellcheck,theme:State.theme,zoom:State.zoom,pageWidth:State.pageWidth,hn:State.hn,ts:Date.now()};
    let stored=false;
    try{
      localStorage.setItem('me-draft',JSON.stringify(Object.assign({md},base)));stored=true;
    }catch(e){
      // 配额溢出：先尝试降级保存（移除 base64 图片，只保留文本和图片引用）
      const isQuota=e&&(e.name==='QuotaExceededError'||e.code===22||/quota/i.test(e.message||''));
      if(isQuota){
        try{
          const slim=md.replace(/!\[([^\]]*)\]\(data:[^)]+\)/g,'![$1](图片已省略-请保存到磁盘)');
          localStorage.setItem('me-draft',JSON.stringify(Object.assign({md:slim},base)));stored=true;
          if(!State.draftErrorShown){State.draftErrorShown=true;toast('文档较大，草稿已省略内嵌图片，请尽快保存到磁盘',5000);}
        }catch(e2){}
      }
    }
    if(!stored){
      // localStorage 彻底写不进时，转存 IndexedDB：大文档（含内嵌图片）也能完整保住
      const ok=await idbDraftPut(Object.assign({id:'current',md},base));
      if(!State.draftErrorShown){
        State.draftErrorShown=true;
        toast(ok?'浏览器存储空间不足，草稿已转存到本地数据库，不会丢失':'草稿保存失败，请立即保存到磁盘',ok?5000:6000);
      }
    }else if(md.length>1024*1024){
      // 大文档在 localStorage 里随时可能因下一次增长而溢出，额外保留一份完整 IDB 副本
      idbDraftPut(Object.assign({id:'current',md},base));
    }
  },400);
}
// 注：editor 不再单独绑定 saveDraft——rerenderBlock/rerenderCode/rerenderCell 均会
// scheduleMutate()/afterImmediate()，其中已包含 saveDraft()，重复绑定会让每次输入多调度一次
