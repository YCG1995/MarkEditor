import { activeBlock, isTextBlock, getCaret, rerenderBlock, reorderLists, focusBlock, afterImmediate, editSource, changeIndent, stripInline, wrapSelection, cellRender, invalidateTextNodes, ensureColResizer, setCaret, scheduleMutate, mutateDebounceMs, editableRoot, blockSource, rerenderCode, removeBlankLines, offsetFromCaret, typewriterScroll } from './caret.js';
import { detectLine, copyText } from './line-type.js';
import { nodeToMd, serialize, topBlockLayout, cellText, escapeCellSource, ensureTrailingParagraph, topBlocks } from './serialize.js';
import { editor, editorHost, persistedMd, toast, APP_VERSION, $, APP_REPO, APP_RELEASE, $$, warnLog, log, confirmDiscard, ensureHandlePermission, recentPut, lsSet, recentAll, escapeHtml, isMac, saveSettings, lsRemove, DEFAULT_SETTINGS, countWords, updateFileStatus, markDirty, State, APP_SITE, recentDelete, debounce, paperScroll, paper, sourceArea, applyAppearance } from './core.js';
import { buildTextBlock, buildCodeblock, buildMathBlock, buildMermaidBlock, toggleMermaidEdit, buildHr, buildToc, buildTable, renderMermaidBlock, buildFenceBlock } from './blocks.js';
import { openMathEditor, closeLightbox } from './features.js';
import { commitHistory, undo, redo, History, updateCurrentHistoryView, restoreEditorView, anchorFromCanonicalPos } from './history.js';
import { fileNew, fileOpen, fileOpenFile, refreshFileTree, switchSidebarPane, fileSave, exportHtml, exportWord, exportDocx, exportEditableHtml, pickImage, loadWelcome, hideFileContextMenu, openMdFile, refreshWorkspaceIndex, saveDraft } from './io.js';
import { download, cleanInlineHtml } from './export/shared.js';
import { buildExportBody } from './export/html.js';
import { activeCell, importCsv } from './table.js';
import { loadMarkdown } from './parser.js';
import { openFind, runFind, gotoMatch, replaceOne, replaceAll, findIdx, closeFind } from './commands/find.js';
import { ImageMarkers, encodeImages, canonicalToDisplayOffset, decodeProjection, decodeImages } from './commands/image-codec.js';
import { THEMES, openSettings, commitSettings, setTheme } from './commands/settings.js';
import { computeHasChild, refreshOutline, syncOutlineVisibility, ensureOutlineDefaultCollapsed, invalidateHeadingOffsets, getHeadingOffsets, refreshTocAll, updateStatus, updateBlockType, updateHeadingNumbering, updateHeadingStatus, buildHeadingNumberMap } from './commands/outline.js';
import { canonicalBlockRanges, visibleCanonicalBookmark, selectionViewportY, textareaCaretY } from './geometry.js';
import { tabNew, tabCloseActive, tabNext } from './tabs.js';
import { exportBackup, pickBackupFile } from './backup.js';
import { openTrash } from './commands/trash-ui.js';
import { refreshInstallUi, promptInstall } from './pwa.js';
import { contextMenuItems } from './menu-registry.js';

export { canonicalBlockRanges, visibleCanonicalBookmark, selectionViewportY, textareaCaretY } from './geometry.js';

export * from './commands/find.js';
export * from './commands/image-codec.js';
export * from './commands/settings.js';
export * from './commands/outline.js';
export { headingPlainText } from './heading-text.js';

let spyT=null,_spyActive=null;

/* ============================================================
   第 3 部分 — 命令 · 菜单 · 快捷键 · 界面 · IO · 初始化
   ============================================================ */

/* ---------- 块级命令 ---------- */
function readOnlyBlocked(){
  if(State.view&&State.view.readOnly){toast('只读模式下不能修改文档');return true;}
  return false;
}
export function setBlockType(kind,arg){
  if(readOnlyBlocked())return;
  if(State.sourceMode){setBlockTypeSource(kind,arg);return;}
  const b=activeBlock();if(!b||!isTextBlock(b))return;
  const c=getCaret(b)||{s:0,e:0},old=detectLine(nodeToMd(b));
  const content=old.content!==undefined?old.content:nodeToMd(b);
  let prefix='';
  if(kind==='heading'){
    // Typora 风格：再次设为同级 -> 回到段落
    if(old.type==='heading'&&old.level===arg){prefix='';}
    else prefix='#'.repeat(arg)+' ';
  }
  if(kind==='quote')prefix=old.type==='quote'?'':'> ';
  if(kind==='ul')prefix=(old.type==='list'&&!old.ordered&&!old.task)?'':'- ';
  if(kind==='ol')prefix=(old.type==='list'&&old.ordered)?'':'1. ';
  if(kind==='task')prefix=(old.type==='list'&&old.task)?'':'- [ ] ';
  if(kind==='text')prefix='';
  const src=prefix+content;
  const shift=src.length-nodeToMd(b).length;
  rerenderBlock(b,src,c.s+shift,c.e+shift);reorderLists();
}
export function insertNewBlock(builder,focusFn){
  let b=activeBlock();
  if(b&&isTextBlock(b)&&nodeToMd(b).trim()===''){
    const nb=builder();b.replaceWith(nb);b=nb;
  }else if(b){
    const nb=builder();b.after(nb);b=nb;
  }else{const nb=builder();editor.appendChild(nb);b=nb;}
  const tail=buildTextBlock('');b.after(tail);
  if(focusFn)focusFn(b);else focusBlock(tail,0);
  afterImmediate();return b;
}
export function insertCodeblock(){insertNewBlock(()=>buildCodeblock('',''),b=>focusBlock(b,0));}
export function insertMath(){const b=insertNewBlock(()=>buildMathBlock(''),()=>{});openMathEditor(b);}
export function insertMermaid(){
  const tpl='flowchart TD\n  A[开始] --> B[结束]';
  const b=insertNewBlock(()=>buildMermaidBlock(tpl),()=>{});
  if(b&&b.dataset.type==='mermaid'){setTimeout(()=>{if(b.isConnected)toggleMermaidEdit(b);},50);}
  commitHistory('struct');
}
export function insertMarkmap(){
  const tpl='# 中心主题\n## 分支 A\n- 子项 1\n- 子项 2\n## 分支 B';
  insertNewBlock(()=>buildFenceBlock('markmap',tpl),()=>{});
  commitHistory('struct');
}
export function insertWavedrom(){
  const tpl='{\n  "signal": [\n    { "name": "clk", "wave": "p..." },\n    { "name": "data", "wave": "x=x=", "data": ["A0", "A1"] }\n  ]\n}';
  insertNewBlock(()=>buildFenceBlock('wavedrom',tpl),()=>{});
  commitHistory('struct');
}
export function insertChart(){
  const tpl=JSON.stringify({
    type:'bar',
    data:{
      labels:['Q1','Q2','Q3','Q4'],
      datasets:[
        {label:'营收',data:[12,19,15,25],backgroundColor:'#0969da'},
        {label:'成本',data:[8,11,10,14],backgroundColor:'#1a7f37'},
      ],
    },
    options:{plugins:{title:{display:true,text:'季度对比'}}},
  },null,2);
  insertNewBlock(()=>buildFenceBlock('chart',tpl),()=>{});
  commitHistory('struct');
}
export function insertFunctionPlot(){
  const tpl=JSON.stringify({
    title:'函数曲线',
    xAxis:{domain:[-6,6],label:'x'},
    yAxis:{label:'y'},
    data:[
      {fn:'sin(x)',label:'sin(x)',color:'#0969da'},
      {fn:'x^2/8-2',label:'x^2/8-2',color:'#cf222e'},
    ],
  },null,2);
  insertNewBlock(()=>buildFenceBlock('function_plot',tpl),()=>{});
  commitHistory('struct');
}
export function insertHr(){insertNewBlock(()=>buildHr('---'));}
export function insertToc(){insertNewBlock(()=>buildToc());}
export function insertDate(){editSource(new Date().toLocaleString('zh-CN',{hour12:false}));}

/* ---------- 命令注册表 ---------- */
// 关于弹窗内容由版本号宏填充，版本只在 APP_VERSION 一处维护
import { Cmds, cmd, hotLabel, CmdMap, setCmdMap } from './commands/registry.js';
import { openPalette, renderPalette, execPalette, openWorkspaceSearch, paintWorkspaceSearch, quickSearchInput, globalSearchInput, paletteReset, paletteMove, fileSearchReset, fileSearchMove, currentFileSearchMode, openWorkspaceSelected } from './commands/search.js';
import { openPluginSelfCheck } from './plugins/self-check-runtime.js';
import { runAiAction } from './ai/ai-runtime.js';
import { MENUS, buildMenus, renderMenuItems, refreshMenuChecks, closeMenus, closeSubmenus, buildSelToolbar, updateSelToolbar, handleAtPath, openRecentRecord, renderRecentPanel, copyRich, showModal, closeModal, openLinkModal, openTableModal, linkTarget, linkCaret, CTX, takeLinkState } from './commands/menus.js';
import { openVersionHistory } from './commands/version-ui.js';
export { openVersionHistory, closeVersionHistory, refreshVersionList, createSnapshotNow, previewVersion, restoreVersion, deleteVersionById, clearVersionHistory, bindVersionUi } from './commands/version-ui.js';
export { Cmds, cmd, hotLabel, CmdMap, unregisterCmd } from './commands/registry.js';
export { setTheme } from './commands/settings.js';
export * from './commands/search.js';
export * from './commands/menus.js';

export function fillAboutModal(){
  $('#about-version').textContent='V'+APP_VERSION;
  const set=(sel,href,text)=>{const a=$(sel);a.href=href;a.textContent=text;};
  set('#about-repo',APP_REPO,APP_REPO.replace(/^https?:\/\/github\.com\//,''));
  set('#about-site',APP_SITE,APP_SITE.replace(/^https?:\/\//,''));
  set('#about-download',APP_RELEASE,'Release MarkEditor v'+APP_VERSION);
}
// 延迟到 bootstrap_commands 中、所有 cmd() 注册完成后再构建，避免在空 Cmds 上固化为空映射
export const WRAP_PAIRS={bold:['**','**'],italic:['*','*'],underline:['<u>','</u>'],strike:['~~','~~'],mark:['==','=='],code:['`','`']};
export function doWrap(kind){
  if(readOnlyBlocked())return;
  const m=WRAP_PAIRS[kind];if(!m)return;
  if(State.sourceMode)wrapTextarea(m);else wrapSelection(m[0],m[1]);
}

/* ---------- 快捷键匹配 ---------- */
export function parseHot(h){
  if(!h)return null;
  const parts=h.split('+');const r={ctrl:false,alt:false,shift:false,key:''};
  parts.forEach(p=>{p=p.trim();
    if(/^ctrl$/i.test(p))r.ctrl=true;else if(/^alt$/i.test(p))r.alt=true;else if(/^shift$/i.test(p))r.shift=true;else r.key=p.length===1?p.toLowerCase():p;});
  return r;
}
export function matchHotkey(e){
  const key=(e.key||'').length===1?(e.key||'').toLowerCase():e.key;
  for(const c of Cmds){const h=c._hot;if(!h)continue;
    if(!!h.ctrl!==!!(e.ctrlKey||e.metaKey))continue;
    if(!!h.alt!==!!e.altKey)continue;
    if(!!h.shift!==!!e.shiftKey)continue;
    const hk=h.key;
    if(hk==='`'&&key==='`')return c;
    if(hk==='\\'&&key==='\\')return c;
    if(hk==='='&&(key==='='||key==='+'))return c;
    if(hk.length===1&&hk===key)return c;
    if(hk.length>1&&hk.toLowerCase()===(e.key||'').toLowerCase())return c;
  }
  return null;
}
// parseHot 和 Cmds 均已定义，统一填充缓存热键（在 cmd() 注册时 parseHot 尚未定义，故延迟到此处）
// 键盘触发的撤销/重做已由我们处理：随后同一事件循环内到达的 beforeinput(historyUndo/Redo) 应被吞掉；
// 若 keydown 被 preventDefault 导致 beforeinput 根本不触发，标志在下一轮宏任务自动清除，避免吞掉之后的右键菜单撤销
export function markUndoKeyHandled(){History.undoKeyHandled=true;setTimeout(()=>{History.undoKeyHandled=false;},0);}
export function globalKeydown(e){
  if(e.isComposing||State.composing)return false;
  // Ctrl+Shift+Z -> 重做（未注册为单独的命令快捷键）
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='z'){
    e.preventDefault();markUndoKeyHandled();redo();e.__meHandled=true;return true;
  }
  const c=matchHotkey(e);
  if(!c)return false;
  e.preventDefault();
  if(c.id==='undo'||c.id==='redo')markUndoKeyHandled();
  c.run();
  if(!['undo','redo','tabNew','tabClose','tabNext','tabPrev','source'].includes(c.id))commitHistory('struct');
  e.__meHandled=true;return true;
}
// 唯一的 document 级 Escape 处理：关闭所有弹层（命令面板 / 弹窗 / 查找栏 / 各类右键菜单 / 灯箱）
export function closeAllPopups(){
  $('#cmdk').classList.remove('show');$('#file-search').classList.remove('show');
  $$('.modal-mask.show').forEach(m=>m.classList.remove('show'));
  closeFind();$('#sel-toolbar').classList.remove('show');
  $('#ctx-menu').classList.remove('show');$('#img-ctx-menu').classList.remove('show');
  const tabMenu=$('#tab-ctx-menu');if(tabMenu)tabMenu.classList.remove('show');
  closeMenus();
  hideFileContextMenu();
  if($('#lightbox').classList.contains('show'))closeLightbox();
}
// 唯一的 document 级“点击外部关闭”处理：菜单 / 子菜单 / 编辑器右键菜单 / 图片右键菜单 / 文件树右键菜单

/* ---------- 视图模式 ---------- */
export function toggleSidebar(){
  const sb=$('#sidebar');sb.classList.toggle('collapsed');
  const collapsed=sb.classList.contains('collapsed');
  lsSet('me-sidebar',collapsed?'1':'0');
  const sbt=$('#st-sidebar');if(sbt)sbt.classList.toggle('on',!collapsed);
  const bd=$('#sb-backdrop');
  if(bd)bd.classList.toggle('show',!collapsed&&window.matchMedia('(max-width:820px)').matches);
  invalidateHeadingOffsets();
}
export function restoreCanonicalMarkers(canonical,start,end,oldY){
  // 光标标记是私有区字符；落在缩进代码或列表内围栏中时会破坏 Markdown 的缩进/容器判定，
  // 解析后再序列化会多出 4 空格或丢掉列表缩进。此类结构改用无标记重建，再按 canonical
  // 偏移恢复块级光标；视觉光标位置可能有少量偏差，但内容与围栏结构不被改写。
  const codeSensitive=/(^|\n)( {4}|\t)/.test(canonical)||/(^|\n)[ \t]+(`{3,}|~{3,})/.test(canonical);
  if(codeSensitive){
    loadMarkdown(canonical,true);State._serDirty=true;paper.classList.remove('source');State.sourceMode=false;ensureTrailingParagraph();
    const pos={start:Math.max(0,start),end:Math.max(0,end)};
    try{restoreEditorView({mode:'render',pos,anchor:anchorFromCanonicalPos(pos),scroll:oldY},{preserveScroll:true});}catch(err){warnLog('代码块光标恢复失败:',err);}
    return;
  }
  const A='\uE000',B='\uE001',collapsed=start===end,marked=canonical.slice(0,end)+(collapsed?'':B)+canonical.slice(end);const withStart=marked.slice(0,start)+A+marked.slice(start);
  loadMarkdown(withStart,true);State._serDirty=true;paper.classList.remove('source');State.sourceMode=false;ensureTrailingParagraph();
  requestAnimationFrame(()=>placeCanonicalMarkers(collapsed,oldY));
}
// 标记删除后若文本节点变空（光标原本落在空段落上），把它替换为 <br> 占位：
// 否则空段落没有 <br> 会失去高度（看起来"空行消失"），光标也无处安放。返回可用的落点。
export function healMarkerNode(node,offset){
  if(!node||node.nodeType!==3||node.nodeValue!=='')return {node,offset};
  const p=node.parentElement;if(!p)return {node,offset};
  const idx=Array.from(p.childNodes).indexOf(node);node.remove();
  if(!p.textContent&&!p.querySelector('br'))p.appendChild(document.createElement('br'));
  const b=p.closest('.md-block');if(b)invalidateTextNodes(editableRoot(b));
  return {node:p,offset:Math.max(0,idx)};
}
export function placeCanonicalMarkers(collapsed,oldY){
  const A='\uE000',B='\uE001';
  const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT),hits={};let n;while((n=walker.nextNode())){for(const token of [A,B]){const i=n.nodeValue.indexOf(token);if(i>=0)hits[token]={node:n,offset:i};}}
  if(hits[A]){
    const same=!collapsed&&hits[B]&&hits[A].node===hits[B].node;
    const endOf=collapsed?hits[A].offset:hits[B].offset-(same&&hits[B].offset>hits[A].offset?1:0);
    if(hits[B])hits[B].node.nodeValue=hits[B].node.nodeValue.replace(B,'');hits[A].node.nodeValue=hits[A].node.nodeValue.replace(A,'');
    const sA=healMarkerNode(hits[A].node,hits[A].offset);
    const eA=collapsed?sA:(same?(sA.node===hits[A].node?{node:sA.node,offset:endOf}:sA):healMarkerNode(hits[B].node,endOf));
    const root=(sA.node.nodeType===3?(sA.node.parentElement?sA.node.parentElement.closest('th,td'):null):sA.node.closest? sA.node.closest('th,td'):null)||editor;root.focus&&root.focus({preventScroll:true});
    const r=document.createRange();r.setStart(sA.node,sA.offset);
    if(collapsed)r.collapse(true);else r.setEnd(eA.node,eA.offset);
    const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
    State._serDirty=true;const newY=selectionViewportY();paperScroll.scrollTop+=newY-oldY;requestAnimationFrame(()=>{paperScroll.scrollTop+=selectionViewportY()-oldY;});
  }else{warnLog('源码光标标记未能映射回可视 DOM');State._serDirty=true;}
  // 兜底：无论标记是否映射成功，全局清除残留的私用区光标标记，防止泄漏到文档；变空的节点同样补 <br>
  const w2=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT),stale=[];let x;
  while((x=w2.nextNode())){if(x.nodeValue.indexOf(A)>=0||x.nodeValue.indexOf(B)>=0)stale.push(x);}
  for(const t of stale){t.nodeValue=t.nodeValue.split(A).join('').split(B).join('');healMarkerNode(t,0);}
}
export function toggleSource(){
  // 模式切换不是撤销步骤，但要先把当前帧的光标/滚动刷成切换前的状态
  updateCurrentHistoryView();
  if(State.sourceMode){
    try{
      const oldY=textareaCaretY(sourceArea,sourceArea.selectionStart),projection=decodeProjection(sourceArea.value),start=projection.map(sourceArea.selectionStart),end=projection.map(sourceArea.selectionEnd);
      restoreCanonicalMarkers(projection.text,start,end,oldY);
    }catch(err){
      warnLog('源码→渲染光标映射失败，回退到文档开头:',err);
      const md=decodeImages(sourceArea.value);loadMarkdown(md,true);paper.classList.remove('source');State.sourceMode=false;
      const first=topBlocks()[0];if(first)focusBlock(first,0);
    }
  }else{
    // canonical 用 serialize()：与块区间拼接一致，且末尾追加的 [id]: url 引用定义不会在切换时丢失（不影响前面块的偏移）
    const oldY=selectionViewportY(),ranges=canonicalBlockRanges(),canonical=serialize(),bookmark=visibleCanonicalBookmark(ranges),display=encodeImages(canonical);
    let start=canonicalToDisplayOffset(bookmark.start),end=canonicalToDisplayOffset(bookmark.end);
    // 光标映射兜底：NaN/undefined/越界时回退到合理位置
    if(!Number.isFinite(start))start=0;
    if(!Number.isFinite(end))end=start;
    start=Math.max(0,Math.min(start,display.length));
    end=Math.max(0,Math.min(end,display.length));
    sourceArea.value=display;paper.classList.add('source');State.sourceMode=true;
    requestAnimationFrame(()=>{paperScroll.scrollTop=0;sourceArea.scrollTop=0;sourceArea.focus({preventScroll:true});try{sourceArea.setSelectionRange(start,end);}catch(err){}const newY=textareaCaretY(sourceArea,start);sourceArea.scrollTop=Math.max(0,newY-oldY);requestAnimationFrame(()=>{sourceArea.scrollTop=Math.max(0,sourceArea.scrollTop+textareaCaretY(sourceArea,start)-oldY);});});
  }
  syncModeButtons();saveDraft();
}
export function toggleFocus(){State.focusMode=!State.focusMode;$('#app').classList.toggle('focus-mode',State.focusMode);syncModeButtons();}
export function toggleTypewriter(){State.typewriter=!State.typewriter;syncModeButtons();if(State.typewriter){const b=activeBlock();if(b)typewriterScroll(b);}}
export function configuredPrint(){const c=State.settings.export,style=document.createElement('style');style.id='temp-print-settings';style.textContent=`@media print{@page{size:${c.paper} ${c.orientation};margin:${c.margin}pt}#editor{font-size:${c.fontSize}pt}#editor img{max-width:${c.imageWidth}%}}`;document.head.appendChild(style);const cleanup=()=>{style.remove();window.removeEventListener('afterprint',cleanup);};window.addEventListener('afterprint',cleanup);window.print();setTimeout(cleanup,3000);}
export function toggleFullscreen(){
  const el=document.documentElement;
  const isFs=document.fullscreenElement||document.webkitFullscreenElement;
  if(isFs){
    (document.exitFullscreen||document.webkitExitFullscreen||(()=>{})).call(document);
  }else{
    const req=el.requestFullscreen||el.webkitRequestFullscreen;
    if(req){try{const r=req.call(el);if(r&&r.catch)r.catch(()=>toast('当前环境不支持全屏'));}catch(e){toast('当前环境不支持全屏');}}
    else toast('当前环境不支持全屏');
  }
}
export function openAppWindow(){
  const w=window.open(location.href,'MarkEditorApp','popup=yes,width=1280,height=860,resizable=yes,scrollbars=no');
  if(!w){toggleFullscreen();toast('弹窗被拦截，已切换为全屏模式');}
}
export function showInstallGuide(){refreshInstallUi();showModal('#install-modal');}
export async function installNativeApp(){const ok=await promptInstall();if(ok){const m=$('#install-modal');if(m)m.classList.remove('show');}}
export function exportLocalBackup(){return exportBackup();}
export function importLocalBackup(){pickBackupFile();}
export function toggleSpellcheck(){State.spellcheck=!State.spellcheck;editor.spellcheck=State.spellcheck;sourceArea.spellcheck=State.spellcheck;saveDraft();toast(State.spellcheck?'已开启拼写检查':'已关闭拼写检查');}
export function syncModeButtons(){
  $('#st-source').classList.toggle('on',State.sourceMode);
  $('#st-focus').classList.toggle('on',State.focusMode);
  $('#st-typewriter').classList.toggle('on',State.typewriter);
}
export function setZoom(z){
  // 非法/缺失的 zoom（草稿损坏、导出配置异常）回退到 1，避免字号变成 NaNpx
  const n=Number(z);
  State.zoom=Math.max(0.7,Math.min(1.6,Math.round((isFinite(n)?n:1)*100)/100));
  applyAppearance();
  $('#st-zoom').textContent=Math.round(State.zoom*100)+'%';saveDraft();invalidateHeadingOffsets();
}
/* 页面宽度 */
export const PAGE_WIDTHS={narrow:680,standard:860,wide:1100,full:'none'};
export function setPageWidth(k){
  // 支持预设名和 P0 宽度滑杆传入的像素值；像素值统一落到 pageWidthPx，预设名保留用于菜单勾选。
  let px=null;
  if(typeof k==='number'&&Number.isFinite(k)){
    px=Math.max(560,Math.min(1500,Math.round(k)));
    State.pageWidth='custom';
  }else{
    const v=PAGE_WIDTHS[k];
    State.pageWidth=PAGE_WIDTHS[k]===undefined?'standard':k;
    px=v==='none'?null:(typeof v==='number'?v:860);
  }
  State.pageWidthPx=px;
  document.documentElement.style.setProperty('--paper-max',px?px+'px':'none');
  saveDraft();refreshMenuChecks();invalidateHeadingOffsets();
  const range=$('#p0-width-range');if(range&&px&&+range.value!==px)range.value=String(px);
  const label=$('#p0-width-val');if(label&&px)label.textContent=px+'px';
}
/* 标题自动编号 */
export function toggleHeadingNumber(){State.hn.enabled=!State.hn.enabled;updateHeadingNumbering();saveDraft();refreshMenuChecks();toast(State.hn.enabled?'已开启标题自动编号':'已关闭标题自动编号');afterImmediate();}
export function setHeadingStartLevel(l){State.hn.startLevel=l;State.hn.enabled=true;updateHeadingNumbering();saveDraft();refreshMenuChecks();afterImmediate();}
// 点击状态栏编号标识：H1→H2→H3→H4 循环
// 计算每个标题的编号前缀文本（如 "1.2. "），与 CSS 计数器逻辑对应
/* 侧边栏调整大小 */

/* ---------- 主题 ---------- */
/* 查找替换已拆分到 ./commands/find.js。 */

/* ---------- 源码文本域 ---------- */
/* 图片标记编解码已拆分到 ./commands/image-codec.js。 */

export function wrapTextarea(pair){
  const ta=sourceArea,[a,b]=[ta.selectionStart,ta.selectionEnd];
  const v=ta.value,sel=v.slice(a,b);
  const l=Array.isArray(pair)?pair[0]:pair,r=Array.isArray(pair)?pair[1]:pair;
  if(l&&r&&sel){
    // 选中内容已完整包含标记：移除标记
    if(sel.length>=l.length+r.length&&sel.startsWith(l)&&sel.endsWith(r)){
      const inner=sel.slice(l.length,sel.length-r.length);
      ta.value=v.slice(0,a)+inner+v.slice(b);
      ta.selectionStart=a;ta.selectionEnd=a+inner.length;
    }else if(a>=l.length&&b+r.length<=v.length&&v.slice(a-l.length,a)===l&&v.slice(b,b+r.length)===r&&
      !(l.length===1&&(v[a-2]===l||v[b+1]===l))){
      // 选区在已有标记内部：再次应用同一格式时移除外层标记
      // 单字符标记落在 ** / *** 运行段内时应当嵌套而不是拆掉加粗
      ta.value=v.slice(0,a-l.length)+sel+v.slice(b+r.length);
      ta.selectionStart=a-l.length;ta.selectionEnd=b-l.length;
    }else{
      ta.value=v.slice(0,a)+l+sel+r+v.slice(b);
      ta.selectionStart=a+l.length;ta.selectionEnd=a+l.length+sel.length;
    }
  }else{
    ta.value=v.slice(0,a)+l+sel+r+v.slice(b);
    ta.selectionStart=a+l.length;ta.selectionEnd=a+l.length+sel.length;
  }
  markDirty();saveDraft();commitHistory('struct');
}
export function wrapTextareaSel(l,r){
  const ta=sourceArea,[a,b]=[ta.selectionStart,ta.selectionEnd];
  ta.value=ta.value.slice(0,a)+l+ta.value.slice(a,b)+r+ta.value.slice(b);
  ta.selectionStart=a+l.length;ta.selectionEnd=b+l.length;
  markDirty();saveDraft();commitHistory('struct');
}
export function setBlockTypeSource(kind,arg){
  if(readOnlyBlocked())return;
  const ta=sourceArea;const lines=ta.value.split('\n');
  const sl=ta.value.slice(0,ta.selectionStart).split('\n').length-1;
  const strip=l=>l.replace(/^(#{1,6}\s|>\s?|[-*+]\s(\[[ x]\]\s)?|\d+[.)]\s)/,'');
  let p='';if(kind==='heading')p='#'.repeat(arg)+' ';if(kind==='quote')p='> ';
  if(kind==='ul')p='- ';if(kind==='ol')p='1. ';if(kind==='task')p='- [ ] ';
  lines[sl]=p+strip(lines[sl]);
  ta.value=lines.join('\n');markDirty();saveDraft();commitHistory('struct');
}

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_commands() {
window.addEventListener('me:recovery-history',()=>openVersionHistory());
cmd('new','新建','Ctrl+N',tabNew);
cmd('tabNew','新建标签','Ctrl+T',tabNew);
cmd('tabClose','关闭当前标签','Ctrl+W',tabCloseActive);
cmd('tabNext','下一个标签','Ctrl+Tab',()=>tabNext(1));
cmd('tabPrev','上一个标签','Ctrl+Shift+Tab',()=>tabNext(-1));
cmd('open','打开工作区','Ctrl+O',fileOpen);
cmd('openFile','打开文件…','',fileOpenFile);
cmd('refreshWorkspace','刷新文件树','',refreshFileTree);
cmd('trashOpen','回收站…','',openTrash);
cmd('showFiles','显示文件树','',()=>switchSidebarPane('files-pane'));
cmd('showOutline','显示大纲','',()=>switchSidebarPane('outline-pane'));
cmd('save','保存','Ctrl+S',()=>fileSave(false));
cmd('saveAs','另存为…','Ctrl+Shift+S',()=>fileSave(true));
cmd('versionHistory','版本历史…','',openVersionHistory);
cmd('exportHtml','导出为 HTML…','',exportHtml);
cmd('exportDocx','导出为 Word（.docx）','',exportDocx);
cmd('exportWord','导出为 Word（.doc 兼容旧版）','',exportWord);
cmd('exportEditable','导出为可编辑 HTML（内嵌文档）','',exportEditableHtml);
cmd('copyMd','复制 Markdown 源码','',async()=>{try{await copyText(persistedMd());toast('已复制 Markdown 源码');}catch(e){toast('复制失败');}});
cmd('copyRich','复制为富文本（粘贴到 Word/飞书保留样式）','Ctrl+Alt+C',copyRich);
cmd('print','打印 / 另存 PDF','',configuredPrint);
cmd('quickOpen','快速打开文件','Ctrl+P',()=>openWorkspaceSearch('quick'));
cmd('globalSearch','搜索工作区','Ctrl+Shift+F',()=>openWorkspaceSearch('global'));
cmd('undo','撤销','Ctrl+Z',undo);
cmd('redo','重做','Ctrl+Y',redo);
cmd('find','查找','Ctrl+F',()=>openFind(false));
cmd('replace','替换','Ctrl+H',()=>openFind(true));
cmd('spellcheck','拼写检查','',toggleSpellcheck);
cmd('palette','命令面板','Ctrl+Shift+P',openPalette);
cmd('text','正文段落','Ctrl+0',()=>setBlockType('text'));
cmd('h1','一级标题','Ctrl+1',()=>setBlockType('heading',1));
cmd('h2','二级标题','Ctrl+2',()=>setBlockType('heading',2));
cmd('h3','三级标题','Ctrl+3',()=>setBlockType('heading',3));
cmd('h4','四级标题','Ctrl+4',()=>setBlockType('heading',4));
cmd('h5','五级标题','Ctrl+5',()=>setBlockType('heading',5));
cmd('h6','六级标题','Ctrl+6',()=>setBlockType('heading',6));
cmd('quote','引用','Ctrl+Shift+Q',()=>setBlockType('quote'));
cmd('ul','无序列表','Ctrl+Shift+]',()=>setBlockType('ul'));
cmd('ol','有序列表','Ctrl+Shift+[',()=>setBlockType('ol'));
cmd('task','任务列表','',()=>setBlockType('task'));
cmd('codeblock','代码块','Ctrl+Shift+K',insertCodeblock);
cmd('mathblock','公式块','Ctrl+Shift+M',insertMath);
cmd('mermaidblock','流程图 / 图表 (Mermaid)','',insertMermaid);
cmd('markmapblock','思维导图 (Markmap)','',insertMarkmap);
cmd('wavedromblock','数字时序图 (Wavedrom)','',insertWavedrom);
cmd('chartblock','图表 (Chart)','',insertChart);
cmd('functionplotblock','函数图 (Function Plot)','',insertFunctionPlot);
cmd('table','表格…','',openTableModal);
cmd('csv-import','导入 CSV 为表格','',importCsv);
cmd('hr','分割线','',insertHr);
cmd('toc','目录 [TOC]','',insertToc);
cmd('indent','增加缩进','Ctrl+]',()=>changeIndent(1));
cmd('outdent','减少缩进','Ctrl+[',()=>changeIndent(-1));
cmd('bold','加粗','Ctrl+B',()=>doWrap('bold'));
cmd('italic','斜体','Ctrl+I',()=>doWrap('italic'));
cmd('underline','下划线','Ctrl+U',()=>doWrap('underline'));
cmd('strike','删除线','Alt+Shift+5',()=>doWrap('strike'));
cmd('mark','高亮','Ctrl+E',()=>doWrap('mark'));
cmd('inlineCode','行内代码','Ctrl+Shift+`',()=>doWrap('code'));
cmd('link','链接…','Ctrl+K',openLinkModal);
cmd('image','插入图片…','Ctrl+Shift+I',pickImage);
cmd('clearInline','清除格式','Ctrl+\\',()=>{stripInline();});
cmd('removeBlankLines','移除空行','',()=>{removeBlankLines();});
cmd('dateTime','插入日期时间','',insertDate);
cmd('sidebar','切换侧边栏','Ctrl+Shift+L',toggleSidebar);
cmd('source','源码模式','Ctrl+/',toggleSource);
cmd('focus','专注模式','F8',toggleFocus);
cmd('typewriter','打字机模式','F9',toggleTypewriter);
cmd('fullscreen','全屏','F11',toggleFullscreen);
cmd('appWindow','无边框应用窗口','',openAppWindow);
cmd('installGuide','安装为应用 / 添加到主屏幕…','',showInstallGuide);
cmd('installNative','立即安装 MarkEditor','',installNativeApp);
cmd('backupExport','导出本地备份…','',exportLocalBackup);
cmd('backupImport','导入本地备份…','',importLocalBackup);
cmd('zoomIn','放大','Ctrl+Shift+=',()=>setZoom(State.zoom+0.1));
cmd('zoomOut','缩小','Ctrl+Shift+-',()=>setZoom(State.zoom-0.1));
cmd('zoomReset','重置缩放','Ctrl+Shift+0',()=>setZoom(1));
cmd('pageNarrow','页面宽度 · 窄','',()=>setPageWidth('narrow'));
cmd('pageStandard','页面宽度 · 标准','',()=>setPageWidth('standard'));
cmd('pageWide','页面宽度 · 宽','',()=>setPageWidth('wide'));
cmd('pageFull','页面宽度 · 全屏','',()=>setPageWidth('full'));
cmd('headingNumber','标题自动编号','',toggleHeadingNumber);
cmd('headingStart1','编号起始 · H1','',()=>setHeadingStartLevel(1));
cmd('headingStart2','编号起始 · H2','',()=>setHeadingStartLevel(2));
cmd('headingStart3','编号起始 · H3','',()=>setHeadingStartLevel(3));
cmd('headingStart4','编号起始 · H4','',()=>setHeadingStartLevel(4));
cmd('settings','偏好与导出设置…','Ctrl+,',openSettings);
cmd('pluginSelfCheck','插件入口自检','',openPluginSelfCheck);
cmd('aiPolish','AI 润色','',()=>runAiAction('polish'));
cmd('aiRewrite','AI 改写','',()=>runAiAction('rewrite'));
cmd('aiTranslate','AI 翻译','',()=>runAiAction('translate'));
cmd('aiSummarize','AI 总结摘要','',()=>runAiAction('summarize'));
cmd('aiContinue','AI 续写','',()=>runAiAction('continue'));
cmd('aiCustom','AI 自定义指令…','',()=>runAiAction('custom'));
fillAboutModal();
cmd('about','关于 MarkEditor','',()=>showModal('#about-modal'));
cmd('welcome','欢迎使用文档','',loadWelcome);
Cmds.forEach(c=>{c._hot=parseHot(c.hot);});
// 所有命令已注册，重建命令映射供菜单/工具栏/快捷键查找
setCmdMap(Object.fromEntries(Cmds.map(c=>[c.id,c])));
document.addEventListener('keydown',e=>{
  if(e.__meHandled)return;
  if(editor.contains(e.target)||e.target===sourceArea)return;
  if($('#cmdk').classList.contains('show')||$('.modal-mask.show'))return;
  globalKeydown(e);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeAllPopups();}});
document.addEventListener('mousedown',e=>{
  const t=e.target;
  if(!t.closest('.menu-root'))closeMenus();
  if(!t.closest('.mi-sub'))closeSubmenus();
  if(!t.closest('#ctx-menu'))closeEditorContextMenu(false);
  if(!t.closest('#img-ctx-menu'))$('#img-ctx-menu').classList.remove('show');
  if(!t.closest('#file-ctx-menu')&&!t.closest('#file-tree .tree-row'))hideFileContextMenu();
});
$('#settings-ok').onclick=commitSettings;
$('#settings-reset').onclick=()=>{State.settings=JSON.parse(JSON.stringify(DEFAULT_SETTINGS));saveSettings();applyAppearance();openSettings();};
$$('.modal-mask').forEach(m=>m.addEventListener('mousedown',e=>{if(e.target===m)m.classList.remove('show');}));
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('.modal-mask').classList.remove('show')));
$('#link-ok').addEventListener('click',()=>{
  const t=$('#link-text').value.trim()||$('#link-url').value.trim();
  const u=$('#link-url').value.trim();if(!u)return toast('请输入链接地址');
  closeModal('#link-modal');
  const {root,caret}=takeLinkState();
  if(!root||!document.contains(root)){editor.focus();return;}
  const c=caret||{s:0,e:0};const src=nodeToMd(root);
  const tt=t.replace(/([\\[\\]])/g,'\\$1');
  const uu=u.replace(/\)/g,'%29').replace(/\s/g,'%20');
  const ins='['+tt+']('+uu+')';
  const ns=src.slice(0,c.s)+ins+src.slice(c.e),end=c.s+ins.length;
  if(root.tagName==='TD'||root.tagName==='TH'){
    root.innerHTML=cellRender(ns);invalidateTextNodes(root);ensureColResizer(root);setCaret(root,end,end);scheduleMutate();
  }else{
    rerenderBlock(root,ns,c.s,end);
  }
  editor.focus();commitHistory('struct');
});
$('#link-modal').addEventListener('keydown',e=>{if(e.key==='Enter')$('#link-ok').click();});
$('#cmdk-input').addEventListener('input',()=>{paletteReset();renderPalette();});
$('#cmdk').addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'){e.preventDefault();paletteMove(1);renderPalette();}
  if(e.key==='ArrowUp'){e.preventDefault();paletteMove(-1);renderPalette();}
  if(e.key==='Enter'){e.preventDefault();execPalette();}
  if(e.key==='Escape')$('#cmdk').classList.remove('show');
});
$('#cmdk').addEventListener('mousedown',e=>{if(e.target.id==='cmdk')e.target.classList.remove('show');});
$('#file-search-input').addEventListener('input',()=>{fileSearchReset();(currentFileSearchMode()==='quick'?quickSearchInput:globalSearchInput)();});
$('#file-search').addEventListener('keydown',e=>{if(e.key==='Escape')$('#file-search').classList.remove('show');else if(e.key==='ArrowDown'){e.preventDefault();fileSearchMove(1);paintWorkspaceSearch();}else if(e.key==='ArrowUp'){e.preventDefault();fileSearchMove(-1);paintWorkspaceSearch();}else if(e.key==='Enter'){e.preventDefault();openWorkspaceSelected();}});
$('#file-search').addEventListener('mousedown',e=>{if(e.target.id==='file-search')e.currentTarget.classList.remove('show');});
/* ---------- 编辑器右键菜单：ARIA menu + 键盘可达 ---------- */
let ctxMenuReturnFocus=null;
function ctxMenuButtons(m){return Array.from(m.querySelectorAll('button.mi'));}
function focusCtxMenuItem(m,index){
  const items=ctxMenuButtons(m);if(!items.length)return;
  const i=Math.max(0,Math.min(items.length-1,index));
  items.forEach(el=>{el.tabIndex=-1;});
  const el=items[i];el.tabIndex=0;
  try{el.focus({preventScroll:true});}catch(e){el.focus();}
}
function closeEditorContextMenu(restoreFocus){
  const m=$('#ctx-menu');if(!m)return;
  const wasOpen=m.classList.contains('show');
  m.classList.remove('show');
  const target=ctxMenuReturnFocus;ctxMenuReturnFocus=null;
  if(restoreFocus&&wasOpen){
    const dest=(target&&document.contains(target)&&typeof target.focus==='function')?target:editor;
    try{dest.focus({preventScroll:true});}catch(e){try{dest.focus();}catch(err){}}
  }
}
/* Shift+F10 / ContextMenu 键没有鼠标坐标：以选区（或光标所在块）的矩形为锚点，再用和鼠标一致的视口夹取。 */
function editorCaretPoint(){
  const sel=getSelection();
  let r=null;
  if(sel&&sel.rangeCount){
    const range=sel.getRangeAt(0);
    try{r=range.getBoundingClientRect();}catch(e){}
    if(!r||(!r.width&&!r.height)){
      const rects=range.getClientRects&&range.getClientRects();
      if(rects&&rects.length)r=rects[rects.length-1];
    }
  }
  if(!r||(!r.width&&!r.height&&!r.top&&!r.left)){
    const b=activeBlock();if(b)r=b.getBoundingClientRect();
  }
  if(!r||(!r.width&&!r.height&&!r.top&&!r.left)){
    const er=editor.getBoundingClientRect();
    r={left:er.left+24,top:er.top+24,right:er.left+24,bottom:er.top+24,width:0,height:0};
  }
  return {x:Math.round(r.left+Math.min(12,(r.width||0)/2)),y:Math.round(r.bottom||r.top)};
}
function openEditorContextMenu(x,y,opts){
  const m=$('#ctx-menu');if(!m)return;
  const viaKeyboard=!!(opts&&opts.viaKeyboard);
  const ae=document.activeElement;
  ctxMenuReturnFocus=(ae&&ae!==document.body&&!m.contains(ae))?ae:editor;
  m.innerHTML='';
  contextMenuItems('editor',CTX).forEach(entry=>{
    if(entry==='-'){
      const sep=document.createElement('div');sep.className='mi-sep';sep.setAttribute('role','separator');
      m.appendChild(sep);return;
    }
    const plugin=typeof entry==='object'&&entry?entry:null;
    const c=plugin?(plugin.command?CmdMap[plugin.command]:null):CmdMap[entry];
    if(!c&&!(plugin&&plugin.run))return;
    const label=c?c.title:(plugin.label||'');
    const b=document.createElement('button');b.type='button';b.className='mi'+(plugin&&plugin.danger?' danger':'');
    b.setAttribute('role','menuitem');b.tabIndex=-1;
    if(c)b.dataset.cmd=c.id;
    b.dataset.menuId=plugin?plugin.id:'';
    b.innerHTML='<span>'+escapeHtml(label)+'</span><span class="mi-k">'+(c&&c.hot?escapeHtml(hotLabel(c.hot)):'')+'</span>';
    // 与菜单栏一致：mousedown 不抢编辑器焦点/选区；执行前刷新当前帧视图，撤销才能回到右键位置而不是上一次编辑处
    b.addEventListener('mousedown',ev=>ev.preventDefault());
    b.onclick=async()=>{
      const restoreTo=ctxMenuReturnFocus;
      closeEditorContextMenu(false);
      updateCurrentHistoryView();
      if(c)c.run();else if(plugin&&plugin.run)await plugin.run({editor,context:'editor'});
      if(!c||(c.id!=='undo'&&c.id!=='redo'))commitHistory('struct');
      // 键盘激活后焦点停在已隐藏的菜单按钮上；命令自己没接管焦点（如没打开弹窗）时还给编辑器
      const now=document.activeElement;
      if(!now||now===document.body||m.contains(now)){
        const dest=(restoreTo&&document.contains(restoreTo)&&typeof restoreTo.focus==='function')?restoreTo:editor;
        try{dest.focus({preventScroll:true});}catch(e){try{dest.focus();}catch(err){}}
      }
    };
    m.appendChild(b);
  });
  m.classList.add('show');
  // 菜单项较多时用双列压缩高度；再按真实尺寸夹取到视口内，避免在屏幕下方右键时越界。
  m.classList.toggle('two-col',m.querySelectorAll('.mi').length>=10);
  m.style.left='0px';m.style.top='0px';
  const mr=m.getBoundingClientRect();
  const left=Math.max(8,Math.min(x,window.innerWidth-mr.width-8));
  const top=Math.max(8,Math.min(y,window.innerHeight-mr.height-8));
  m.style.left=left+'px';m.style.top=top+'px';
  const items=ctxMenuButtons(m);
  if(items.length){items[0].tabIndex=0;focusCtxMenuItem(m,0);}
  void viaKeyboard;
}
editorHost.addEventListener('contextmenu',e=>{
  e.preventDefault();
  let x=e.clientX,y=e.clientY;
  if(x===0&&y===0){const pt=editorCaretPoint();x=pt.x;y=pt.y;}
  openEditorContextMenu(x,y);
});
editorHost.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){
    e.preventDefault();e.stopPropagation();
    const pt=editorCaretPoint();
    openEditorContextMenu(pt.x,pt.y,{viaKeyboard:true});
  }
});
$('#ctx-menu').addEventListener('keydown',e=>{
  const m=e.currentTarget,items=ctxMenuButtons(m);
  if(!items.length)return;
  const i=items.indexOf(document.activeElement);
  const k=e.key;
  if(k==='Escape'||k==='Tab'){e.preventDefault();e.stopPropagation();closeEditorContextMenu(true);return;}
  if(k==='ArrowDown'){e.preventDefault();e.stopPropagation();focusCtxMenuItem(m,i<0?0:Math.min(items.length-1,i+1));return;}
  if(k==='ArrowUp'){e.preventDefault();e.stopPropagation();focusCtxMenuItem(m,i<0?items.length-1:Math.max(0,i-1));return;}
  if(k==='Home'){e.preventDefault();e.stopPropagation();focusCtxMenuItem(m,0);return;}
  if(k==='End'){e.preventDefault();e.stopPropagation();focusCtxMenuItem(m,items.length-1);return;}
  if((k==='Enter'||k===' ')&&i>=0){e.preventDefault();e.stopPropagation();items[i].click();return;}
});
$('#outline-filter').addEventListener('input',refreshOutline);
$('#outline-level').addEventListener('click',()=>{State.outlineMaxLevel=State.outlineMaxLevel===6?3:State.outlineMaxLevel===3?2:6;$('#outline-level').textContent='H'+State.outlineMaxLevel;refreshOutline();});
$('#outline-toggle-all').addEventListener('click',()=>{
  const all=$$('.heading',editor);
  const keyOf=new Map(all.map((h,i)=>[h,String(i)]));
  const heads=all.filter(h=>+h.dataset.level<=State.outlineMaxLevel);
  const flags=computeHasChild(heads);
  const hasChild=new Set(heads.map((h,i)=>flags[i]?keyOf.get(h):null).filter(Boolean));
  const anyExpanded=heads.some(h=>hasChild.has(keyOf.get(h))&&!State.outlineCollapsed.has(keyOf.get(h)));
  if(anyExpanded){heads.forEach(h=>{if(hasChild.has(keyOf.get(h)))State.outlineCollapsed.add(keyOf.get(h));});}
  else State.outlineCollapsed.clear();
  syncOutlineVisibility();
});
paperScroll.addEventListener('scroll',()=>{
  clearTimeout(spyT);spyT=setTimeout(()=>{
    const {tops,heads}=getHeadingOffsets();let cur=null;
    const scrollTop=paperScroll.scrollTop+80;
    let lo=0,hi=tops.length-1;
    while(lo<=hi){const mid=(lo+hi)>>1;if(tops[mid]<=scrollTop){cur=heads[mid];lo=mid+1;}else hi=mid-1;}
    if(!cur&&heads.length&&tops[0]<paperScroll.scrollTop+paperScroll.clientHeight)cur=heads[0];
    const idx=cur?heads.indexOf(cur):-1;
    const next=idx>=0?$('#outline .ol-item[data-target="'+idx+'"]'):null;
    if(next===_spyActive&&(!next||next.classList.contains('active')))return;
    if(_spyActive)_spyActive.classList.remove('active');
    if(next)next.classList.add('active');
    _spyActive=next;
  },60);
});
window.addEventListener('resize',invalidateHeadingOffsets);
editorHost.addEventListener('load',e=>{if(e.target.tagName==='IMG')invalidateHeadingOffsets();},true);
$('#st-file').addEventListener('click',()=>{const v=prompt('文件名',State.filename);if(v&&v.trim()){State.filename=(v.trim().endsWith('.md')||v.trim().endsWith('.markdown')||v.trim().endsWith('.txt'))?v.trim():v.trim()+'.md';updateFileStatus();saveDraft();}});
$('#sb-backdrop').addEventListener('click',toggleSidebar);
window.addEventListener('resize',()=>{
  const bd=$('#sb-backdrop');if(!bd)return;
  if(window.matchMedia('(min-width:821px)').matches)bd.classList.remove('show');
  else if(!$('#sidebar').classList.contains('collapsed'))bd.classList.add('show');
});
$('#st-source').addEventListener('mousedown',e=>e.preventDefault());
$('#st-source').onclick=toggleSource;
$('#st-focus').onclick=toggleFocus;
$('#st-typewriter').onclick=toggleTypewriter;
$('#st-sidebar').onclick=toggleSidebar;
$('#btn-app-window').onclick=openAppWindow;
$('#install-app-window').onclick=()=>{closeModal('#install-modal');openAppWindow();};
$('#zoom-in').onclick=()=>setZoom(State.zoom+0.1);
$('#zoom-out').onclick=()=>setZoom(State.zoom-0.1);
$('#st-zoom').onclick=()=>setZoom(1);
(function(){
  const sth=$('#st-plugin-health');if(!sth)return;
  const openHealth=()=>{openSettings();const p=$('#plugin-selfcheck');if(!p)return;if(typeof p.scrollIntoView==='function')p.scrollIntoView({block:'center'});if(typeof p.focus==='function')p.focus({preventScroll:true});};
  sth.addEventListener('click',openHealth);
  sth.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openHealth();}});
})();
document.addEventListener('click',e=>{const el=e.target.closest&&e.target.closest('#st-hn');if(!el)return;const next=(State.hn.startLevel||1)>=4?1:(State.hn.startLevel||1)+1;setHeadingStartLevel(next);});
(function(){
  const handle=$('#sb-resize');let dragging=false;
  handle.addEventListener('mousedown',e=>{dragging=true;handle.classList.add('drag');e.preventDefault();});
  document.addEventListener('mousemove',e=>{if(!dragging)return;
    const w=Math.max(180,Math.min(480,e.clientX));$('#sidebar').style.flexBasis=w+'px';$('#sidebar').style.width=w+'px';});
  document.addEventListener('mouseup',()=>{dragging=false;handle.classList.remove('drag');});
})();
$('#find-q').addEventListener('input',debounce(()=>runFind(true),120));
$('#find-case').onclick=e=>{e.target.classList.toggle('on');runFind(true);};
$('#find-regex').onclick=e=>{e.target.classList.toggle('on');runFind(true);};
$('#find-next').onclick=()=>gotoMatch(findIdx+1);
$('#find-prev').onclick=()=>gotoMatch(findIdx-1);
$('#find-close').onclick=()=>closeFind();
$('#find-q').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();gotoMatch(findIdx+(e.shiftKey?-1:1));}if(e.key==='Escape')closeFind();});
$('#find-replace-one').onclick=replaceOne;
$('#find-replace-all').onclick=replaceAll;
sourceArea.addEventListener('beforeinput',e=>{
  // 接管 textarea 原生撤销/重做（右键菜单、系统快捷键）；键盘 Ctrl+Z 已在 keydown 中处理过则跳过
  if(/^history(?:Undo|Redo)$/.test(e.inputType||'')){
    e.preventDefault();
    if(History.undoKeyHandled){History.undoKeyHandled=false;return;}
    if(e.inputType==='historyUndo')undo();else redo();
    return;
  }
  if(State.composing)return;
  updateCurrentHistoryView();
});
sourceArea.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||['Tab','Backspace','Delete','Enter'].includes(e.key))updateCurrentHistoryView();
  if(e.key==='Tab'){
    // 源码区同样要先让 Ctrl+Tab / Ctrl+Shift+Tab 走标签切换，再做缩进
    if((e.ctrlKey||e.metaKey)&&globalKeydown(e))return;
    e.preventDefault();wrapTextareaSel('  ','');return;
  }
  globalKeydown(e);
});
sourceArea.addEventListener('compositionstart',()=>{updateCurrentHistoryView();State.composing=true;});
sourceArea.addEventListener('compositionend',()=>{State.composing=false;markDirty();saveDraft();commitHistory('typing');});
}
