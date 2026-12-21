/* commands/keyboard.js — 快捷键匹配、全局键盘分发与统一弹层关闭。 */
import { $, $$, State } from '../core.js';
import { Cmds } from './registry.js';
import { History, redo, commitHistory } from '../history.js';
import { closeFind } from './find.js';
import { closeMenus } from './menus.js';
import { closeLightbox } from '../features.js';
import { hideFileContextMenu } from '../io.js';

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