/* 光标/选区到 canonical 偏移的几何计算：低层模块，供 history 与 commands 共用。 */
import { $, $$, State, editor, paperScroll } from './core.js';
import { activeCell } from './table-dom.js';
import { getCaret, editableRoot, offsetFromCaret, activeBlock, isTextBlock } from './caret.js';
import { topBlockLayout, cellText, nodeToMd, escapeCellSource } from './serialize.js';

export function canonicalBlockRanges(){let pos=0;return topBlockLayout().map((r,i)=>{pos+=r.sep.length;const range={block:r.block,index:i,start:pos,end:pos+r.text.length,text:r.text};pos=range.end;return range;});}
function blockForNode(node){const el=node&&node.nodeType===3?node.parentElement:node;return el&&el.closest?el.closest('.md-block'):null;}
function canonicalPointInBlock(block,node,off,ranges){
  let range=ranges.find(r=>r.block===block);
  if(!range){let t=block;while(t&&t.parentElement&&t.parentElement!==editor)t=t.parentElement;range=ranges.find(r=>r.block===t);if(range)return range.start;}
  if(!range||block.dataset.type==='table')return null;
  const root=editableRoot(block),c=offsetFromCaret(root,node,off);
  let prefix=0;if(block.dataset.type==='codeblock')prefix=range.text.indexOf('\n')+1;else if(block.dataset.type==='math'||block.dataset.type==='frontmatter')prefix=range.text.indexOf('\n')+1;
  return Math.min(range.end,range.start+prefix+c);
}
export function visibleCanonicalBookmark(ranges=canonicalBlockRanges()){
  const sel=getSelection();
  if(sel&&sel.rangeCount){
    const rg=sel.getRangeAt(0);
    if(!rg.collapsed){
      const sb=blockForNode(rg.startContainer),eb=blockForNode(rg.endContainer);
      if(sb&&eb&&sb!==eb&&isTextBlock(sb)&&isTextBlock(eb)){
        const s=canonicalPointInBlock(sb,rg.startContainer,rg.startOffset,ranges),e=canonicalPointInBlock(eb,rg.endContainer,rg.endOffset,ranges);
        if(s!=null&&e!=null)return {start:Math.min(s,e),end:Math.max(s,e)};
      }
    }
  }
  let block=activeBlock(),range=ranges.find(r=>r.block===block);
  if(block&&!range){let t=block;while(t&&t.parentElement&&t.parentElement!==editor)t=t.parentElement;range=ranges.find(r=>r.block===t);if(range)return {start:range.start,end:range.start};}
  if(!block||!range)return {start:0,end:0};
  if(block.dataset.type==='table'){
    const saved=State.lastCaret&&State.lastCaret.block===block?State.lastCaret:null,cell=activeCell()||(saved&&saved.cell);if(cell){const rows=$$('tr',block),row=rows.indexOf(cell.parentElement),col=cell.cellIndex,c=getCaret(cell)||(saved&&saved.caret)||{s:0,e:0},lines=range.text.split('\n'),lineIndex=row===0?0:row+1,lineStart=lines.slice(0,lineIndex).reduce((n,x)=>n+x.length+1,0),cells=$$('th,td',cell.parentElement).map(cellText),cellStart=2+cells.slice(0,col).reduce((n,x)=>n+x.length+3,0),raw=nodeToMd(cell);return {start:range.start+lineStart+cellStart+escapeCellSource(raw.slice(0,c.s)).length,end:range.start+lineStart+cellStart+escapeCellSource(raw.slice(0,c.e)).length};}
  }
  const root=editableRoot(block),saved=State.lastCaret&&State.lastCaret.block===block?State.lastCaret.caret:null,c=getCaret(root)||saved||{s:0,e:0};let prefix=0;if(block.dataset.type==='codeblock')prefix=range.text.indexOf('\n')+1;else if(block.dataset.type==='math'||block.dataset.type==='frontmatter')prefix=range.text.indexOf('\n')+1;
  return {start:Math.min(range.end,range.start+prefix+c.s),end:Math.min(range.end,range.start+prefix+c.e)};
}
export function selectionViewportY(){const sel=getSelection();if(sel&&sel.rangeCount){const r=sel.getRangeAt(0).cloneRange();r.collapse(true);const rect=r.getBoundingClientRect();if(rect&&rect.height)return rect.top;}const b=activeBlock();return b?b.getBoundingClientRect().top:paperScroll.getBoundingClientRect().top;}
export function textareaCaretY(ta,pos){
  const cs=getComputedStyle(ta),rect=ta.getBoundingClientRect(),mirror=document.createElement('div');mirror.style.cssText='position:fixed;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;left:'+rect.left+'px;top:'+(rect.top-ta.scrollTop)+'px;width:'+rect.width+'px;padding:'+cs.padding+';border:'+cs.border+';font:'+cs.font+';line-height:'+cs.lineHeight+';letter-spacing:'+cs.letterSpacing+';tab-size:'+cs.tabSize+';box-sizing:border-box;';
  mirror.textContent=ta.value.slice(0,pos);const mark=document.createElement('span');mark.textContent='\u200b';mirror.appendChild(mark);document.body.appendChild(mirror);const y=mark.getBoundingClientRect().top;mirror.remove();return y;
}
