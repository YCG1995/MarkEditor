/* 菜单、最近记录与选区浮动工具栏：与命令实现解耦。 */
import { $, $$, State, editor, editorHost, escapeHtml, toast, log, warnLog, ensureHandlePermission, recentAll, recentDelete, recentPut, lsSet, confirmDiscard } from '../core.js';
import { CmdMap, hotLabel } from './registry.js';
import { THEMES, setTheme } from './settings.js';
import { openMdFile, refreshFileTree, switchSidebarPane, cancelPendingWorkspaceRestore } from '../io.js';
import { activeBlock, isTextBlock, getCaret, setCaret, afterImmediate } from '../caret.js';
import { buildTable, buildTextBlock } from '../blocks.js';
import { activeCell } from '../table-dom.js';
import { nodeToMd, serialize } from '../serialize.js';
import { cleanInlineHtml } from '../export/shared.js';
import { buildExportBody } from '../export/html.js';
import { emit, on } from '../events.js';
/* ---------- 菜单 ---------- */
/* 菜单按「对象分组 + 单一归属」组织：同一命令只在一个菜单出现；子菜单只允许一层（renderMenuItems 不支持三级）。
   每个菜单的可点项控制在 12 项以内：桌面 .menu-dropdown 上限 70vh，窄屏是 min(88vh, 100dvh - 96px)，
   超限就会在菜单内部滚动。改这里必须同步 docs/menu-density-baseline.json，并跑 npm run check:menus。 */
export const MENUS=[
 /* 文件：文档（新建/保存）→ 位置（打开/工作区/最近）→ 产出（导出/备份/模板），20 个命令收到 12 个可点项 */
 {label:'文件',items:['new','tabNew','openFile',{sub:'工作区',items:['open','refreshWorkspace','resourceManager']},'-',{sub:'最近文件',recent:'file'},{sub:'最近工作区',recent:'workspace'},'-','save','saveAs','-',{sub:'导出与打印',items:['exportHtml','exportEditable','exportDocx','exportWord','copyMd','print']},{sub:'版本与备份',items:['versionHistory','backupExport','backupImport']},{sub:'模板',items:['templateNew','templateSave']}]},
 {label:'编辑',items:['undo','redo','-','find','replace','globalSearch','quickOpen','palette','-','mdPadding','copyRich','-',{sub:'检查与修复',items:['markdownLint','easyModify','spellcheck']},'-','navBack','navForward']},
 {label:'段落',items:['text',{sub:'标题',items:['h1','h2','h3','h4','h5','h6']},'-','quote','ul','ol','task','-','indent','outdent','easyUnwrapBlock']},
 {label:'格式',items:['bold','italic','underline','strike','mark','inlineCode','-','clearInline','removeBlankLines','formatEnhance','-',{sub:'文本转换',items:[{cmd:'textUpper',label:'转为大写'},{cmd:'textLower',label:'转为小写'},{cmd:'textTitle',label:'单词首字母大写'},{cmd:'textFullWidth',label:'转为全角'},{cmd:'textHalfWidth',label:'转为半角'},{cmd:'textSortLines',label:'按行排序'},{cmd:'textUniqueLines',label:'按行去重'},{cmd:'textTrimEnds',label:'去除行尾空格'}]},{sub:'文字样式',items:[{cmd:'styleSuper',label:'上标'},{cmd:'styleSub',label:'下标'},{cmd:'styleFontUp',label:'增大字号'},{cmd:'styleFontDown',label:'减小字号'},{cmd:'styleSpacingUp',label:'增大字距'},{cmd:'styleSpacingDown',label:'减小字距'},{cmd:'styleClear',label:'清除文字样式'}]},{sub:'AI 助手',items:['aiPolish','aiRewrite','aiTranslate','aiSummarize','aiContinue','aiCustom']}]},
 {label:'插入',items:['codeblock','mathblock',{sub:'图表',items:['mermaidblock','markmapblock','wavedromblock','chartblock','functionplotblock']},'-','table','tableEnhance','hr','toc','-','link','image','dateTime']},
 {label:'视图',items:['sidebar',{sub:'面板',items:['showFiles','showOutline','rightOutline','actionDock','appWindow']},{sub:'阅读',items:['focus','typewriter','readOnly','noImage','staticMarkers','blurMode']},'-','source','fullscreen','-',{sub:'折叠全部',items:['collapseAll','expandAll','collapseAllLists','expandAllLists']},{sub:'书签',items:['bookmarkToggle','bookmarkList','bookmarkPrev','bookmarkNext']},'-',{sub:'主题',items:THEMES.map(t=>({theme:t[0],label:t[1]}))},{sub:'页面宽度',items:['pageNarrow','pageStandard','pageWide','pageFull']},{sub:'缩放',items:['zoomOut','zoomReset','zoomIn']},'-',{sub:'标题编号',items:['headingNumber',{cmd:'headingStart1',label:'从 H1 开始'},{cmd:'headingStart2',label:'从 H2 开始'},{cmd:'headingStart3',label:'从 H3 开始'},{cmd:'headingStart4',label:'从 H4 开始'}]}]},
 {label:'帮助',items:['settings','installGuide','hotkeys','-','about','welcome']},
];
/* 子菜单统一关闭入口：同步 aria-expanded，避免顶层菜单关闭/点击外部后残留 aria 状态。 */
export function closeSubmenus(except){
  $$('#menu-slot .mi-sub').forEach(sub=>{
    if(except&&sub===except)return;
    sub.classList.remove('open');
    sub.setAttribute('aria-expanded','false');
  });
}
export function closeMenus(){
  closeSubmenus();
  $$('#menu-slot .menu-root').forEach(root=>{
    root.classList.remove('open');
    const trig=$('.menu-trigger',root);if(trig)trig.setAttribute('aria-expanded','false');
  });
  $$('#menu-slot .menu-dropdown > .mi').forEach(el=>{el.tabIndex=-1;});
}
/* 菜单键盘可达性：menu / menuitem 语义 + 方向键 roving focus，Esc 关闭并把焦点还给触发器。
   鼠标依旧走 mousedown 打开、不抢焦点；键盘（Enter/Space/↓/↑）打开才把焦点送进菜单。 */
function menuItems(container){
  return Array.from(container.children).filter(el=>el.classList&&el.classList.contains('mi'));
}
function focusAt(container,index){
  const items=menuItems(container);if(!items.length)return;
  const i=Math.max(0,Math.min(items.length-1,index));
  items.forEach(el=>{el.tabIndex=-1;});
  const el=items[i];el.tabIndex=0;el.focus();
}
function currentIndex(container){
  const items=menuItems(container);return items.indexOf(document.activeElement);
}
export function buildMenus(){
  const slot=$('#menu-slot');slot.innerHTML='';
  MENUS.forEach((m,idx)=>{
    const root=document.createElement('div');root.className='menu-root';
    const trig=document.createElement('button');trig.className='menu-trigger';trig.id='menu-trigger-'+idx;trig.textContent=m.label;
    trig.setAttribute('aria-haspopup','true');trig.setAttribute('aria-expanded','false');
    const dd=document.createElement('div');dd.className='menu-dropdown';dd.id='menu-dropdown-'+idx;
    dd.setAttribute('role','menu');dd.setAttribute('aria-labelledby',trig.id);
    trig.setAttribute('aria-controls',dd.id);
    renderMenuItems(dd,m.items);
    root.append(trig,dd);slot.appendChild(root);
    const openRoot=()=>{closeMenus();root.classList.add('open');trig.setAttribute('aria-expanded','true');refreshMenuChecks();};
    trig.addEventListener('mousedown',ev=>{
      ev.preventDefault();
      const wasOpen=root.classList.contains('open');
      closeMenus();
      if(!wasOpen)openRoot();
    });
    trig.addEventListener('keydown',ev=>{
      const k=ev.key;
      if(k==='ArrowDown'||k==='ArrowUp'){
        ev.preventDefault();openRoot();focusAt(dd,k==='ArrowDown'?0:menuItems(dd).length-1);return;
      }
      if(k==='Enter'||k===' '||k==='Spacebar'){
        ev.preventDefault();openRoot();focusAt(dd,0);return;
      }
      if(k==='Escape'&&root.classList.contains('open')){ev.preventDefault();closeMenus();trig.focus();}
    });
    dd.addEventListener('keydown',ev=>{
      const k=ev.key,items=menuItems(dd),i=currentIndex(dd);
      if(k==='Escape'){ev.preventDefault();ev.stopPropagation();closeMenus();trig.focus();return;}
      if(k==='Tab'){ev.preventDefault();closeMenus();trig.focus();return;}
      if(k==='ArrowDown'){ev.preventDefault();ev.stopPropagation();focusAt(dd,i<0?0:i+1);return;}
      if(k==='ArrowUp'){ev.preventDefault();ev.stopPropagation();focusAt(dd,i<0?items.length-1:i-1);return;}
      if(k==='Home'){ev.preventDefault();ev.stopPropagation();focusAt(dd,0);return;}
      if(k==='End'){ev.preventDefault();ev.stopPropagation();focusAt(dd,items.length-1);return;}
    });
    root.addEventListener('mouseenter',()=>{
      if($$('.menu-root.open').length&&!root.classList.contains('open'))openRoot();
    });
  });
  refreshMenuChecks();
}
export async function handleAtPath(root,path){
  const parts=String(path||'').split('/').filter(Boolean);if(!root||!parts.length)return null;let dir=root;
  for(let i=0;i<parts.length-1;i++)dir=await dir.getDirectoryHandle(parts[i]);return dir.getFileHandle(parts[parts.length-1]);
}
async function recentRecordAlive(record){
  if(!record||!record.handle)return false;
  try{
    if(record.kind==='file'){await record.handle.getFile();return true;}
    if(record.kind==='workspace'){
      // 目录被移动/删除时，迭代器会立即抛 NotFoundError；空目录也能正常结束。
      const it=record.handle.values();await it.next();return true;
    }
  }catch(e){return false;}
  return true;
}
export async function openRecentRecord(record,ask=true){
  if(!record){warnLog('历史记录为空');return;}
  cancelPendingWorkspaceRestore();
  log('准备打开历史记录:',record.kind,record.name);
  if(!confirmDiscard()){log('用户取消切换历史记录');return;}
  const mode=record.kind==='workspace'?'readwrite':'read';
  if(!await ensureHandlePermission(record.handle,mode,ask)){warnLog('历史记录权限被拒绝:',record.name);toast('未获得访问权限');return;}
  if(!await recentRecordAlive(record)){
    warnLog('历史记录已失效:',record.name);
    toast('最近记录已失效：'+(record.name||'未知位置')+'，请重新打开');
    await recentDelete(record.id);
    return;
  }
  if(record.kind==='workspace'){
    State.workspaceRoot=record.handle;State.dirHandle=record.handle;State.workspaceWritable=true;
    State.expandedDirs=new Set(record.expanded||['']);State.currentPath=record.currentPath||'';
    $('#workspace-name').textContent=record.name;switchSidebarPane('files-pane');await refreshFileTree();
    record.ts=Date.now();await recentPut(record);lsSet('me-last-workspace',record.id);
    if(record.currentPath){try{const fh=await handleAtPath(record.handle,record.currentPath);await openMdFile(fh,record.currentPath,true);}catch(e){console.error('[MarkEditor] 恢复工作区当前文件失败:',e);}}
    log('工作区恢复完成:',record.name);toast('已恢复工作区 '+record.name);return;
  }
  if(record.dirHandle&&await ensureHandlePermission(record.dirHandle,'read',false)){State.workspaceRoot=record.workspace?record.dirHandle:null;State.dirHandle=record.dirHandle;}
  else{State.workspaceRoot=null;State.dirHandle=null;log('关联目录权限不可用，继续打开文件本身');}
  const opened=await openMdFile(record.handle,record.path||record.name,true);log('历史文件打开结果:',record.name,opened);
}
export async function renderRecentPanel(panel,kind,force=false){
  if(panel.dataset.loading==='1'||(!force&&panel.dataset.loaded==='1'))return;
  panel.dataset.loading='1';log('读取最近记录:',kind);
  const items=await recentAll(kind);panel.innerHTML='';panel.dataset.loading='0';panel.dataset.loaded='1';
  log('最近记录数量:',kind,items.length);
  if(!items.length){panel.innerHTML='<button class="mi" disabled>暂无最近记录</button>';return;}
  items.forEach(item=>{const b=document.createElement('button');b.className='mi';b.textContent=item.path||item.name;b.title=item.name;b.onclick=async()=>{log('点击最近记录:',item.kind,item.name,item.path||'');try{await openRecentRecord(item,true);}catch(e){console.error('[MarkEditor] 打开历史记录失败:',e);toast('打开历史记录失败: '+(e.message||e),4000);}finally{closeMenus();}};panel.appendChild(b);});
  const sep=document.createElement('div');sep.className='mi-sep';panel.appendChild(sep);
  const clear=document.createElement('button');clear.className='mi';clear.textContent='清除最近记录';clear.onclick=async()=>{log('清除最近记录:',kind);for(const item of items)await recentDelete(item.id);panel.dataset.loaded='0';panel.innerHTML='<button class="mi" disabled>暂无最近记录</button>';};panel.appendChild(clear);
}
export function renderMenuItems(container,items){
  container.innerHTML='';
  items.forEach(it=>{
    if(it==='-'){const s=document.createElement('div');s.className='mi-sep';s.setAttribute('role','separator');container.appendChild(s);return;}
    if(typeof it==='object'&&it.sub){
      const wrap=document.createElement('div');wrap.className='mi mi-sub';wrap.tabIndex=0;
      wrap.setAttribute('role','menuitem');wrap.setAttribute('aria-haspopup','true');wrap.setAttribute('aria-expanded','false');
      wrap.innerHTML='<span class="mi-check"></span><span>'+escapeHtml(it.sub)+'</span><span class="mi-caret">▸</span>';
      const panel=document.createElement('div');panel.className='mi-sub-panel';panel.setAttribute('role','menu');
      const placePanel=()=>{const r=wrap.getBoundingClientRect();
        panel.style.top=r.top+'px';
        let left=r.right+2;
        if(left+200>window.innerWidth)left=r.left-202;
        panel.style.left=left+'px';};
      const setOpen=open=>{
        if(open)closeSubmenus(wrap);
        wrap.classList.toggle('open',open);
        wrap.setAttribute('aria-expanded',open?'true':'false');
        if(open){placePanel();if(it.recent){log('展开最近记录菜单:',it.recent);renderRecentPanel(panel,it.recent,true);}}
      };
      const firstItem=()=>panel.querySelector('button:not([disabled])');
      wrap.addEventListener('mouseenter',()=>{placePanel();if(it.recent)renderRecentPanel(panel,it.recent);});
      wrap.addEventListener('focusin',e=>{placePanel();if(it.recent&&e.target===wrap)renderRecentPanel(panel,it.recent);});
      wrap.addEventListener('click',e=>{if(e.target.closest('.mi-sub-panel'))return;e.stopPropagation();setOpen(!wrap.classList.contains('open'));});
      wrap.addEventListener('keydown',e=>{
        const key=e.key;
        if(key==='Enter'||key===' '||key==='Spacebar'){
          e.preventDefault();e.stopPropagation();
          const open=!wrap.classList.contains('open');setOpen(open);
          if(open){const first=firstItem();if(first)requestAnimationFrame(()=>first.focus());}
          return;
        }
        if(key==='ArrowRight'){
          e.preventDefault();e.stopPropagation();setOpen(true);
          const first=firstItem();if(first)requestAnimationFrame(()=>first.focus());
          return;
        }
        if(key==='ArrowLeft'&&wrap.classList.contains('open')){
          e.preventDefault();e.stopPropagation();setOpen(false);wrap.focus();
        }
      });
      panel.addEventListener('keydown',e=>{
        const k=e.key;
        if(k==='ArrowLeft'||k==='Escape'){
          e.preventDefault();e.stopPropagation();setOpen(false);wrap.focus();return;
        }
        if(k==='Tab'){
          e.preventDefault();e.stopPropagation();closeMenus();
          const trig=container.closest('.menu-root')&&container.closest('.menu-root').querySelector('.menu-trigger');
          if(trig)trig.focus();
          return;
        }
        if(k==='ArrowDown'||k==='ArrowUp'||k==='Home'||k==='End'){
          const btns=Array.from(panel.children).filter(x=>x.classList&&x.classList.contains('mi')&&!x.disabled);
          if(!btns.length)return;
          e.preventDefault();e.stopPropagation();
          const at=btns.indexOf(document.activeElement);
          const next=k==='ArrowDown'?(at<0?0:Math.min(btns.length-1,at+1))
            :k==='ArrowUp'?(at<0?btns.length-1:Math.max(0,at-1))
            :k==='Home'?0:btns.length-1;
          btns[next].focus();
        }
      });
      if(it.recent)panel.innerHTML='<button class="mi" disabled>正在读取…</button>';
      else it.items.forEach(ti=>{
        // 子菜单既支持 {cmd,label}，也支持直接写命令 id 字符串（书签/折叠/页面宽度使用这种写法）。
        const cmdId=typeof ti==='string'?ti:ti.cmd;
        const cmd=cmdId?CmdMap[cmdId]:null;
        const label=typeof ti==='string'?(cmd?cmd.title:ti):ti.label;
        const b=document.createElement('button');b.className='mi';b.tabIndex=-1;b.setAttribute('role','menuitem');
        b.innerHTML='<span class="mi-check"></span><span>'+escapeHtml(label||'')+'</span>'+(cmd&&cmd.hot?'<span class="mi-k">'+escapeHtml(hotLabel(cmd.hot))+'</span>':'');
        if(cmd){
          b.dataset.cmd=cmdId;
          b.addEventListener('click',()=>{cmd.run();closeMenus();});
        }else{
          b.addEventListener('click',()=>{setTheme(ti.theme);closeMenus();});
        }
        panel.appendChild(b);
      });
      wrap.appendChild(panel);container.appendChild(wrap);return;
    }
    const c=CmdMap[it];if(!c)return;
    const b=document.createElement('button');b.className='mi';b.dataset.cmd=c.id;b.tabIndex=-1;b.setAttribute('role','menuitem');b.addEventListener('mousedown',e=>e.preventDefault());
    b.innerHTML='<span class="mi-check"></span><span>'+escapeHtml(c.title)+'</span>'+(c.hot?'<span class="mi-k">'+escapeHtml(hotLabel(c.hot))+'</span>':'');
    b.addEventListener('click',()=>{closeMenus();emit('history:update-view');c.run();if(!['undo','redo','source'].includes(c.id))emit('history:commit','struct');});
    container.appendChild(b);
  });
}
export function refreshMenuChecks(){
  // 顶层菜单和子菜单都可能带勾选项；不能只遍历 .mi-sub-panel，否则只读/隐藏图片等顶层开关永远没有 ✓。
  $$('#menu-slot .mi[data-cmd]').forEach(b=>{
    const label=b.querySelector('span:not(.mi-check):not(.mi-k)'),check=b.querySelector('.mi-check');if(!label||!check)return;
    const cmdId=b.dataset.cmd;
    if(cmdId&&cmdId.indexOf('headingStart')===0){
      const lv=+cmdId.slice(-1);
      check.textContent=(State.hn&&State.hn.enabled&&lv===State.hn.startLevel)?'✓':'';
      b.setAttribute('aria-checked',check.textContent?'true':'false');
      return;
    }
    const v=State.view||{};
    const viewChecks={readOnly:v.readOnly,noImage:v.noImage,staticMarkers:v.staticMarkers,blurMode:v.blur,rightOutline:v.rightOutline,actionDock:v.actionDock};
    if(cmdId&&Object.prototype.hasOwnProperty.call(viewChecks,cmdId)){
      check.textContent=viewChecks[cmdId]?'✓':'';
      b.setAttribute('aria-checked',check.textContent?'true':'false');
      return;
    }
    const pageChecks={pageNarrow:'narrow',pageStandard:'standard',pageWide:'wide',pageFull:'full'};
    if(cmdId&&Object.prototype.hasOwnProperty.call(pageChecks,cmdId)){
      check.textContent=State.pageWidth===pageChecks[cmdId]?'✓':'';
      b.setAttribute('aria-checked',check.textContent?'true':'false');
      return;
    }
    const themeName=THEMES.find(t=>t[1]===label.textContent);
    check.textContent=themeName&&themeName[0]===State.theme?'✓':'';
    if(themeName)b.setAttribute('aria-checked',check.textContent?'true':'false');
  });
}

/* ---------- 选区浮动工具栏 ---------- */
/* 导出为常量供静态门禁读取：每项 [命令id, 显示文本]，分隔符写 ['|']。改这里必须同步基线 surfaces.selectionToolbar。 */
export const SEL_TOOLBAR=[['bold','B'],['italic','I'],['underline','U'],['strike','S'],['mark','≡'],['inlineCode','</>'],['aiPolish','AI'],['|'],['link','↗'],['clearInline','⌫']];
function selToolbarButtons(tb){
  return Array.from(tb.querySelectorAll('.sel-btn')).filter(b=>b.offsetParent!==null);
}
export function focusSelToolbar(index=0){
  const tb=$('#sel-toolbar');if(!tb||!tb.classList.contains('show'))return false;
  const btns=selToolbarButtons(tb);if(!btns.length)return false;
  const i=Math.max(0,Math.min(btns.length-1,index));
  tb.querySelectorAll('.sel-btn').forEach(b=>{b.tabIndex=-1;});
  const el=btns[i];el.tabIndex=0;
  try{el.focus({preventScroll:true});}catch(e){el.focus();}
  return true;
}
export function buildSelToolbar(){
  const tb=$('#sel-toolbar');
  let firstButton=true;
  SEL_TOOLBAR.forEach(d=>{
    if(d[0]==='|'){const s=document.createElement('div');s.className='sel-sep';s.setAttribute('role','separator');s.setAttribute('aria-orientation','vertical');tb.appendChild(s);return;}
    const c=CmdMap[d[0]];
    const b=document.createElement('button');b.type='button';b.className='sel-btn';b.textContent=d[1];b.title=c.title;
    const hot=c.hot?('（'+hotLabel(c.hot)+'）'):'';
    b.setAttribute('aria-label',c.title+hot);
    b.dataset.cmd=d[0];b.tabIndex=firstButton?0:-1;firstButton=false;
    b.addEventListener('mousedown',e=>e.preventDefault());
    b.addEventListener('click',()=>{
      emit('history:update-view');CmdMap[d[0]].run();emit('history:commit','struct');
      // 键盘激活（焦点在工具栏内）后把焦点还给编辑器；鼠标点击因 mousedown 阻止默认，本来就还在编辑器
      if(tb.contains(document.activeElement)){try{editor.focus({preventScroll:true});}catch(e){editor.focus();}}
    });
    tb.appendChild(b);
  });
  tb.addEventListener('keydown',e=>{
    const btns=selToolbarButtons(tb);if(!btns.length)return;
    const i=btns.indexOf(document.activeElement);
    const k=e.key;
    if(k==='Escape'||k==='Tab'){
      e.preventDefault();e.stopPropagation();
      tb.classList.remove('show');
      try{editor.focus({preventScroll:true});}catch(err){editor.focus();}
      return;
    }
    if(k==='ArrowRight'||k==='ArrowDown'){e.preventDefault();e.stopPropagation();focusSelToolbar(i<0?0:Math.min(btns.length-1,i+1));return;}
    if(k==='ArrowLeft'||k==='ArrowUp'){e.preventDefault();e.stopPropagation();focusSelToolbar(i<0?btns.length-1:Math.max(0,i-1));return;}
    if(k==='Home'){e.preventDefault();e.stopPropagation();focusSelToolbar(0);return;}
    if(k==='End'){e.preventDefault();e.stopPropagation();focusSelToolbar(btns.length-1);return;}
    if(k==='Enter'||k===' '){if(i>=0){e.preventDefault();e.stopPropagation();btns[i].click();}return;}
  });
  // 键盘进入工具栏：选中文本且工具栏显示时按 Alt+F10 聚焦首按钮；方向键 roving，Esc/Tab 收起并回焦编辑器。
  if(!tb.dataset.kbdBound){
    tb.dataset.kbdBound='1';
    // 绑在稳定的 editorHost 上：切标签时 #editor 根节点会被换掉，绑 editor 会丢失监听
    editorHost.addEventListener('keydown',e=>{
      if(e.key==='F10'&&e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
        const bar=$('#sel-toolbar');
        if(bar&&bar.classList.contains('show')){e.preventDefault();e.stopPropagation();focusSelToolbar(0);}
      }
    });
  }
}
export function updateSelToolbar(){
  const tb=$('#sel-toolbar');
  const sel=getSelection();
  if(!sel||!sel.rangeCount||sel.isCollapsed||!editor.contains(sel.anchorNode)){tb.classList.remove('show');return;}
  const b=activeBlock();
  if(!b||!isTextBlock(b)){tb.classList.remove('show');return;}
  const r=sel.getRangeAt(0);if(r.toString().length===0){tb.classList.remove('show');return;}
  const rect=r.getBoundingClientRect();if(!rect.width&&!rect.height){tb.classList.remove('show');return;}
  tb.style.position='fixed';tb.classList.add('show');
  const tw=tb.offsetWidth, th=tb.offsetHeight;
  const gap=8;
  const mobile=window.matchMedia('(max-width:820px)').matches;
  const menubar=$('#menubar'), tabbar=$('#tabbar'), mbar=$('#mobile-bar'), status=$('#statusbar');
  const topChrome=mobile?Math.max((menubar&&menubar.getBoundingClientRect().bottom)||0,(tabbar&&tabbar.getBoundingClientRect().bottom)||0)+gap:46;
  const bottomChrome=mobile?((mbar&&mbar.offsetHeight)||0)+((status&&status.offsetHeight)||0):0;
  const maxTop=Math.max(topChrome,window.innerHeight-bottomChrome-th-gap);
  // 优先放在选区上方；上方空间不足（手机端靠近菜单栏/键盘）时翻到下方，
  // 并始终避开顶部菜单/标签栏与底部快捷栏，避免压住导航控件。
  let top=rect.top-th-gap;
  if(top<topChrome) top=rect.bottom+gap;
  top=Math.max(topChrome,Math.min(maxTop,top));
  tb.style.top=top+'px';
  tb.style.left=Math.max(12,Math.min(window.innerWidth-tw-12,rect.left+rect.width/2-tw/2))+'px';
}

/* ---------- 弹窗 ---------- */
export function showModal(sel){$(sel).classList.add('show');}
export function closeModal(sel){$(sel).classList.remove('show');}
/* 复制为富文本：同时写 text/html 与 text/plain，粘贴到 Word/飞书/邮件时保留标题、列表、表格结构 */
function inlineRichStyles(html){
  try{
    const doc=new DOMParser().parseFromString('<div id="r">'+html+'</div>','text/html');
    const root=doc.getElementById('r');if(!root)return html;
    root.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h=>{h.style.fontWeight='700';h.style.margin='16px 0 8px';h.style.lineHeight='1.35';});
    root.querySelectorAll('p').forEach(p=>{p.style.margin='8px 0';p.style.lineHeight='1.7';});
    root.querySelectorAll('ul,ol').forEach(x=>{x.style.margin='8px 0';x.style.paddingLeft='24px';});
    root.querySelectorAll('table').forEach(t=>{t.style.borderCollapse='collapse';t.style.margin='10px 0';});
    root.querySelectorAll('table th,table td').forEach(c=>{c.style.border='1px solid #d0d7de';c.style.padding='6px 10px';});
    root.querySelectorAll('pre').forEach(p=>{p.style.background='#f6f8fa';p.style.padding='10px 12px';p.style.borderRadius='6px';p.style.overflow='auto';});
    root.querySelectorAll('pre code,code').forEach(c=>{c.style.fontFamily='Consolas,Menlo,monospace';});
    root.querySelectorAll('blockquote').forEach(b=>{b.style.borderLeft='3px solid #d0d7de';b.style.paddingLeft='12px';b.style.color='#57606a';b.style.margin='8px 0';});
    root.querySelectorAll('img').forEach(im=>{im.style.maxWidth='100%';});
    return root.innerHTML;
  }catch(e){return html;}
}
export async function copyRich(){
  try{
    const sel=getSelection();
    let html,plain;
    if(sel&&sel.rangeCount&&!sel.isCollapsed&&editor.contains(sel.anchorNode)){
      const div=document.createElement('div');div.appendChild(sel.getRangeAt(0).cloneContents());
      html=cleanInlineHtml(div);plain=sel.toString();
    }else{
      html=buildExportBody();plain=serialize();
    }
    html=inlineRichStyles(html);
    if(!navigator.clipboard||!window.ClipboardItem)throw new Error('当前环境不支持富文本剪贴板');
    await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);
    toast('已复制为富文本，可直接粘贴到 Word / 飞书 / 邮件');
  }catch(e){toast('复制富文本失败: '+(e&&e.message?e.message:e),4000);}
}
/* 偏好设置已拆分到 ./commands/settings.js。 */

/* 链接弹窗 */
export let linkTarget=null,linkCaret=null;
export function takeLinkState(){const root=linkTarget,caret=linkCaret;linkTarget=null;linkCaret=null;return {root,caret};}
export function openLinkModal(){
  if(State.sourceMode)return;
  const cell=activeCell(),b=cell?null:activeBlock();
  if(!cell&&(!b||!isTextBlock(b)))return;
  const root=cell||b;
  const c=getCaret(root)||{s:0,e:0};const src=nodeToMd(root);const selText=src.slice(c.s,c.e);
  linkTarget=root;linkCaret=c;
  $('#link-text').value=selText;$('#link-url').value='';
  showModal('#link-modal');setTimeout(()=>$('#link-url').focus(),30);
}
/* 表格选择器 */
export function openTableModal(){
  if(State.sourceMode){toast('请先切换到渲染模式（Ctrl+/）');return;}
  const grid=$('#table-grid');grid.innerHTML='';
  for(let r=0;r<6;r++)for(let c=0;c<8;c++){
    const d=document.createElement('div');d.className='tg-cell';d.dataset.r=r;d.dataset.c=c;
    grid.appendChild(d);
  }
  let cur=[1,1];
  const paint=()=>{grid.querySelectorAll('.tg-cell').forEach(cell=>{
    cell.classList.toggle('on',+cell.dataset.r<=cur[0]&&+cell.dataset.c<=cur[1]);});
    $('#table-size').textContent=(cur[0]+1)+' 行 × '+(cur[1]+1)+' 列（含表头）';};
  grid.onmousemove=e=>{const cell=e.target.closest('.tg-cell');if(!cell)return;cur=[+cell.dataset.r,+cell.dataset.c];paint();};
  grid.onclick=()=>{
    closeModal('#table-modal');
    const rows=cur[0]+1,cols=cur[1]+1;const lines=[];
    lines.push('| '+Array(cols).fill('   ').join(' | ')+' |');
    lines.push('|'+Array(cols).fill('---').join('|')+'|');
    for(let i=0;i<rows-1;i++)lines.push('| '+Array(cols).fill('   ').join(' | ')+' |');
    const tb=buildTable(lines);
    let b=activeBlock();
    if(b&&isTextBlock(b)&&nodeToMd(b).trim()==='')b.replaceWith(tb);else if(b)b.after(tb);else editor.appendChild(tb);
    const p=buildTextBlock('');tb.after(p);afterImmediate();emit('history:commit','struct');
    const first=$('th',tb);if(first)setCaret(first,0);
  };
  paint();showModal('#table-modal');
}

/* ---------- 右键菜单 ---------- */
export const CTX=['bold','italic','underline','strike','inlineCode','-','link','image','aiPolish','-','ul','ol','task','quote','-','codeblock','table','hr'];

/* 大纲/目录/标题编号已拆分到 ./commands/outline.js。 */

on('view:refresh',()=>refreshMenuChecks());
