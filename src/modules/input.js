import { editor, editorHost, State, $, markDirty, $$, paperScroll } from './core.js';
import { History, undo, redo, updateCurrentHistoryView, commitHistory } from './history.js';
import { activeBlock, isTextBlock, getCaret, setCaret, rerenderBlock, editableRoot, handleLineBreak, handleEnter, rerenderCell, scheduleMutate, rerenderCode, changeIndent, editSource, handleBackspace, typewriterScroll } from './caret.js';
import { nodeToMd } from './serialize.js';
import { activeCell, tableMove, tableOp } from './table.js';
import { globalKeydown, updateBlockType, updateSelToolbar } from './commands.js';
import { commitMath, commitImage } from './features.js';
import { PAIRS, shouldPair, shouldSkipClosing } from './cjk-pairing.js';

/* ============================================================
   输入管线事件
   ============================================================ */

/* ---- 激活块 / 行内编辑标记 ---- */
export let rafSel=null;
let selTimer=0;
export const _selMarks={active:null,editing:[]};
export function onSelectionChange(){
  if(State.editingMath){
    const sel=getSelection();
    if(!sel||!sel.rangeCount||!State.editingMath.contains(sel.anchorNode)){commitMath(State.editingMath);State.editingMath=null;}
  }
  if(State.editingImg){
    const sel=getSelection();
    if(!sel||!sel.rangeCount||!State.editingImg.contains(sel.anchorNode)){commitImage(State.editingImg);State.editingImg=null;}
  }
  const block=activeBlock();
  // .active / .editing 只在此处添加：记住上次标记的元素直接清理，避免每次光标移动都全量 querySelectorAll
  const prevActive=_selMarks.active;
  if(prevActive&&prevActive!==block)prevActive.classList.remove('active');
  _selMarks.active=null;
  if(block&&editor.contains(block)){block.classList.add('active');_selMarks.active=block;State.activeBlock=block;updateBlockType(block);
    const cell=block.dataset.type==='table'?activeCell():null,caret=getCaret(cell||editableRoot(block));if(caret)State.lastCaret={block,caret,cell,row:cell?$$('tr',block).indexOf(cell.parentElement):-1,col:cell?cell.cellIndex:-1};
  }
  for(const el of _selMarks.editing)if(el!==State.editingMath)el.classList.remove('editing');
  _selMarks.editing.length=0;
  const sel=getSelection();
  if(sel&&sel.rangeCount&&sel.isCollapsed&&block){
    let node=sel.anchorNode;if(node&&node.nodeType===3)node=node.parentElement;
    if(node&&block.contains(node)&&!(node.closest&&node.closest('.codeblock pre'))){
      let p=node;
      while(p&&p!==block){
        if(p.nodeType===1&&p.matches&&p.matches('strong,em,s,del,mark,u,code,kbd,sub,sup,small,abbr,a,.md-esc')){p.classList.add('editing');_selMarks.editing.push(p);}
        p=p.parentNode;
      }
    }
  }
  updateSelToolbar();
  // 状态栏选中字数：长文里快速知道选了多少内容，避免手动数
  const selInfo=$('#st-sel');
  if(selInfo){
    const s=getSelection();
    if(s&&s.rangeCount&&!s.isCollapsed&&editor.contains(s.anchorNode)){
      const t=s.toString().replace(/\s+/g,' ').trim();
      selInfo.style.display='';selInfo.textContent='选中 '+t.length+' 字符';
    }else selInfo.style.display='none';
  }
  if(State.typewriter&&block)typewriterScroll(block);
  if(!block)updateBlockType(block);
}
/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_input() {
editorHost.addEventListener('beforeinput',e=>{
  if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){
    e.preventDefault();
    if(History.undoKeyHandled){History.undoKeyHandled=false;return;}
    if(e.inputType==='historyUndo')undo();else redo();
    return;
  }
  if(e.target.closest&&e.target.closest('.math-inline.editing,.md-img.img-editing,.math-src-edit,.mermaid-edit'))return;
  if(State.composing||e.isComposing)return;updateCurrentHistoryView();
  const block=activeBlock();if(!block)return;
  const t=block.dataset.type;
  if(e.inputType==='insertText'&&e.data&&isTextBlock(block)){
    const pairs=PAIRS,c=getCaret(block),src=nodeToMd(block),close=pairs[e.data];
    // 选中文本后直接输入标记符号：*斜体 / _斜体 / ~删除线 / =高亮 / $公式
    // 再次输入同一符号可升级（* → **加粗）或取消，形成与 Typora 一致的肌肉记忆
    const MARK={'*':['*','*'],'_':['_','_'],'~':['~~','~~'],'=':['==','=='],'$':['$','$']};
    if(c&&c.e>c.s&&MARK[e.data]){
      const [l,r]=MARK[e.data],sel=src.slice(c.s,c.e);
      const before=src.slice(Math.max(0,c.s-l.length),c.s),after=src.slice(c.e,c.e+r.length);
      const before2=src.slice(Math.max(0,c.s-2),c.s),after2=src.slice(c.e,c.e+2);
      e.preventDefault();
      if(e.data==='*'&&before2==='**'&&after2==='**'){
        const ns=src.slice(0,c.s-2)+sel+src.slice(c.e+2);
        rerenderBlock(block,ns,c.s-2,c.s-2+sel.length);commitHistory('struct');return;
      }
      if(e.data==='_'&&before2==='__'&&after2==='__'){
        const ns=src.slice(0,c.s-2)+sel+src.slice(c.e+2);
        rerenderBlock(block,ns,c.s-2,c.s-2+sel.length);commitHistory('struct');return;
      }
      if((e.data==='*'||e.data==='_')&&before===l&&after===r){
        // 单层 -> 双层：*x* => **x**（斜体升级加粗）
        const ns=src.slice(0,c.s-1)+l+l+sel+r+r+src.slice(c.e+1);
        rerenderBlock(block,ns,c.s+1,c.s+1+sel.length);commitHistory('struct');return;
      }
      if(before===l&&after===r){
        const ns=src.slice(0,c.s-l.length)+sel+src.slice(c.e+r.length);
        rerenderBlock(block,ns,c.s-l.length,c.s-l.length+sel.length);commitHistory('struct');return;
      }
      const ns=src.slice(0,c.s)+l+sel+r+src.slice(c.e);
      rerenderBlock(block,ns,c.s+l.length,c.s+l.length+sel.length);
      commitHistory('struct');return;
    }
    // 仅当光标右侧确实存在一个可跳过的同字符（如已配对的右括号）时才越过；
    // 显式 c.s<src.length，避免依赖 src[末尾]===undefined 的隐式行为
    if(c&&c.collapsed&&c.s<src.length&&shouldSkipClosing(e.data,src[c.s])){e.preventDefault();setCaret(block,c.s+1);return;}
    if(c&&close&&e.data.length===1){
      // 中文括号/书名号/引号一律配对；ASCII 括号无条件配对；ASCII 引号仍按右侧上下文判断，
      // 避免英文 don't 被写成 don''t。中文引号在中文正文中无条件成对，符合中文输入习惯。
      const selLen=c.e-c.s;
      const rightChar=src[c.s]||'';
      if(shouldPair(e.data,{selectionLength:selLen,rightChar})){
        e.preventDefault();
        const selected=src.slice(c.s,c.e),fresh=rerenderBlock(block,src.slice(0,c.s)+e.data+selected+close+src.slice(c.e),c.s+1,c.s+1+selected.length);
        if(fresh)State.activeBlock=fresh;commitHistory('typing');return;
      }
    }
  }
  if(['math','hr','toc'].includes(t)){e.preventDefault();return;}
  const root=editableRoot(block),c=getCaret(root);
  State.pending={type:e.inputType,data:e.data||null,s:c?c.s:0,e:c?c.e:0};
  if(e.inputType==='insertParagraph'||e.inputType==='insertLineBreak'){
    e.preventDefault();State.handledEnterInBeforeInput=true;
    if(e.inputType==='insertLineBreak')handleLineBreak();else handleEnter(false);
    commitHistory('struct');return;
  }
});
/* 删除选区后浏览器可能留下 <strong></strong> 之类的空行内容器，序列化会变成 ****。
   这里只清理“没有文字也没有子元素”的行内格式壳，保留 <br> / 图片等有意义的空元素。 */
function cleanupEmptyInline(root){
  if(!root||!root.querySelectorAll)return;
  root.querySelectorAll('strong,b,em,i,del,s,u,mark,code,a').forEach(el=>{
    if(el.querySelector('img,br'))return;
    const clone=el.cloneNode(true);
    clone.querySelectorAll('.md-marker,.md-hidden').forEach(x=>x.remove());
    if(!clone.textContent.trim())el.remove();
  });
}
editorHost.addEventListener('input',e=>{
  if(e.target.closest&&e.target.closest('.math-inline.editing,.md-img.img-editing,.math-src-edit,.mermaid-edit'))return;
  if(State.composing)return;
  const block=activeBlock();if(!block)return;
  const t=block.dataset.type;
  const deleting=String(e.inputType||'').startsWith('delete');
  if(t==='table'){const cell=activeCell();if(cell){if(deleting)cleanupEmptyInline(cell);rerenderCell(cell);}scheduleMutate();commitHistory('typing');return;}
  if(['math','hr','toc'].includes(t))return;
  const root=editableRoot(block),c=getCaret(root);
  const pend=State.pending||{};
  let target=c?c.e:0;
  if(pend.type==='insertText'&&pend.data)target=(pend.s||0)+pend.data.length;
  if(t==='codeblock')rerenderCode(block,root.textContent.replace(/\u00A0/g,' '),target);
  else if(isTextBlock(block)){if(deleting)cleanupEmptyInline(root);rerenderBlock(block,nodeToMd(block),target);}
  commitHistory('typing');
});
editorHost.addEventListener('compositionstart',e=>{if(e.target.closest&&e.target.closest('.math-inline.editing,.md-img.img-editing,.math-src-edit,.mermaid-edit'))return;updateCurrentHistoryView();State.composing=true;});
editorHost.addEventListener('compositionend',e=>{
  if(e.target.closest&&e.target.closest('.math-inline.editing,.md-img.img-editing,.math-src-edit,.mermaid-edit'))return;
  State.composing=false;
  const block=activeBlock();if(!block)return;
  if(block.dataset.type==='codeblock'){rerenderCode(block,$('code',block).textContent,$('code',block).textContent.length);}
  else if(block.dataset.type==='table'){const cell=activeCell();if(cell)rerenderCell(cell);}
  else if(isTextBlock(block)){const s=nodeToMd(block).length;rerenderBlock(block,nodeToMd(block),s);}
  commitHistory('typing');
});
editorHost.addEventListener('keydown',e=>{
  if(e.isComposing||State.composing)return;
  // Ctrl+Tab / Ctrl+Shift+Tab 是标签切换，不能被下面的 Tab 缩进分支吞掉
  if((e.ctrlKey||e.metaKey)&&e.key==='Tab'&&globalKeydown(e))return;
  if(['Enter','Tab','Backspace','Delete'].includes(e.key)||e.ctrlKey||e.metaKey)updateCurrentHistoryView();
  // 表格单元格内 Ctrl+Enter / Shift+Enter -> 硬换行（<br>）
  const _cell=activeCell();
  if(_cell&&(e.ctrlKey||e.shiftKey)&&e.key==='Enter'){
    e.preventDefault();
    const sel=getSelection();
    if(sel.rangeCount){
      const range=sel.getRangeAt(0);range.deleteContents();
      const br=document.createElement('br');range.insertNode(br);
      range.setStartAfter(br);range.collapse(true);
      sel.removeAllRanges();sel.addRange(range);
    }
    rerenderCell(_cell);markDirty();scheduleMutate();commitHistory('struct');
    return;
  }
  const block=activeBlock();
  if(e.key==='Enter'){
    if(globalKeydown(e))return;
    if(State.handledEnterInBeforeInput){State.handledEnterInBeforeInput=false;return;}
    e.preventDefault();
    if(e.shiftKey&&block&&block.dataset.type!=='codeblock'){handleLineBreak();}
    else handleEnter(e.shiftKey);
    commitHistory('struct');
  }else if(e.key==='Tab'){
    e.preventDefault();
    if(block&&block.dataset.type==='table'){tableMove(e.shiftKey?'prev':'next');return;}
    if(e.shiftKey)changeIndent(-1);else if(block&&block.dataset.type==='codeblock')editSource(' '.repeat(State.tabSize));
    else if(block&&block.classList&&block.classList.contains('list-item'))changeIndent(1);
    else editSource(' '.repeat(State.tabSize));
    commitHistory('struct');
  }else if(e.key==='Backspace'){
    const __tc=activeCell();
    if(__tc&&e.shiftKey&&(e.ctrlKey||e.metaKey)){e.preventDefault();tableOp('row-del');return;}
    if(handleBackspace()){e.preventDefault();commitHistory('struct');}
  }else globalKeydown(e);
});
document.addEventListener('selectionchange',()=>{
  if(rafSel)cancelAnimationFrame(rafSel);
  rafSel=requestAnimationFrame(onSelectionChange);
  // rAF 在后台标签/无渲染环境可能被暂停，补一个定时器保证状态栏选中字数不滞后
  clearTimeout(selTimer);selTimer=setTimeout(onSelectionChange,40);
});
}
