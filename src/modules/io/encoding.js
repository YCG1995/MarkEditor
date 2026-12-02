/* 文件编码与换行：读取时识别 BOM/UTF-8/GB18030，保存时原样还原。 */
import { State } from '../core.js';
/* ---------- 编码与换行兼容 ----------
   中文用户大量存量文档是 GBK/GB18030；直接 readAsText 会整篇乱码。
   先严格按 UTF-8 解码（fatal:true），失败才回退 GB18030；同时记录 BOM 与换行风格，
   保存时原样还原，避免“只改一个字，整份 diff”。 */
export async function readTextFile(file){
  const buf=await file.arrayBuffer(),bytes=new Uint8Array(buf);
  let text='',encoding='utf-8';
  if(bytes.length>=3&&bytes[0]===0xEF&&bytes[1]===0xBB&&bytes[2]===0xBF){
    text=new TextDecoder('utf-8').decode(bytes.subarray(3));encoding='utf-8-bom';
  }else{
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
    catch(e){
      try{text=new TextDecoder('gb18030').decode(bytes);encoding='gb18030';}
      catch(e2){text=new TextDecoder('utf-8').decode(bytes);encoding='utf-8';}
    }
  }
  State.encoding=encoding;
  State.eol=/\r\n/.test(text)?'crlf':'lf';
  return {text,encoding,eol:State.eol};
}
export function encodeForSave(md){
  let text=String(md==null?'':md);
  if(State.eol==='crlf')text=text.replace(/\r?\n/g,'\r\n');
  if(State.encoding==='utf-8-bom'&&text.charCodeAt(0)!==0xFEFF)text='\uFEFF'+text;
  return text;
}