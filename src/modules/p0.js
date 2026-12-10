/* P0 插件化第一批：阅读视图、右侧大纲、折叠、模板、斜杠命令与快速动作。
   所有功能只操作现有命令/视图层，不改变 Markdown 序列化模型。 */
import { $, $$, State, editor, editorHost, paperScroll, sourceArea, toast, markDirty, lsGet, lsSet, escapeHtml, confirmDiscard, updateFileStatus, debounce } from './core.js';
import { Cmds, CmdMap, setCmdMap } from './commands/registry.js';
import { cmd, parseHot, setPageWidth, refreshMenuChecks } from './commands.js';
import { activeBlock, isTextBlock, getCaret } from './caret.js';
import { nodeToMd, serialize } from './serialize.js';
import { loadMarkdown } from './parser.js';
import { commitHistory } from './history.js';
import { saveDraft } from './io/drafts.js';
import { openPalette } from './commands/search.js';
import { openLightbox } from './features.js';
import { headingPlainText } from './heading-text.js';
import { formatCjkSpacing } from './cjk-format.js';
export { formatCjkSpacing } from './cjk-format.js';
import { tabNew } from './tabs.js';
import { on } from './events.js';

const TEMPLATE_KEY='me-p0-templates';
const ACTION_KEY='me-p0-actions';
const HOTKEY_KEY='me-p0-hotkeys';

const BUILTIN_TEMPLATES=[
  {id:'blank',name:'空白文档',desc:'从零开始',filename:'untitled',md:''},
  {id:'meeting',name:'会议记录',desc:'主题、时间、地点、结论与待办',filename:'会议记录',md:
`# 会议记录

**主题：**

**时间：** ${new Date().toLocaleString('zh-CN',{hour12:false})}

**地点：**

## 参会人

-

## 议题

1.

## 结论

## 待办

- [ ]
`},
  {id:'spec',name:'技术方案',desc:'背景、目标、方案、风险与验收',filename:'技术方案',md:
`# 技术方案

## 背景

## 目标

## 方案

### 总体设计

### 关键流程

## 风险与取舍

## 验收标准

- [ ]
`},
  {id:'weekly',name:'工作周报',desc:'本周完成、问题与下周计划',filename:'工作周报',md:
`# 工作周报

**周期：** ${new Date().toLocaleDateString('zh-CN')}

## 本周完成

-

## 问题与风险

-

## 下周计划

- [ ]
`},
  {id:'reading',name:'读书笔记',desc:'观点、摘录与行动',filename:'读书笔记',md:
`# 读书笔记

**书名：**

**作者：**

## 核心观点

## 摘录

>

## 我的思考

## 行动清单

- [ ]
`},
];

function view(){
  if(!State.view||typeof State.view!=='object')State.view={readOnly:false,noImage:false,blur:false,rightOutline:false,rightTab:'headings'};
  const v=State.view;
  if(typeof v.readOnly!=='boolean')v.readOnly=false;
  if(typeof v.noImage!=='boolean')v.noImage=false;
  if(typeof v.blur!=='boolean')v.blur=false;
  if(typeof v.rightOutline!=='boolean')v.rightOutline=false;
  if(!v.rightTab)v.rightTab='headings';
  return v;
}

/* ---------- 中文排版 ---------- */
export function formatDocument(){
  if(view().readOnly){toast('只读模式下不能修改文档');return false;}
  if(State.sourceMode){
    const src=sourceArea.value,out=formatCjkSpacing(src);
    if(out===src){toast('排版没有需要调整的内容');return false;}
    const pos=sourceArea.selectionStart;
    sourceArea.value=out;
    sourceArea.setSelectionRange(Math.min(pos,out.length),Math.min(pos,out.length));
    markDirty();saveDraft();commitHistory('struct');toast('已优化中英文混排');
    return true;
  }
  const before=serialize(),after=formatCjkSpacing(before);
  if(after===before){toast('排版没有需要调整的内容');return false;}
  loadMarkdown(after,true);
  State._serDirty=true;markDirty();saveDraft();commitHistory('struct');
  toast('已优化中英文混排');
  return true;
}

/* ---------- 阅读视图开关 ---------- */
function syncImageAlt(){
  if(!view().noImage)return;
  $$('.md-img',editor).forEach(w=>{
    const img=$('img',w);
    if(img&&!w.dataset.alt)w.dataset.alt=img.getAttribute('alt')||'图片';
  });
}
function syncViewButtons(){
  const v=view();
  const set=(id,on)=>{const el=document.getElementById(id);if(el)el.classList.toggle('on',!!on);};
  set('st-readonly',v.readOnly);
  set('st-noimage',v.noImage);
  set('st-blur',v.blur);
  set('st-rightoutline',v.rightOutline);
  const ro=$('#right-outline');if(ro)ro.classList.toggle('show',v.rightOutline);
  const dock=$('#p0-actions');if(dock)dock.classList.toggle('show',!!v.actionDock);
}
export function applyViewPrefs(){
  const v=view();
  document.body.classList.toggle('p0-readonly',v.readOnly);
  document.body.classList.toggle('p0-no-image',v.noImage);
  document.body.classList.toggle('p0-blur',v.blur);
  document.body.classList.toggle('p0-outline-open',v.rightOutline);
  if(editor){try{editor.contentEditable=v.readOnly?'false':'true';}catch(e){}}
  if(sourceArea)sourceArea.readOnly=v.readOnly;
  syncImageAlt();
  syncViewButtons();
  refreshRightOutline();
}
export function toggleReadOnly(force){
  const v=view();v.readOnly=typeof force==='boolean'?force:!v.readOnly;
  applyViewPrefs();saveDraft();
  toast(v.readOnly?'已进入只读模式':'已退出只读模式');
}
export function toggleNoImage(force){
  const v=view();v.noImage=typeof force==='boolean'?force:!v.noImage;
  applyViewPrefs();saveDraft();
  toast(v.noImage?'已隐藏图片（保留 alt 占位）':'已显示图片');
}
export function toggleBlur(force){
  const v=view();v.blur=typeof force==='boolean'?force:!v.blur;
  applyViewPrefs();saveDraft();
  toast(v.blur?'已开启非当前块模糊':'已关闭非当前块模糊');
}
export function toggleRightOutline(force){
  const v=view();v.rightOutline=typeof force==='boolean'?force:!v.rightOutline;
  applyViewPrefs();saveDraft();
  if(v.rightOutline)refreshRightOutline();
  refreshMenuChecks();
}

/* ---------- 页面宽度 ---------- */
export function setPageWidthPx(px){
  const n=Math.max(560,Math.min(1500,Math.round(Number(px)||860)));
  State.pageWidth='custom';State.pageWidthPx=n;
  document.documentElement.style.setProperty('--paper-max',n+'px');
  saveDraft();refreshMenuChecks();
  const label=$('#p0-width-val');if(label)label.textContent=n+'px';
  const range=$('#p0-width-range');if(range&&+range.value!==n)range.value=String(n);
}
function syncWidthSlider(){
  const range=$('#p0-width-range'),label=$('#p0-width-val');
  if(!range)return;
  const fallback={narrow:680,standard:860,wide:1100,full:1500};
  const value=State.pageWidthPx||fallback[State.pageWidth]||860;
  range.value=String(value);if(label)label.textContent=value+'px';
}

/* ---------- 右侧大纲 ---------- */
function outlineData(tab){
  if(State.sourceMode){
    const lines=sourceArea.value.split('\n');
    if(tab==='headings'){
      const out=[];
      lines.forEach((line,i)=>{
        const m=line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
        if(m)out.push({label:m[2],level:m[1].length,line:i});
      });
      return out;
    }
    return [];
  }
  if(tab==='headings')return $$('.heading',editor).map((h,i)=>({label:headingPlainText(h),level:+h.dataset.level||1,target:h,index:i}));
  if(tab==='images')return $$('.md-img',editor).map((w,i)=>{
    const img=$('img',w);
    return {label:(img&&img.getAttribute('alt'))||('图片 '+(i+1)),target:w,image:img};
  });
  if(tab==='tables')return $$('.table-block',editor).map((t,i)=>{
    const heads=$$('th',t).slice(0,4).map(th=>th.textContent.trim()).filter(Boolean);
    return {label:heads.length?heads.join(' · '):('表格 '+(i+1)),target:t};
  });
  if(tab==='code')return $$('.codeblock,.mermaid-block,.fence-block',editor).map((b,i)=>{
    const lang=b.dataset.lang||(b.classList.contains('mermaid-block')?'mermaid':'code');
    const first=(b.dataset.code||($('code',b)&&$('code',b).textContent)||'').split('\n').find(Boolean)||'';
    return {label:lang+(first?' · '+first.slice(0,30):''),target:b};
  });
  return [];
}
function flash(el){
  if(!el)return;
  el.classList.remove('p0-flash');
  void el.offsetWidth;
  el.classList.add('p0-flash');
  setTimeout(()=>el.classList.remove('p0-flash'),1200);
}
function jumpToItem(item,tab){
  if(State.sourceMode&&typeof item.line==='number'){
    const text=sourceArea.value.split('\n').slice(0,item.line).join('\n');
    const pos=text.length?text.length+1:0;
    sourceArea.focus();sourceArea.setSelectionRange(pos,pos);
    const lh=parseFloat(getComputedStyle(sourceArea).lineHeight)||22;
    sourceArea.scrollTop=Math.max(0,(item.line-4)*lh);
    return;
  }
  if(item.image&&tab==='images'){openLightbox(item.image.src);return;}
  if(item.target&&item.target.scrollIntoView){
    item.target.scrollIntoView({behavior:'smooth',block:'center'});
    flash(item.target);
  }
}
export const refreshRightOutline=debounce(()=>{
  const panel=$('#right-outline');if(!panel||!panel.classList.contains('show'))return;
  const v=view(),tab=v.rightTab||'headings';
  $$('.p0-ro-tab',panel).forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  const list=$('#p0-ro-list',panel);if(!list)return;
  const items=outlineData(tab);
  const count=$('#p0-ro-count',panel);if(count)count.textContent=String(items.length);
  if(!items.length){list.innerHTML='<div class="p0-ro-empty">'+(State.sourceMode&&tab!=='headings'?'切回渲染模式查看':'暂无内容')+'</div>';return;}
  list.innerHTML='';
  items.forEach((item,i)=>{
    const b=document.createElement('button');b.type='button';b.className='p0-ro-item';
    if(tab==='headings')b.classList.add('p0-ro-l'+(item.level||1));
    b.innerHTML='<span class="p0-ro-idx">'+(tab==='headings'?(item.index+1):(i+1))+'</span><span class="p0-ro-label">'+escapeHtml(item.label)+'</span>';
    b.title=item.label;
    b.addEventListener('click',()=>jumpToItem(item,tab));
    list.appendChild(b);
  });
},80);

function ensureRightOutline(){
  if($('#right-outline'))return;
  const panel=document.createElement('aside');
  panel.id='right-outline';panel.className='p0-right-outline';panel.setAttribute('aria-label','右侧导航');
  panel.innerHTML='<div class="p0-ro-head"><span>导航</span><span id="p0-ro-count" class="p0-ro-count">0</span><button type="button" class="p0-ro-close" title="关闭">×</button></div>'+
    '<div class="p0-ro-tabs">'+
      '<button type="button" class="p0-ro-tab active" data-tab="headings">标题</button>'+
      '<button type="button" class="p0-ro-tab" data-tab="images">图片</button>'+
      '<button type="button" class="p0-ro-tab" data-tab="tables">表格</button>'+
      '<button type="button" class="p0-ro-tab" data-tab="code">代码</button>'+
    '</div><div id="p0-ro-list" class="p0-ro-list"></div>';
  document.body.appendChild(panel);
  panel.addEventListener('click',e=>{
    if(e.target.closest('.p0-ro-close')){toggleRightOutline(false);return;}
    const tab=e.target.closest('.p0-ro-tab');if(!tab)return;
    view().rightTab=tab.dataset.tab;refreshRightOutline();saveDraft();
  });
}

/* ---------- 图片/表格折叠 ---------- */
function scheduleCollapseControls(){
  const run=()=>ensureCollapseControls();
  if(editor.children.length>3000&&typeof window.requestIdleCallback==='function'){
    window.requestIdleCallback(run,{timeout:1200});
  }else if(editor.children.length>3000){setTimeout(run,300);}else run();
}
export function ensureCollapseControls(){
  $$('.md-img',editor).forEach(w=>{
    if(w.querySelector('.md-img-toggle'))return;
    const b=document.createElement('span');
    b.className='md-img-toggle';b.contentEditable='false';b.title='折叠/展开图片';b.textContent='⌃';
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();toggleImageCollapse(w);});
    w.appendChild(b);
  });
  $$('.table-block',editor).forEach(t=>{
    const tools=$('.table-tools',t);if(!tools||tools.querySelector('[data-act="collapse"]'))return;
    const b=document.createElement('button');b.type='button';b.className='tt-btn';b.dataset.act='collapse';b.textContent='折叠';b.title='折叠/展开表格';b.setAttribute('aria-label','折叠或展开表格');
    tools.appendChild(b);
  });
}
export function toggleImageCollapse(w){
  if(!w)return;
  const on=w.classList.toggle('p0-img-collapsed');
  const b=$('.md-img-toggle',w);if(b)b.textContent=on?'⌄':'⌃';
}
export function toggleTableCollapse(t){
  if(!t)return;
  const on=t.classList.toggle('table-collapsed');
  const b=$('[data-act="collapse"]',t);if(b)b.textContent=on?'展开':'折叠';
}
export function collapseAllBlocks(collapsed){
  $$('.md-img',editor).forEach(w=>{if(w.classList.contains('p0-img-collapsed')!==collapsed)toggleImageCollapse(w);});
  $$('.table-block',editor).forEach(t=>{if(t.classList.contains('table-collapsed')!==collapsed)toggleTableCollapse(t);});
  toast(collapsed?'已折叠全部图片和表格':'已展开全部图片和表格');
}

/* ---------- 模板 ---------- */
function getSavedTemplates(){
  try{const a=JSON.parse(lsGet(TEMPLATE_KEY)||'[]');return Array.isArray(a)?a.filter(t=>t&&typeof t.md==='string'):[];}catch(e){return [];}
}
function setSavedTemplates(list){try{lsSet(TEMPLATE_KEY,JSON.stringify(list.slice(0,30)));}catch(e){}}
function ensureTemplateModal(){
  if($('#p0-template-modal'))return;
  const m=document.createElement('div');m.className='modal-mask';m.id='p0-template-modal';
  m.innerHTML='<div class="modal p0-template-modal"><div class="modal-head">从模板新建</div><div class="modal-body"><div id="p0-template-list" class="p0-template-list"></div></div><div class="modal-foot"><button class="btn" data-p0-tpl-save>保存当前为模板</button><button class="btn" data-p0-tpl-close>取消</button></div></div>';
  document.body.appendChild(m);
  m.addEventListener('click',e=>{
    if(e.target===m||e.target.closest('[data-p0-tpl-close]')){m.classList.remove('show');return;}
    if(e.target.closest('[data-p0-tpl-save]')){saveCurrentTemplate();return;}
    const del=e.target.closest('[data-p0-tpl-del]');
    if(del){e.stopPropagation();const list=getSavedTemplates();list.splice(+del.dataset.p0TplDel,1);setSavedTemplates(list);renderTemplateList();return;}
  });
}
export function renderTemplateList(){
  const list=$('#p0-template-list');if(!list)return;
  const saved=getSavedTemplates();
  const all=BUILTIN_TEMPLATES.concat(saved.map((t,i)=>({id:'saved-'+i,name:t.name||('模板 '+(i+1)),desc:'自定义模板',filename:t.name||'模板',md:t.md,savedIndex:i})));
  list.innerHTML='';
  all.forEach(t=>{
    const card=document.createElement('div');card.className='p0-tpl-card';
    card.innerHTML='<div class="p0-tpl-name">'+escapeHtml(t.name)+'</div><div class="p0-tpl-desc">'+escapeHtml(t.desc||'')+'</div>'+(t.savedIndex!=null?'<button type="button" class="p0-tpl-del" data-p0-tpl-del="'+t.savedIndex+'" title="删除模板">×</button>':'');
    card.addEventListener('click',e=>{if(e.target.closest('[data-p0-tpl-del]'))return;applyTemplate(t);});
    list.appendChild(card);
  });
}
export function openTemplateModal(){
  ensureTemplateModal();renderTemplateList();$('#p0-template-modal').classList.add('show');
}
export function applyTemplate(tpl){
  if(!tpl)return false;
  if(!confirmDiscard())return false;
  tabNew();
  loadMarkdown(tpl.md||'');
  State.filename=(tpl.filename||tpl.name||'untitled')+'.md';
  State.currentPath='';State.fileHandle=null;State.lastSavedMtime=0;
  markDirty();updateFileStatus();commitHistory('struct');saveDraft();
  const modal=$('#p0-template-modal');if(modal)modal.classList.remove('show');
  toast('已从模板新建：'+tpl.name);
  return true;
}
export function saveCurrentTemplate(){
  const name=prompt('模板名称','我的模板');if(name==null)return false;
  const n=name.trim();if(!n)return false;
  const list=getSavedTemplates();list.unshift({name:n,md:serialize(),ts:Date.now()});
  setSavedTemplates(list);renderTemplateList();toast('已保存模板：'+n);
  return true;
}

/* ---------- 快捷键自定义 ---------- */
function getHotkeyOverrides(){
  try{const o=JSON.parse(lsGet(HOTKEY_KEY)||'{}');return o&&typeof o==='object'&&!Array.isArray(o)?o:{};}catch(e){return {};}
}
function setHotkeyOverrides(o){try{lsSet(HOTKEY_KEY,JSON.stringify(o));}catch(e){}}
function effectiveHotkey(c,o=getHotkeyOverrides()){return Object.prototype.hasOwnProperty.call(o,c.id)?(o[c.id]||''):(c.hot||'');}
export function applyHotkeyOverrides(){
  const o=getHotkeyOverrides();
  for(const c of Cmds)c._hot=parseHot(Object.prototype.hasOwnProperty.call(o,c.id)?o[c.id]:c.hot);
}
export function setCommandHotkey(id,hot){
  const c=Cmds.find(x=>x.id===id);if(!c)return false;
  const o=getHotkeyOverrides();
  if(hot)o[id]=hot;else o[id]='';
  setHotkeyOverrides(o);applyHotkeyOverrides();
  return true;
}
export function resetCommandHotkey(id){
  const o=getHotkeyOverrides();delete o[id];setHotkeyOverrides(o);applyHotkeyOverrides();
}
function eventHot(e){
  const mods=[];if(e.ctrlKey||e.metaKey)mods.push('Ctrl');if(e.altKey)mods.push('Alt');if(e.shiftKey)mods.push('Shift');
  let k=e.key;
  if(!k||['Control','Alt','Shift','Meta'].includes(k))return '';
  if(k===' ')k='Space';
  else if(k.length===1)k=k.toUpperCase();
  else if(k==='Esc')k='Escape';
  return mods.concat([k]).join('+');
}
function ensureHotkeyModal(){
  if($('#p0-hotkey-modal'))return;
  const m=document.createElement('div');m.className='modal-mask';m.id='p0-hotkey-modal';
  m.innerHTML='<div class="modal p0-hotkey-modal"><div class="modal-head">自定义快捷键</div><div class="modal-body"><div class="p0-hk-tip">点击右侧输入框后直接按组合键；Esc 取消，Backspace 清除。</div><input id="p0-hk-search" class="p0-hk-search" placeholder="搜索命令…" autocomplete="off"><div id="p0-hk-list" class="p0-hk-list"></div></div><div class="modal-foot"><button class="btn" data-p0-hk-resetall>全部恢复默认</button><button class="btn" data-p0-hk-close>关闭</button></div></div>';
  document.body.appendChild(m);
  m.addEventListener('click',e=>{
    if(e.target===m||e.target.closest('[data-p0-hk-close]')){m.classList.remove('show');return;}
    if(e.target.closest('[data-p0-hk-resetall]')){setHotkeyOverrides({});applyHotkeyOverrides();renderHotkeyList();toast('快捷键已恢复默认');}
  });
  $('#p0-hk-search',m).addEventListener('input',e=>renderHotkeyList(e.target.value));
}
function renderHotkeyList(filter=''){
  const list=$('#p0-hk-list');if(!list)return;
  const overrides=getHotkeyOverrides();
  const effectiveHot=c=>effectiveHotkey(c,overrides);
  const q=String(filter||'').trim().toLowerCase();
  const rows=Cmds.filter(c=>!q||c.title.toLowerCase().includes(q)||c.id.toLowerCase().includes(q));
  list.innerHTML='';
  rows.forEach(c=>{
    const row=document.createElement('div');row.className='p0-hk-row';
    row.innerHTML='<span class="p0-hk-name" title="'+escapeHtml(c.id)+'">'+escapeHtml(c.title)+'</span><input class="p0-hk-input" readonly value="'+escapeHtml(effectiveHot(c))+'" placeholder="未设置"><button type="button" class="p0-hk-reset" title="恢复默认">↺</button>';
    const input=$('.p0-hk-input',row);
    input.addEventListener('keydown',e=>{
      e.preventDefault();e.stopPropagation();
      if(e.key==='Escape'){input.blur();return;}
      if(e.key==='Backspace'||e.key==='Delete'){setCommandHotkey(c.id,'');input.value='';return;}
      const hot=eventHot(e);if(!hot)return;
      const conflict=Cmds.find(x=>x.id!==c.id&&effectiveHotkey(x)===hot);
      if(conflict){toast('快捷键 '+hot+' 已被「'+conflict.title+'」使用，未修改');return;}
      setCommandHotkey(c.id,hot);input.value=hot;input.classList.add('saved');
      setTimeout(()=>input.classList.remove('saved'),700);
    });
    $('.p0-hk-reset',row).addEventListener('click',()=>{resetCommandHotkey(c.id);input.value=c.hot||'';});
    list.appendChild(row);
  });
  if(!rows.length)list.innerHTML='<div class="p0-ro-empty">没有匹配的命令</div>';
}
export function openHotkeyModal(){
  ensureHotkeyModal();const s=$('#p0-hk-search');if(s)s.value='';renderHotkeyList();$('#p0-hotkey-modal').classList.add('show');
}

/* ---------- 动作按钮 ---------- */
function getActions(){
  try{const a=JSON.parse(lsGet(ACTION_KEY)||'null');if(Array.isArray(a)&&a.length)return a.slice(0,8);}catch(e){}
  return ['mdPadding','rightOutline','readOnly','templateNew'];
}
function buildActionDock(){
  if($('#p0-actions'))return;
  const dock=document.createElement('div');dock.id='p0-actions';dock.className='p0-actions';
  dock.setAttribute('aria-label','快捷动作');
  const shortLabels={mdPadding:'排版',rightOutline:'大纲',readOnly:'只读',templateNew:'模板',noImage:'隐图',blurMode:'模糊',collapseAll:'全折叠',expandAll:'全展开',actionDock:'动作',templateSave:'存模板'};
  getActions().forEach(id=>{
    const c=CmdMap[id]||Cmds.find(x=>x.id===id);if(!c)return;
    const b=document.createElement('button');b.type='button';b.className='p0-action-btn';b.dataset.cmd=id;
    b.textContent=shortLabels[id]||c.title.replace(/…$/,'').slice(0,6);b.title=c.title;
    dock.appendChild(b);
  });
  document.body.appendChild(dock);
  dock.addEventListener('mousedown',e=>e.preventDefault());
  dock.addEventListener('click',e=>{
    const b=e.target.closest('.p0-action-btn');if(!b)return;
    const c=CmdMap[b.dataset.cmd];if(!c)return;
    c.run();
    if(!['readOnly','rightOutline','templateNew'].includes(c.id))commitHistory('struct');
  });
  view().actionDock=lsGet(ACTION_KEY+'-visible')!=='0';
  syncViewButtons();
}

/* ---------- 宽度滑杆/状态按钮 ---------- */
function buildStatusControls(){
  const status=$('#statusbar');if(!status||$('#p0-width-range'))return;
  const width=document.createElement('label');width.className='p0-width';width.title='页面宽度';
  width.innerHTML='<span>宽</span><input id="p0-width-range" type="range" min="560" max="1500" step="20" aria-label="页面宽度"><span id="p0-width-val">860px</span>';
  const source=$('#st-source');status.insertBefore(width,source||null);
  $('#p0-width-range').addEventListener('input',e=>setPageWidthPx(e.target.value));
  const add=(id,label,title,fn)=>{const b=document.createElement('button');b.className='st-btn p0-st-btn';b.id=id;b.textContent=label;b.title=title;b.onclick=fn;status.insertBefore(b,source||null);};
  add('st-readonly','只读','只读模式',()=>toggleReadOnly());
  add('st-noimage','隐图','隐藏图片',()=>toggleNoImage());
  add('st-blur','模糊','非当前块模糊',()=>toggleBlur());
  add('st-rightoutline','右纲','右侧大纲',()=>toggleRightOutline());
  syncWidthSlider();
}

/* ---------- 启动与事件 ---------- */
function registerCommands(){
  cmd('mdPadding','中文排版：中英文加空格','Ctrl+Alt+P',formatDocument);
  cmd('templateNew','从模板新建…','',openTemplateModal);
  cmd('templateSave','保存当前文档为模板…','',saveCurrentTemplate);
  cmd('rightOutline','右侧大纲','',()=>toggleRightOutline());
  cmd('readOnly','只读模式','',()=>toggleReadOnly());
  cmd('noImage','隐藏图片','',()=>toggleNoImage());
  cmd('blurMode','非当前块模糊','',()=>toggleBlur());
  cmd('collapseAll','折叠全部图片和表格','',()=>collapseAllBlocks(true));
  cmd('expandAll','展开全部图片和表格','',()=>collapseAllBlocks(false));
  cmd('hotkeys','自定义快捷键…','',openHotkeyModal);
  cmd('actionDock','显示/隐藏快捷动作','',()=>{
    const v=view();v.actionDock=!v.actionDock;lsSet(ACTION_KEY+'-visible',v.actionDock?'1':'0');syncViewButtons();
  });
  // 命令注册完成后再重建映射，保证菜单、命令面板和动作按钮都能查到 P0 命令。
  applyHotkeyOverrides();
  setCmdMap(Object.fromEntries(Cmds.map(c=>[c.id,c])));
}

export function bootstrapP0(){
  registerCommands();
  ensureRightOutline();
  ensureTemplateModal();
  buildStatusControls();
  buildActionDock();
  applyViewPrefs();

  // 只读拦截：浏览器层阻止输入；按钮类命令由各命令自己判断。
  editorHost.addEventListener('beforeinput',e=>{
    if(view().readOnly){e.preventDefault();return;}
    if(e.inputType==='insertText'&&e.data==='/'&&!State.composing){
      const b=activeBlock();
      if(b&&isTextBlock(b)){
        const c=getCaret(b),src=nodeToMd(b),before=c?src.slice(0,c.s):'';
        if(!before.trim()){e.preventDefault();openPalette();const inp=$('#cmdk-input');if(inp)inp.placeholder='输入命令名称…';return;}
      }
    }
  },true);
  editorHost.addEventListener('keydown',e=>{
    if(!view().readOnly)return;
    const k=e.key;const mod=e.ctrlKey||e.metaKey;
    if(mod&&['c','a','f','s'].includes(String(k).toLowerCase()))return;
    if(k==='Tab'||k==='Escape'||k.startsWith('Arrow')||k==='Home'||k==='End'||k==='PageUp'||k==='PageDown')return;
    if(k==='Backspace'||k==='Delete'||k==='Enter'||k.length===1)e.preventDefault();
  },true);
  editorHost.addEventListener('paste',e=>{if(view().readOnly)e.preventDefault();},true);
  editorHost.addEventListener('drop',e=>{if(view().readOnly)e.preventDefault();},true);
  editorHost.addEventListener('cut',e=>{if(view().readOnly)e.preventDefault();},true);

  // 表格折叠：在表格工具条点击后切换；表结构不变，序列化不受影响。
  editorHost.addEventListener('click',e=>{
    const btn=e.target.closest('.tt-btn[data-act="collapse"]');
    if(btn){e.preventDefault();e.stopPropagation();toggleTableCollapse(btn.closest('.table-block'));}
  },true);
  editorHost.addEventListener('dblclick',e=>{
    const img=e.target.closest('.md-img img');if(!img)return;
    e.preventDefault();e.stopPropagation();openLightbox(img.src);
  },true);

  on('view:refresh',()=>{scheduleCollapseControls();syncImageAlt();refreshRightOutline();syncViewButtons();syncWidthSlider();});
  on('load:after-structure',()=>{setTimeout(()=>{applyViewPrefs();scheduleCollapseControls();refreshRightOutline();syncWidthSlider();},0);});
  document.addEventListener('me:doc-status',()=>{applyViewPrefs();scheduleCollapseControls();refreshRightOutline();syncWidthSlider();});
  paperScroll.addEventListener('scroll',debounce(refreshRightOutline,180));
  window.addEventListener('resize',debounce(()=>{refreshRightOutline();syncWidthSlider();},160));
}
