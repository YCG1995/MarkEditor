/* 中文排版：只在 Markdown 可见文本层补中英文/数字边界空格，跳过代码、Front Matter、HTML 与链接目标。
   纯函数，便于 Node 单测；命令层在 p0/commands.js。 */

const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const ASCII_WORD = /[A-Za-z0-9]/;

export function isCjkChar(ch){return !!ch&&CJK_CHAR.test(ch);}
export function isAsciiWordChar(ch){return !!ch&&ASCII_WORD.test(ch);}

/* 用占位符保护不参与排版的片段：代码、HTML 标签、数学、链接目标、裸 URL、HTML 实体。 */
function protectInline(line){
  const parts=[];let out='';let i=0;
  const hold=(s)=>{const key='\uE100'+(parts.length)+'\uE101';parts.push(s);return key;};
  while(i<line.length){
    const ch=line[i];
    // 行内代码：连续反引号成对匹配；没有闭合时按普通文本处理
    if(ch==='`'){
      let n=1;while(line[i+n]==='`')n++;
      const fence=line.slice(i,i+n),end=line.indexOf(fence,i+n);
      if(end>=0){out+=hold(line.slice(i,end+n));i=end+n;continue;}
    }
    // HTML 标签/注释
    if(ch==='<'){
      let end=-1;
      if(line.startsWith('<!--',i)){const e=line.indexOf('-->',i+4);if(e>=0)end=e+3;}
      else {const e=line.indexOf('>',i+1);if(e>=0)end=e+1;}
      if(end>i){out+=hold(line.slice(i,end));i=end;continue;}
    }
    // 行内数学 $...$；$$ 块由行级处理
    if(ch==='$'&&line[i+1]!=='$'){
      let j=i+1,closed=-1;
      while(j<line.length){if(line[j]==='\\'){j+=2;continue;}if(line[j]==='$'){closed=j;break;}j++;}
      if(closed>i){out+=hold(line.slice(i,closed+1));i=closed+1;continue;}
    }
    // 链接/图片目标：只保护 ](...) 这一段，链接文字仍然参与排版
    if(ch===']'&&line[i+1]==='('){
      let depth=1,j=i+2;
      while(j<line.length){
        if(line[j]==='\\'){j+=2;continue;}
        if(line[j]==='(')depth++;
        else if(line[j]===')'){depth--;if(depth===0)break;}
        j++;
      }
      if(j<line.length){out+=hold(line.slice(i,j+1));i=j+1;continue;}
    }
    // 裸 URL / 邮箱：避免把路径里的字母当成正文
    if((ch==='h'&&/^https?:\/\//i.test(line.slice(i)))||(ch==='w'&&/^www\./i.test(line.slice(i)))){
      let j=i;while(j<line.length&&!/[\s<>"'`]/.test(line[j]))j++;
      out+=hold(line.slice(i,j));i=j;continue;
    }
    if(ch==='&'){
      const m=line.slice(i).match(/^&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/i);
      if(m){out+=hold(m[0]);i+=m[0].length;continue;}
    }
    out+=ch;i++;
  }
  return {text:out,parts};
}
function restoreInline(text,parts){
  return text.replace(/\uE100(\d+)\uE101/g,(m,n)=>parts[+n]!==undefined?parts[+n]:m);
}

/* 可见文本的边界空格；只处理 CJK ↔ ASCII 字母/数字。 */
export function padCjkText(text){
  if(!text)return text;
  let out='';
  for(let i=0;i<text.length;i++){
    const ch=text[i],prev=out[out.length-1];
    if(prev&&((isCjkChar(prev)&&isAsciiWordChar(ch))||(isAsciiWordChar(prev)&&isCjkChar(ch)))&&prev!==' '&&ch!==' '){
      out+=' ';
    }
    out+=ch;
  }
  // 中文标点兼容：全角标点前不留空格，开标点后不留空格。
  out=out.replace(/\s+([，。、；：！？）》」』】〕｝’”])/gu,'$1');
  out=out.replace(/([（《「『【〔｛‘“])\s+/gu,'$1');
  return out;
}

/* 强调标记两侧：`**中文**English` / `中文**English**` 这类标记把边界遮住了，单独补空格。 */
const KB_MOD='(?:Ctrl|Control|Cmd|Command|Alt|Option|Shift|Meta|⌘|⌥|⇧|⌃)';
const KB_KEY='(?:[A-Za-z0-9]|F(?:[1-9]|1[0-2])|Enter|Return|Esc|Escape|Space|Tab|Backspace|Delete|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right))';
const KB_SHORTCUT_RE=new RegExp('^(?:'+KB_MOD+'\\s*\\+\\s*)+'+KB_KEY+'$','i');
function shortcutEmphasis(text){
  return KB_SHORTCUT_RE.test(String(text||'').trim());
}
export function normalizeEmphasisSpacing(text){
  if(!text)return text;
  return text.replace(/(\*\*|__)([ \t]*)([^*_\n]+?)([ \t]*)\1/g,(m,marker,lead,body,tail)=>{
    const trimmed=body.trim();
    if(!trimmed||(body===trimmed&&!lead&&!tail))return m;
    return marker+trimmed+marker;
  });
}
export function padEmphasisBoundary(text){
  if(!text)return text;
  const marker='(\\*{1,3}|_{1,3}|~~|==)';
  // 闭合标记后是 ASCII：**中文**English -> **中文** English
  text=text.replace(new RegExp(marker+'([^*_~=]*?[\\p{Script=Han}][^*_~=]*?)\\1([A-Za-z0-9])','gu'),(m,mark,body,after)=>shortcutEmphasis(body)?m:mark+body+mark+' '+after);
  // 闭合标记后是中文：**English**中文 -> **English** 中文
  text=text.replace(new RegExp(marker+'([^*_~=]*?[A-Za-z0-9][^*_~=]*?)\\1([\\p{Script=Han}])','gu'),(m,mark,body,after)=>shortcutEmphasis(body)?m:mark+body+mark+' '+after);
  // 开头标记前是中文：中文**English** -> 中文 **English**
  text=text.replace(new RegExp('([\\p{Script=Han}])'+marker+'([^*_~=]*?[A-Za-z0-9][^*_~=]*?)\\2','gu'),(m,before,mark,body)=>shortcutEmphasis(body)?m:before+' '+mark+body+mark);
  return text;
}

function processLine(line){
  if(!line)return line;
  const {text,parts}=protectInline(line);
  let padded=padCjkText(text);
  padded=normalizeEmphasisSpacing(padded);
  padded=padEmphasisBoundary(padded);
  return restoreInline(padded,parts);
}

/* 主入口：保持换行与代码原样。 */
export function formatCjkSpacing(md){
  const src=String(md==null?'':md).replace(/\r\n?/g,'\n');
  if(!src)return src;
  const lines=src.split('\n');
  let inFence=false,fence='';
  let frontMatter=false,frontMatterDone=false;
  let blockMath=false;
  // 文首 YAML front matter
  if(lines[0]&&/^---\s*$/.test(lines[0])){
    for(let i=1;i<lines.length;i++)if(/^---\s*$/.test(lines[i])){frontMatter=true;break;}
  }
  const out=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(frontMatter&&!frontMatterDone){out.push(line);if(i>0&&/^---\s*$/.test(line)){frontMatterDone=true;frontMatter=false;}continue;}
    if(inFence){
      out.push(line);
      if(new RegExp('^\\s{0,3}'+fence+'\\s*$').test(line)){inFence=false;fence='';}
      continue;
    }
    if(blockMath){out.push(line);if(/^\s*\$\$\s*$/.test(line))blockMath=false;continue;}
    const fenceMatch=line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if(fenceMatch){inFence=true;fence=fenceMatch[1];out.push(line);continue;}
    if(/^\s*\$\$\s*$/.test(line)){blockMath=true;out.push(line);continue;}
    // 缩进代码块、表格分隔行、纯分隔线不参与排版
    if(/^(?: {4}|\t)/.test(line)||/^\s*\|?[\s:|-]+\|?\s*$/.test(line)&&line.includes('-')||/^\s*(?:[-*_]\s*){3,}$/.test(line)){out.push(line);continue;}
    out.push(processLine(line));
  }
  return out.join('\n');
}
