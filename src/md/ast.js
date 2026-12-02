/* ============================================================
   Markdown 语义 AST（Block 层）
   目标：把 CommonMark/GFM 的容器结构、源行范围和空行前置数保存下来，
   供 render-dom / serialize-md / 测试共用。节点尽量保持可 JSON 化。
   ============================================================ */
let _nodeSeq=0;
export function node(type,props={}){
  return Object.assign({
    id:'n'+(++_nodeSeq),
    type,
    children:[],
    parent:null,
    startLine:0,    // 1-based，包含
    endLine:0,      // 1-based，包含
    blankBefore:0,  // 源码中该节点第一个叶子前的空行数
    raw:'',         // 该节点覆盖的原始源码行（含容器标记）
  },props);
}
export function append(parent,child){
  child.parent=parent;
  parent.children.push(child);
  return child;
}
export function isBlockNode(n){
  return !!n&&typeof n.type==='string'&&!Array.isArray(n.children)===false;
}
export function walk(node,fn){
  fn(node);
  for(const c of node.children)walk(c,fn);
}
export function leaves(node,out=[]){
  if(!node.children.length){out.push(node);return out;}
  for(const c of node.children)leaves(c,out);
  return out;
}
export function findFirst(node,pred){
  if(pred(node))return node;
  for(const c of node.children){const f=findFirst(c,pred);if(f)return f;}
  return null;
}
