/* 启动编排：主题/草稿恢复、欢迎页迁移、导出配置、工作区恢复与全局事件绑定。
   单独成模块后，io.js 不再反向依赖 commands.js，commands -> io 保持单向。 */
import { $, $$, State, editor, sourceArea, toast, warnLog, lsGet, lsSet, lsRemove, updateFileStatus, markDirty, markSaved, idbDraftGet, idbDraftClear } from './core.js';
import { loadMarkdown, ensureMathEngine } from './parser.js';
import { commitHistory, currentMd } from './history.js';
import { ensureTrailingParagraph } from './serialize.js';
import { cleanupMermaidArtifacts } from './blocks.js';
import { WELCOME, WELCOME_REV, isWelcomeMarkdown } from './welcome.js';
import { fileOpen, refreshFileTree, switchSidebarPane, fileCtxAction, bootstrapFileInputs, setWelcomeDoc, saveDraft, restoreExportImages, restoreLastWorkspace, releaseImageUrls } from './io.js';
import { buildMenus, buildSelToolbar, syncModeButtons, setZoom, setPageWidth, updateHeadingNumbering, updateStatus } from './commands.js';
import { beginSession, bindRecoveryLifecycle } from './recovery.js';
import { bindTrashUi } from './commands/trash-ui.js';
function readExportPayload(){
  const el=document.getElementById('me-export-doc');
  if(!el)return null;
  try{
    const value=JSON.parse(el.textContent||'null');
    return typeof value==='string'?value:null;
  }catch(e){warnLog('导出正文解析失败:',e);return null;}
}
export function init(){
  beginSession();
  cleanupMermaidArtifacts();buildMenus();buildSelToolbar();syncModeButtons();
  setTimeout(()=>ensureMathEngine().catch(()=>{}),300);
  // 恢复主题/缩放
  let draft=null;
  try{draft=JSON.parse(lsGet('me-draft')||'null');}catch(e){}
  State.theme=(draft&&draft.theme)||'github-light';document.documentElement.dataset.theme=State.theme;
  State.spellcheck=!!(draft&&draft.spellcheck);editor.spellcheck=State.spellcheck;sourceArea.spellcheck=State.spellcheck;
  setZoom(draft&&draft.zoom||1);
  if(draft&&draft.view&&typeof draft.view==='object')State.view=Object.assign({readOnly:false,noImage:false,blur:false,rightOutline:false,rightTab:'headings'},draft.view);
  if(draft&&draft.pageWidthPx)setPageWidth(draft.pageWidthPx);
  else if(draft&&draft.pageWidth)setPageWidth(draft.pageWidth);
  else setPageWidth('standard');
  if(draft&&draft.hn){State.hn=Object.assign({enabled:false,startLevel:1},draft.hn);updateHeadingNumbering();}
  const sbPref=lsGet('me-sidebar');
  if(sbPref==='1'||(sbPref===null&&window.matchMedia('(max-width:820px)').matches))$('#sidebar').classList.add('collapsed');
  {const _sbt=$('#st-sidebar');if(_sbt)_sbt.classList.toggle('on',!$('#sidebar').classList.contains('collapsed'));}
  document.documentElement.classList.remove('sb-booting');
  const isExported=!!document.querySelector('meta[name="me-exp'+'orted"]')||!!document.getElementById('me-export-doc');
  const exportPayload=readExportPayload();
  const draftHead=draft&&draft.md?String(draft.md).trimStart():'';
  const draftIsWelcome=isWelcomeMarkdown(draftHead);
  const staleWelcomeDraft=draftIsWelcome&&lsGet('me-welcome-rev')!==WELCOME_REV;
  // 导出文件携带自身的显示配置；优先恢复它，而非使用草稿/默认值
  if(isExported){
    const cfgMeta=document.querySelector('meta[name="me-c'+'onfig"]');
    if(cfgMeta){try{
      const cfg=JSON.parse(cfgMeta.content);
      if(cfg.theme){State.theme=cfg.theme;document.documentElement.dataset.theme=cfg.theme;}
      if(cfg.zoom)setZoom(cfg.zoom);
      if(cfg.pageWidth)setPageWidth(cfg.pageWidth);
      if(cfg.hn){State.hn=Object.assign({enabled:false,startLevel:1},cfg.hn);updateHeadingNumbering();}
    }catch(e){}}
  }
  if(isExported){
    const content=exportPayload!=null?exportPayload:restoreExportImages(WELCOME);
    State.filename='document.md';loadMarkdown(content);setWelcomeDoc(isWelcomeMarkdown(content));
  }else if(draft&&draft.md&&draft.md.trim()&&!staleWelcomeDraft){
    State.filename=draft.filename||'untitled.md';State.currentPath=draft.currentPath||'';
    loadMarkdown(draft.md);setWelcomeDoc(draftIsWelcome);
  }else{
    loadMarkdown(WELCOME);setWelcomeDoc(true);
    if(staleWelcomeDraft){
      // 保留旧草稿副本，避免把用户曾经改过的欢迎页内容直接丢掉（键名固定，只留最近一份）。
      try{lsSet('me-draft-backup-welcome',JSON.stringify({md:draft.md,filename:draft.filename,ts:draft.ts||Date.now()}));}catch(e){}
      lsRemove('me-draft');idbDraftClear().catch(()=>{});
    }
  }
  if(!isExported)lsSet('me-welcome-rev',WELCOME_REV);
  ensureTrailingParagraph();
  const hadDraft=!!(draft&&draft.md&&draft.md.trim()&&!staleWelcomeDraft);
  if(hadDraft&&!isExported){
    State.dirty=true;State.lastSavedMd=null;
    toast('已恢复上次未保存的草稿'+(draft.ts?'（'+new Date(draft.ts).toLocaleString()+'）':'')+'，按 Ctrl+S 保存到磁盘',4500);
  }else markSaved(currentMd());
  updateStatus();
  if(!isExported)restoreLastWorkspace();
  // localStorage 写不进时草稿会转存 IndexedDB：这里异步补一次恢复机会
  if(!isExported&&!hadDraft){
    idbDraftGet().then(rec=>{
      if(!rec||!rec.md||!rec.md.trim()||State.dirty||!document.querySelector('#editor'))return;
      const when=rec.ts?new Date(rec.ts).toLocaleString():'上次';
      if(!confirm('检测到未能写入浏览器本地存储的草稿（'+when+'），是否恢复？\n选择“取消”将保留当前欢迎文档。'))return;
      releaseImageUrls();
      State.filename=rec.filename||'untitled.md';State.currentPath=rec.currentPath||'';
      loadMarkdown(rec.md);State.dirty=true;State.lastSavedMd=null;updateFileStatus();
      toast('已从本地数据库恢复草稿，请尽快保存到磁盘',4500);
    });
  }
  if(!hadDraft){State.eol='lf';State.encoding='utf-8';}
  toast('就绪：直接输入 Markdown 语法开始写作',2200);
}

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_io() {
$$('.sb-tab').forEach(b=>b.addEventListener('click',()=>switchSidebarPane(b.dataset.pane)));
bootstrapFileInputs();bindTrashUi();bindRecoveryLifecycle();
$('#file-ctx-menu').addEventListener('click',e=>{
  const item=e.target.closest('.ctx-item');if(!item)return;
  fileCtxAction(item.dataset.act);
});
$('#workspace-open').onclick=fileOpen;
$('#workspace-refresh').onclick=refreshFileTree;
sourceArea.addEventListener('input',()=>{markDirty();saveDraft();if(!State.composing)commitHistory('typing');});
window.addEventListener('beforeunload',e=>{
  // 只有未保存到磁盘时才提示（自动草稿不等于保存到磁盘）
  if(State.dirty||State.lastSavedMd===null){
    e.preventDefault();
    e.returnValue='当前文档有尚未保存到磁盘的修改，确定离开吗？';
  }
});
window.addEventListener('error',e=>{
  console.error('[MarkEditor] 全局错误:',e.message,e.filename,e.lineno);
});
window.addEventListener('unhandledrejection',e=>{
  console.error('[MarkEditor] 未处理的 Promise 异常:',e.reason);
  // 网络/CDN 类失败不打扰用户，其他异常提示一次
  const msg=e.reason&&(e.reason.message||String(e.reason))||'';
  if(!/cdn|network|load|fetch|abort|offline/i.test(msg)&&!window._meRejWarned){
    window._meRejWarned=true;toast('操作出现异常，请查看控制台',3000);
  }
});
init();
}