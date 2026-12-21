/* core/text.js — 与业务无关的小工具。 */

export function debounce(fn,ms){let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),typeof ms==='function'?ms():ms);}}
export function uid(){return 'b'+Math.random().toString(36).slice(2,9)}
export function countWords(md){
  // 单遍扫描：遍历一次字符串，同时统计 CJK 数量、拉丁单词边界、非空白字符数
  // 用 charCode 区间判断代替逐字符正则，大文档下快一个数量级
  let cjk=0,words=0,chars=0,inWord=false;
  for(let i=0;i<md.length;i++){
    const c=md.charCodeAt(i);
    const ws=c===32||(c>=9&&c<=13)||c===0xA0||c===0x3000||c===0xFEFF||(c>=0x2000&&c<=0x200A)||c===0x2028||c===0x2029||c===0x202F||c===0x205F;
    if(ws){if(inWord){words++;inWord=false;}continue;}
    chars++;
    if((c>=0x4E00&&c<=0x9FFF)||(c>=0x3400&&c<=0x4DBF)){cjk++;if(inWord){words++;inWord=false;}}
    else if((c>=48&&c<=57)||(c>=65&&c<=90)||(c>=97&&c<=122)||c===95||c===39||c===45){inWord=true;}
    else{if(inWord){words++;inWord=false;}}
  }
  if(inWord)words++;
  return {cjk,words,chars};
}