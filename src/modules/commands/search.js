/* 命令面板与工作区搜索：独立于命令注册和菜单。 */
import { editor, State, $, $$, toast, escapeHtml, debounce, lsGet, lsSet } from '../core.js';
import { Cmds, hotLabel } from './registry.js';
import { PALETTE_RECENT_KEY, PALETTE_RECENT_MAX, parsePaletteRecent, touchPaletteRecent, rankPaletteCommands } from './palette-rank.js';
import { openMdFile, refreshWorkspaceIndex } from '../io.js';
import { emit } from '../events.js';
import { parseSearchTerms, matchAllTerms, previewSearchText, highlightSearchTerms } from '../search-query.js';
import { openSettings } from './settings.js';
import { peekPluginSelfCheck } from '../plugins/self-check-runtime.js';
import { summarizePluginHealth } from '../plugins/self-check.js';

export function paletteReset(){palIdx=0;}
export function paletteMove(delta){palIdx=Math.max(0,Math.min(palList.length-1,palIdx+delta));}
export function fileSearchReset(){fileSearchIdx=0;}
export function fileSearchMove(delta){fileSearchIdx=Math.max(0,Math.min(fileSearchResults.length-1,fileSearchIdx+delta));}
export function currentFileSearchMode(){return fileSearchMode;}
export function openWorkspaceSelected(){openWorkspaceResult(fileSearchIdx);}
/* ---------- 命令面板 ---------- */
export let palIdx=0,palList=[],palRows=[],paletteRange=null,paletteRecent=[];
function loadPaletteRecent(){
  const valid=parsePaletteRecent(lsGet(PALETTE_RECENT_KEY)).filter(id=>Cmds.some(c=>c.id===id&&c.palette!==false));
  paletteRecent=valid.slice(0,PALETTE_RECENT_MAX);
}
function recordPaletteRecent(id){
  paletteRecent=touchPaletteRecent(paletteRecent,id,PALETTE_RECENT_MAX);
  lsSet(PALETTE_RECENT_KEY,JSON.stringify(paletteRecent));
}
export function openPalette(){
  const sel=getSelection();
  paletteRange=sel&&sel.rangeCount&&editor.contains(sel.anchorNode)?sel.getRangeAt(0).cloneRange():null;
  const box=$('#cmdk');box.classList.add('show');
  const inp=$('#cmdk-input');inp.value='';loadPaletteRecent();palIdx=0;renderPalette();renderPaletteHealth();
  setTimeout(()=>inp.focus(),30);
}
/* 命令面板顶部的插件入口健康度行：只读当前自检与基线，不触发基线刷新。 */
export function renderPaletteHealth(){
  const box=$('#cmdk-health');
  if(!box)return null;
  let health=null;
  try{health=summarizePluginHealth(peekPluginSelfCheck());}catch(e){health=null;}
  if(!health){box.hidden=true;return null;}
  box.hidden=false;
  box.dataset.healthState=health.state;
  box.dataset.healthIssues=String(health.issues);
  box.dataset.healthRemoved=String(health.removed);
  box.className='cmdk-health '+health.state;
  box.innerHTML='<span class="cmdk-health-dot" aria-hidden="true"></span><span class="cmdk-health-text">插件入口：'+escapeHtml(health.badge)+'</span>'+
    (health.state==='ok'?'':'<button type="button" class="cmdk-health-open" aria-label="打开插件入口自检">查看</button>');
  const openBtn=box.querySelector('.cmdk-health-open');
  if(openBtn)openBtn.onclick=(ev)=>{
    ev.stopPropagation();
    try{$('#cmdk').classList.remove('show');}catch(e){}
    try{openSettings();const panel=$('#plugin-selfcheck');if(panel&&typeof panel.scrollIntoView==='function')panel.scrollIntoView({block:'center'});}catch(e){}
  };
  return health;
}
export function renderPalette(){
  const q=$('#cmdk-input').value.trim();
  palRows=rankPaletteCommands(Cmds,q,paletteRecent,hotLabel);
  palList=palRows.map(r=>r.cmd);
  palIdx=Math.min(palIdx,Math.max(0,palList.length-1));
  const list=$('#cmdk-list');
  if(!palList.length){list.innerHTML='<div class="cmdk-empty">没有匹配的命令</div>';return;}
  list.innerHTML=palRows.map((r,i)=>{const c=r.cmd;return '<div class="cmdk-item '+(i===palIdx?'active':'')+(r.recent?' recent':'')+'" role="option" aria-selected="'+(i===palIdx?'true':'false')+'" data-i="'+i+'" data-cmd="'+escapeHtml(c.id)+'"'+(r.recent?' data-recent="1"':'')+'><span>'+escapeHtml(c.title)+'</span>'+(r.recent?'<span class="cmdk-recent">最近</span>':'')+(c.hot?'<span class="ck">'+escapeHtml(hotLabel(c.hot))+'</span>':'')+'</div>';}).join('');
  list.querySelectorAll('.cmdk-item').forEach(el=>el.addEventListener('click',()=>{palIdx=+el.dataset.i;execPalette();}));
}
export function execPalette(){
  const c=palList[palIdx];if(!c)return;
  recordPaletteRecent(c.id);
  $('#cmdk').classList.remove('show');
  // 命令面板输入框会抢走焦点并折叠正文选区；执行命令前恢复，保证“选中文字 → 面板格式化”可用。
  const r=paletteRange;paletteRange=null;
  if(r&&editor.contains(r.startContainer)){
    const sel=getSelection();sel.removeAllRanges();sel.addRange(r);editor.focus();
  }
  c.run();if(c.id!=='undo'&&c.id!=='redo')emit('history:commit','struct');
}

export let fileSearchMode='quick',fileSearchResults=[],fileSearchIdx=0,fileSearchGeneration=0,fileSearchCase=false;
export function fuzzyMatch(text,q){let i=0;for(const ch of text.toLowerCase())if(ch===q[i])i++;return i===q.length;}
export function fileSearchCaseSensitive(){return fileSearchCase;}
export function syncFileSearchTools(){
  const input=$('#file-search-input');if(!input)return;
  const quick=$('#file-search-scope-quick'),global=$('#file-search-scope-global'),cs=$('#file-search-case');
  quick?.classList.toggle('on',fileSearchMode==='quick');
  global?.classList.toggle('on',fileSearchMode==='global');
  cs?.classList.toggle('on',fileSearchCase);
  if(quick)quick.setAttribute('aria-pressed',String(fileSearchMode==='quick'));
  if(global)global.setAttribute('aria-pressed',String(fileSearchMode==='global'));
  if(cs)cs.setAttribute('aria-pressed',String(fileSearchCase));
  input.placeholder=fileSearchMode==='quick'?'输入文件名，空格分隔多个关键词…':'搜索内容，空格分隔多个关键词…';
}
export function setFileSearchMode(mode,rerender=true){
  if(mode!=='quick'&&mode!=='global')return;
  const changed=fileSearchMode!==mode;fileSearchMode=mode;if(changed)fileSearchIdx=0;
  syncFileSearchTools();
  if(changed&&rerender)renderWorkspaceSearch();
}
export function toggleFileSearchCase(){
  fileSearchCase=!fileSearchCase;fileSearchIdx=0;syncFileSearchTools();renderWorkspaceSearch();
}
export function bindFileSearchMulti(){
  $('#file-search-scope-quick')?.addEventListener('click',()=>setFileSearchMode('quick'));
  $('#file-search-scope-global')?.addEventListener('click',()=>setFileSearchMode('global'));
  $('#file-search-case')?.addEventListener('click',toggleFileSearchCase);
  syncFileSearchTools();
}
export async function openWorkspaceSearch(mode='quick'){
  if(!State.workspaceRoot){toast('请先打开工作区');return;}fileSearchMode=mode;fileSearchIdx=0;syncFileSearchTools();
  const box=$('#file-search');box.classList.add('show');
  const input=$('#file-search-input');input.value='';if(!State.workspaceFiles.length)await refreshWorkspaceIndex();renderWorkspaceSearch();setTimeout(()=>input.focus(),20);
}
export function paintWorkspaceSearch(){
  const list=$('#file-search-list');if(!list)return;
  const q=$('#file-search-input')?.value.trim()||'',terms=parseSearchTerms(q);
  const emptyText=!q&&fileSearchMode==='global'?'输入关键词开始搜索':'没有匹配结果';
  fileSearchIdx=Math.min(fileSearchIdx,Math.max(0,fileSearchResults.length-1));
  list.innerHTML=fileSearchResults.length?fileSearchResults.map((r,i)=>'<div class="fs-result '+(i===fileSearchIdx?'active':'')+'" data-i="'+i+'"><div class="fs-path">'+(r.pathHtml||escapeHtml(r.file.path))+'</div>'+(r.previewHtml||r.preview?'<div class="fs-preview">'+(r.previewHtml||escapeHtml(r.preview))+'</div>':'')+'</div>').join(''):'<div class="cmdk-empty">'+emptyText+'</div>';
  $$('.fs-result',list).forEach(el=>el.onclick=()=>openWorkspaceResult(+el.dataset.i));
  const meta=$('#file-search-meta');
  if(meta)meta.innerHTML=q?(fileSearchResults.length+' 个文件 · '+terms.map(escapeHtml).join(' + ')):'输入关键词开始搜索；空格分隔多个关键词表示同时满足';
}
export async function renderWorkspaceSearch(){
  const generation=++fileSearchGeneration,q=$('#file-search-input').value.trim(),list=$('#file-search-list'),results=[];list.innerHTML='<div class="cmdk-empty">'+(q?'正在搜索…':'输入关键词开始搜索')+'</div>';
  const terms=parseSearchTerms(q),cs=fileSearchCase;
  if(fileSearchMode==='quick'){
    const rows=State.workspaceFiles.filter(f=>{
      if(!terms.length)return true;
      const path=f.path||'';
      if(matchAllTerms(path,terms,cs))return true;
      return terms.length===1&&!cs&&fuzzyMatch(path,terms[0].toLowerCase());
    });
    results.push(...rows.slice(0,100).map(f=>({file:f,preview:'',pathHtml:q?highlightSearchTerms(f.path,terms,cs):escapeHtml(f.path)})));
  }else if(terms.length)for(const file of State.workspaceFiles){try{
    const f=await file.handle.getFile();const maxSize=1024*1024;
    const text=f.size>maxSize?await f.slice(0,maxSize).text():await f.text();
    if(matchAllTerms(text,terms,cs)){
      const preview=previewSearchText(text,terms,cs);
      results.push({file,preview:preview.text,previewHtml:preview.html});
    }
  }catch(e){}if(results.length>=100||generation!==fileSearchGeneration)break;}
  if(generation!==fileSearchGeneration)return;fileSearchResults=results;paintWorkspaceSearch();
}
export async function openWorkspaceResult(i){const r=fileSearchResults[i];if(!r)return;$('#file-search').classList.remove('show');await openMdFile(r.file.handle,r.file.path);}
export const quickSearchInput=debounce(()=>renderWorkspaceSearch(),60),globalSearchInput=debounce(()=>renderWorkspaceSearch(),280);

