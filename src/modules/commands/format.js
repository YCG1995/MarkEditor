/* commands/format.js — 块格式与行内包裹格式。 */
import { State, toast, markDirty, sourceArea } from '../core.js';
import { activeBlock, isTextBlock, getCaret, rerenderBlock, reorderLists, wrapSelection } from '../caret.js';
import { detectLine } from '../line-type.js';
import { nodeToMd } from '../serialize.js';
import { saveDraft } from '../io.js';
import { commitHistory } from '../history.js';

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

export const WRAP_PAIRS={bold:['**','**'],italic:['*','*'],underline:['<u>','</u>'],strike:['~~','~~'],mark:['==','=='],code:['`','`']};
export function doWrap(kind){
  if(readOnlyBlocked())return;
  const m=WRAP_PAIRS[kind];if(!m)return;
  if(State.sourceMode)wrapTextarea(m);else wrapSelection(m[0],m[1]);
}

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