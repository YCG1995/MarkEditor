// 扫描每个模块顶层（column 0）的可执行语句（非声明/注释/空行/import），评估需要延迟的副作用规模。
import { readFileSync } from 'node:fs';
const names = ['core', 'line-type', 'inline-render', 'tex', 'highlight', 'blocks', 'parser', 'history',
  'serialize', 'caret', 'input', 'features', 'table', 'paste', 'commands', 'io'];

for (const n of names) {
  const lines = readFileSync(new URL('../src/modules/' + n + '.js', import.meta.url), 'utf8').split('\n');
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l === '' || /^\s/.test(l)) continue;                 // 空行或有缩进（非顶层）
    if (/^import\s/.test(l)) continue;
    if (/^export\s+(async\s+)?function\s/.test(l)) continue; // 函数声明
    if (/^export\s+(const|let)\s/.test(l)) continue;         // 变量声明
    if (/^\/\//.test(l) || /^\/\*/.test(l) || /^\*/.test(l)) continue; // 注释
    hits.push((i + 1) + ': ' + l.trim().slice(0, 75));
  }
  if (hits.length) {
    console.log('\n[' + n + '] top-level side effects: ' + hits.length);
    hits.forEach(h => console.log('  ' + h));
  }
}
