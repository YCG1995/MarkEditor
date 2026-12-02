/* 任务列表统计：纯函数，供状态栏与单测使用，避免依赖 DOM。 */
const TASK_RE=/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[([ xX])\][ \t]+/gm;
export function taskStats(md){
  let total=0,done=0,m;TASK_RE.lastIndex=0;
  while((m=TASK_RE.exec(md||''))){total++;if(m[1]!==' ')done++;}
  return{done,total};
}
