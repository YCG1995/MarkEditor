/* commands/app.js — 应用级命令、弹层联动与命令/事件总装（bootstrap_commands）。 */
import { State, editor, editorHost, persistedMd, toast, APP_VERSION, $, APP_REPO, APP_RELEASE, $$, escapeHtml, saveSettings, DEFAULT_SETTINGS, updateFileStatus, markDirty, APP_SITE, debounce, paperScroll, sourceArea, applyAppearance } from '../core.js';
import { activeBlock, cellRender, invalidateTextNodes, ensureColResizer, setCaret, scheduleMutate, rerenderBlock, changeIndent, stripInline, removeBlankLines } from '../caret.js';
import { nodeToMd } from '../serialize.js';
import { commitHistory, undo, redo, History, updateCurrentHistoryView } from '../history.js';
import { fileOpen, fileOpenFile, refreshFileTree, switchSidebarPane, fileSave, exportHtml, exportWord, exportDocx, exportEditableHtml, pickImage, loadWelcome, hideFileContextMenu, saveDraft } from '../io.js';
import { copyText } from '../line-type.js';
import { openFind, runFind, gotoMatch, replaceOne, replaceAll, findIdx, closeFind } from './find.js';
import { openSettings, commitSettings } from './settings.js';
import { computeHasChild, refreshOutline, syncOutlineVisibility, invalidateHeadingOffsets, getHeadingOffsets } from './outline.js';
import { tabNew, tabCloseActive, tabNext } from '../tabs.js';
import { exportBackup, pickBackupFile } from '../backup.js';
import { openTrash } from './trash-ui.js';
import { refreshInstallUi, promptInstall } from '../pwa.js';
import { contextMenuItems } from '../menu-registry.js';
import { Cmds, cmd, hotLabel, CmdMap, setCmdMap } from './registry.js';
import { openPalette, renderPalette, execPalette, openWorkspaceSearch, paintWorkspaceSearch, quickSearchInput, globalSearchInput, paletteReset, paletteMove, fileSearchReset, fileSearchMove, currentFileSearchMode, openWorkspaceSelected } from './search.js';
import { openPluginSelfCheck } from '../plugins/self-check-runtime.js';
import { closeMenus, closeSubmenus, copyRich, showModal, closeModal, openLinkModal, openTableModal, linkTarget, linkCaret, CTX, takeLinkState } from './menus.js';
import { openVersionHistory } from './version-ui.js';
import { importCsv } from '../table.js';
import { setBlockType, doWrap, wrapTextareaSel } from './format.js';
import { insertCodeblock, insertMath, insertMermaid, insertMarkmap, insertWavedrom, insertChart, insertFunctionPlot, insertHr, insertToc, insertDate } from './insert.js';
import { parseHot, globalKeydown, closeAllPopups } from './keyboard.js';
import { toggleSidebar, toggleSource, toggleFocus, toggleTypewriter, configuredPrint, toggleSpellcheck, setZoom, setPageWidth, toggleHeadingNumber, setHeadingStartLevel } from './view.js';

export function fillAboutModal(){
  $('#about-version').textContent='V'+APP_VERSION;
  const set=(sel,href,text)=>{const a=$(sel);a.href=href;a.textContent=text;};
  set('#about-repo',APP_REPO,APP_REPO.replace(/^https?:\/\/github\.com\//,''));
  set('#about-site',APP_SITE,APP_SITE.replace(/^https?:\/\//,''));
  set('#about-download',APP_RELEASE,'Release MarkEditor v'+APP_VERSION);
}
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
let spyT=null,_spyActive=null;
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