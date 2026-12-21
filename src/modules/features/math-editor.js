/* features/math-editor.js — 行内/块级公式的就地源码编辑。 */
import { editor, $, State, markDirty } from '../core.js';
import { saveDraft } from '../io/drafts.js';
import { commitHistory } from '../history.js';
import { scheduleMutate, focusBlock } from '../caret.js';
import { buildMathInlineChildren, buildTextBlock } from '../block-build.js';
import { renderMath } from '../tex.js';

/* 公式编辑器 */
export function openMathEditor(mb){
  if(State.sourceMode)return;
  if(State.editingMath&&State.editingMath!==mb)commitMath(State.editingMath);
  State.editingMath=mb;
  const ta=$('.math-src-edit',mb);
  if(ta){
    mb.classList.add('editing');
    const out=$('.math-out',mb);if(out)out.style.display='none';
    ta.value=mb.dataset.tex||'';ta.hidden=false;ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);
    ta.onkeydown=ev=>{if(ev.key==='Enter'&&ev.shiftKey){ev.preventDefault();commitMath(mb);}else if(ev.key==='Escape'){ev.preventDefault();cancelMath(mb);}ev.stopPropagation();};
    ta.onblur=()=>commitMath(mb);
  }else{
    mb.classList.add('editing');mb.contentEditable='true';
    mb.textContent='$'+(mb.dataset.tex||'')+'$';
    mb.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();commitMath(mb);}else if(ev.key==='Escape'){ev.preventDefault();cancelMath(mb);}ev.stopPropagation();};
    mb.onblur=()=>commitMath(mb);
    setTimeout(()=>{
      if(!mb.isConnected)return;
      mb.focus();
      const r=document.createRange();r.selectNodeContents(mb);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
    },0);
  }
}
export function commitMath(mb){
  if(!mb||!mb.classList.contains('editing'))return;State.editingMath=null;
  const ta=$('.math-src-edit',mb);
  let raw='';
  if(ta&&!ta.hidden)raw=ta.value;
  else raw=mb.textContent;
  raw=raw.replace(/^\s*\$+|\$+\s*$/g,'').trim(); // 去除首尾空白和误输入的 $
  // 清空公式并提交 = 删除该公式节点；块公式删除后若文档已空则补一个可编辑段落。
  if(raw===''){
    const wasBlock=mb.classList.contains('math-block');
    mb.classList.remove('editing');
    if(ta){ta.hidden=true;ta.onkeydown=null;ta.onblur=null;}
    else{mb.contentEditable='false';mb.onkeydown=null;mb.onblur=null;}
    if(mb.parentNode)mb.remove();
    if(wasBlock){
      const top=Array.from(editor.children).filter(c=>c.classList&&c.classList.contains('md-block'));
      if(!top.length){const p=buildTextBlock('');editor.appendChild(p);focusBlock(p,0);}
    }
    markDirty();scheduleMutate();commitHistory('struct');saveDraft();return;
  }
  mb.dataset.tex=raw;mb.classList.remove('editing');
  if(ta){ta.hidden=true;ta.onkeydown=null;ta.onblur=null;}
  else{
    mb.contentEditable='false';
    mb.innerHTML=buildMathInlineChildren(raw,mb.classList.contains('math-block-inline'));
  }
  const out=$('.math-out',mb);if(out)out.innerHTML=renderMath(raw,mb.classList.contains('math-block')||mb.classList.contains('math-block-inline'));
  // 强制立即重绘
  if(out){out.style.display='none';void out.offsetHeight;out.style.display='';}
  commitHistory('struct');scheduleMutate();saveDraft();
}
export function cancelMath(mb){
  if(!mb||!mb.classList.contains('editing'))return;State.editingMath=null;
  const ta=$('.math-src-edit',mb),out=$('.math-out',mb);
  mb.classList.remove('editing');
  if(ta){ta.hidden=true;ta.onkeydown=null;ta.onblur=null;}
  else{
    mb.contentEditable='false';
    mb.innerHTML=buildMathInlineChildren(mb.dataset.tex||'',mb.classList.contains('math-block-inline'));
  }
  if(out)out.style.display='';
}