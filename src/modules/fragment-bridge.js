/* 解析片段回调桥：block-build 需要 parseFragment，但不能反向 import parser。 */
let impl=()=>document.createDocumentFragment();
export function bindParseFragment(fn){impl=fn;}
export function parseFragmentViaBridge(md){return impl(md);}
