/* 命令面板与工作区搜索：独立于命令注册和菜单。 */
import { editor, State, $, $$, toast, escapeHtml, debounce } from '../core.js';
import { Cmds, hotLabel } from './registry.js';
import { openMdFile, refreshWorkspaceIndex } from '../io.js';
import { emit } from '../events.js';

export function paletteReset(){palIdx=0;}
export function paletteMove(delta){palIdx=Math.max(0,Math.min(palList.length-1,palIdx+delta));}
export function fileSearchReset(){fileSearchIdx=0;}
export function fileSearchMove(delta){fileSearchIdx=Math.max(0,Math.min(fileSearchResults.length-1,fileSearchIdx+delta));}
export function currentFileSearchMode(){return fileSearchMode;}
export function openWorkspaceSelected(){openWorkspaceResult(fileSearchIdx);}
/* ---------- 命令面板 ---------- */
export let palIdx=0,palList=[],paletteRange=null;
export function openPalette(){
  const sel=getSelection();
  paletteRange=sel&&sel.rangeCount&&editor.contains(sel.anchorNode)?sel.getRangeAt(0).cloneRange():null;
  const box=$('#cmdk');box.classList.add('show');
  const inp=$('#cmdk-input');inp.value='';palList=Cmds.slice();palIdx=0;renderPalette();
  setTimeout(()=>inp.focus(),30);
}
export function renderPalette(){
  const q=$('#cmdk-input').value.trim().toLowerCase();
  palList=Cmds.filter(c=>!q||c.title.toLowerCase().includes(q)||(c.hot||'').toLowerCase().includes(q));
  palIdx=Math.min(palIdx,Math.max(0,palList.length-1));
  const list=$('#cmdk-list');
  if(!palList.length){list.innerHTML='<div class="cmdk-empty">没有匹配的命令</div>';return;}
  list.innerHTML=palList.map((c,i)=>'<div class="cmdk-item '+(i===palIdx?'active':'')+'" role="option" aria-selected="'+(i===palIdx?'true':'false')+'" data-i="'+i+'"><span>'+escapeHtml(c.title)+'</span>'+(c.hot?'<span class="ck">'+escapeHtml(hotLabel(c.hot))+'</span>':'')+'</div>').join('');
  list.querySelectorAll('.cmdk-item').forEach(el=>el.addEventListener('click',()=>{palIdx=+el.dataset.i;execPalette();}));
}
export function execPalette(){
  const c=palList[palIdx];if(!c)return;
  $('#cmdk').classList.remove('show');
  // 命令面板输入框会抢走焦点并折叠正文选区；执行命令前恢复，保证“选中文字 → 面板格式化”可用。
  const r=paletteRange;paletteRange=null;
  if(r&&editor.contains(r.startContainer)){
    const sel=getSelection();sel.removeAllRanges();sel.addRange(r);editor.focus();
  }
  c.run();if(c.id!=='undo'&&c.id!=='redo')emit('history:commit','struct');
}

export let fileSearchMode='quick',fileSearchResults=[],fileSearchIdx=0,fileSearchGeneration=0;
export function fuzzyMatch(text,q){let i=0;for(const ch of text.toLowerCase())if(ch===q[i])i++;return i===q.length;}
export async function openWorkspaceSearch(mode='quick'){
  if(!State.workspaceRoot){toast('请先打开工作区');return;}fileSearchMode=mode;fileSearchIdx=0;const box=$('#file-search');box.classList.add('show');
  const input=$('#file-search-input');input.value='';input.placeholder=mode==='quick'?'输入文件名快速打开…':'搜索工作区文件内容…';if(!State.workspaceFiles.length)await refreshWorkspaceIndex();renderWorkspaceSearch();setTimeout(()=>input.focus(),20);
}
export function paintWorkspaceSearch(){const list=$('#file-search-list');fileSearchIdx=Math.min(fileSearchIdx,Math.max(0,fileSearchResults.length-1));list.innerHTML=fileSearchResults.length?fileSearchResults.map((r,i)=>'<div class="fs-result '+(i===fileSearchIdx?'active':'')+'" data-i="'+i+'"><div class="fs-path">'+escapeHtml(r.file.path)+'</div>'+(r.preview?'<div class="fs-preview">'+escapeHtml(r.preview)+'</div>':'')+'</div>').join(''):'<div class="cmdk-empty">没有匹配结果</div>';$$('.fs-result',list).forEach(el=>el.onclick=()=>openWorkspaceResult(+el.dataset.i));}
export async function renderWorkspaceSearch(){
  const generation=++fileSearchGeneration,q=$('#file-search-input').value.trim(),list=$('#file-search-list'),results=[];list.innerHTML='<div class="cmdk-empty">'+(q?'正在搜索…':'输入关键词开始搜索')+'</div>';
  if(fileSearchMode==='quick')results.push(...State.workspaceFiles.filter(f=>!q||f.path.toLowerCase().includes(q.toLowerCase())||fuzzyMatch(f.path,q.toLowerCase())).slice(0,100).map(f=>({file:f,preview:''})));
  else if(q)for(const file of State.workspaceFiles){try{
    const f=await file.handle.getFile();const maxSize=1024*1024;
    const text=f.size>maxSize?await f.slice(0,maxSize).text():await f.text();
    const i=text.toLowerCase().indexOf(q.toLowerCase());if(i>=0)results.push({file,preview:text.slice(Math.max(0,i-45),i+q.length+90).replace(/\s+/g,' ')});
  }catch(e){}if(results.length>=100||generation!==fileSearchGeneration)break;}
  if(generation!==fileSearchGeneration)return;fileSearchResults=results;paintWorkspaceSearch();
}
export async function openWorkspaceResult(i){const r=fileSearchResults[i];if(!r)return;$('#file-search').classList.remove('show');await openMdFile(r.file.handle,r.file.path);}
export const quickSearchInput=debounce(()=>renderWorkspaceSearch(),60),globalSearchInput=debounce(()=>renderWorkspaceSearch(),280);

