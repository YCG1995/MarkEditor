/* commands/insert.js — 块级插入命令：段落/标题由 format.js 管理，本文件负责新增块与插入类命令。 */
import { editor } from '../core.js';
import { activeBlock, isTextBlock, focusBlock, afterImmediate, editSource } from '../caret.js';
import { nodeToMd } from '../serialize.js';
import { buildTextBlock, buildCodeblock, buildMathBlock, buildMermaidBlock, toggleMermaidEdit, buildHr, buildToc, buildFenceBlock } from '../blocks.js';
import { openMathEditor } from '../features.js';
import { commitHistory } from '../history.js';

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