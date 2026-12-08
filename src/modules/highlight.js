import { escapeHtml, State } from './core.js';

/* ============================================================
   语法高亮器（通用，多语言）
   ============================================================ */
export const HL_KW={
  common:'var let const function return if else elif for while do switch case break continue new class extends super this typeof instanceof in of default try catch except finally throw raises raise delete void async await yield static get set import export from as with true false null undefined None True False nil self lambda pass global nonlocal assert NaN Infinity',
  js:'',
  ts:'interface type enum implements public private protected readonly abstract namespace declare never unknown any string number boolean',
  py:'def is not and or print',
  go:'func chan defer range package map select interface struct type var const return if else for switch case break continue default import go',
  rust:'fn mut impl trait pub use mod where Some None Ok Err move ref struct enum match if else for while loop return self Self const static type crate super unsafe async await dyn',
  c:'int char float double long short unsigned signed void const struct enum union typedef sizeof return if else for while do switch case break continue goto default extern static register volatile include define',
  cpp:'int char float double long short unsigned signed void const struct enum class public private protected virtual override namespace template typename typedef using new delete return if else for while switch case break continue goto default auto constexpr noexcept nullptr this',
  java:'int char float double long short boolean byte void public private protected static final class interface extends implements package import return if else for while do switch case break continue new try catch finally throw throws default synchronized volatile transient abstract native super this',
  bash:'if then else elif fi for while do done case esac function in select echo cd ls export local return exit source alias unset read set eval',
  sql:'select from where insert into update delete create table drop alter join inner left right outer on and or group by order having limit offset union values set as distinct count sum avg min max primary key index null not is like between exists view',
  json:'true false null',
};
export const HL_LANG_ALIAS={javascript:'js',jsx:'js',tsx:'ts',typescript:'ts',python:'py',python3:'py',golang:'go',rs:'rust',csharp:'c',sh:'bash',shell:'bash',zsh:'bash',yml:'yaml',md:'markdown',plaintext:'text',txt:'text','c++':'cpp',cxx:'cpp','objective-c':'c'};
export const _hlKwCache=new Map();
export const _hlReCache=new Map();
export const _hlHashLangs=new Set(['py','bash','yaml','ruby','r','toml','ini','perl']);
export function highlightCode(code,lang){
  lang=HL_LANG_ALIAS[(lang||'text').toLowerCase()]||(lang||'text').toLowerCase();
  let kwSet=_hlKwCache.get(lang);
  if(!kwSet){kwSet=new Set((HL_KW.common+' '+(HL_KW[lang]||'')).split(/\s+/).filter(Boolean));_hlKwCache.set(lang,kwSet);}
  const isHashComment=_hlHashLangs.has(lang);
  const lineComment=isHashComment?'#':(lang==='sql'?'--':'//');
  // ReDoS 守卫：块注释/VBS 字符串的交替分支在超长输入下会引发大量回溯。
  // 超过阈值时改为逐行 tokenize，复杂度为线性，不会跨整块回溯。
  // 仅牺牲多行块注释的跨行高亮（罕见的病态情况），正常块不受影响。
  const perLine=code.length>20000;
  const reKey=isHashComment+'|'+lineComment;
  let re=_hlReCache.get(reKey);
  if(!re){re=new RegExp(
    '(\\b(?:https?|ftp):\\/\\/[^\\s<>"]+)'+
    '|(\\/\\*[\\s\\S]*?\\*\\/|'+(isHashComment?'#[^\\n]*':lineComment==='--'?'--[^\\n]*':'\\/\\/[^\\n]*')+')'+
    '|("""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\'|`(?:[^`\\\\]|\\\\.)*`)'+
    '|(\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?[A-Za-z]*\\b)'+
    '|([A-Za-z_]\\w*)','g');_hlReCache.set(reKey,re);}re.lastIndex=0;
  const tokenize=src=>src.replace(re,(m,url,com,str,num,id)=>{
    if(url)return '<span class="tok-url">'+m+'</span>';
    if(com)return '<span class="tok-com">'+m+'</span>';
    if(str)return '<span class="tok-str">'+m+'</span>';
    if(num)return '<span class="tok-num">'+m+'</span>';
    if(id){
      if(kwSet.has(id))return '<span class="tok-kw">'+id+'</span>';
      return id;
    }
    return m;
  });
  let esc;
  if(perLine){
    // 逐行 tokenize：限定在单行内，免疫跨行回溯
    esc=escapeHtml(code).split('\n').map(l=>{
      let out=tokenize(l);
      out=out.replace(/([A-Za-z_]\w*)(\s*\()/g,(m,n,p)=>/^<span[^>]*>/.test(m)?m:'<span class="tok-fn">'+n+'</span>'+p);
      return out;
    }).join('\n');
  }else{
    esc=tokenize(escapeHtml(code));
    // 函数调用
    esc=esc.replace(/([A-Za-z_]\w*)(\s*\()/g,(m,n,p)=>{
      if(/^<span[^>]*>/.test(m))return m;
      return '<span class="tok-fn">'+n+'</span>'+p;
    });
  }
  const showLn=State.lineNumbers?' show-ln':'';
  const lines=esc.split('\n');
  return '<code class="'+showLn.trim()+'" contenteditable="true" spellcheck="false">'+lines.map(l=>'<span class="ln">'+(l===''?'<br>':l)+'</span>').join('\n')+'</code>';
}
