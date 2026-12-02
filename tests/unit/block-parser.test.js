import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlocks } from '../../src/md/block-parser.js';

function top(ast,type){return ast.children.find(n=>n.type===type);}
function firstLeaf(ast){let n=ast;while(n.children&&n.children.length)n=n.children[0];return n;}

test('段落：软换行、空行与前置空行计数',()=>{
  const one=parseBlocks('A\nB');
  assert.equal(one.children.length,1);
  assert.equal(one.children[0].type,'paragraph');
  assert.equal(one.children[0].inlineRaw,'A\nB');
  assert.equal(one.children[0].blankBefore,0);

  const two=parseBlocks('A\n\nB');
  assert.equal(two.children.length,2);
  assert.equal(two.children[1].blankBefore,1);

  const three=parseBlocks('A\n\n\nB');
  assert.equal(three.children[1].blankBefore,2);
});

test('列表：嵌套、松散与空列表项',()=>{
  const nested=parseBlocks('- a\n  - b');
  const list=top(nested,'list');
  assert.ok(list);
  assert.equal(list.children.length,1);
  const item=list.children[0];
  assert.equal(item.children[0].type,'paragraph');
  assert.equal(item.children[0].inlineRaw,'a');
  assert.equal(item.children[1].type,'list');

  const loose=parseBlocks('- a\n\n- b');
  const l2=top(loose,'list');
  assert.equal(l2.children.length,2);
  assert.equal(l2.tight,false);
  assert.equal(l2.children[1].children[0].blankBefore,1);

  const empty=parseBlocks('-');
  assert.equal(top(empty,'list').children.length,1);
  assert.equal(top(empty,'list').children[0].children[0].type,'paragraph');
});

test('引用：lazy continuation 合并在同一段落',()=>{
  const ast=parseBlocks('> a\nb');
  const quote=top(ast,'blockquote');
  assert.ok(quote);
  assert.equal(quote.children[0].type,'paragraph');
  assert.equal(quote.children[0].inlineRaw,'a\nb');
});

test('标题：ATX 空标题、闭合 #、Setext 多行',()=>{
  const empty=parseBlocks('#');
  assert.equal(top(empty,'heading').level,1);
  assert.equal(top(empty,'heading').inlineRaw,'');

  const closed=parseBlocks('### foo ###');
  assert.equal(top(closed,'heading').level,3);
  assert.equal(top(closed,'heading').inlineRaw,'foo');

  const setext=parseBlocks('A\nB\n---');
  assert.equal(top(setext,'heading').level,2);
  assert.equal(top(setext,'heading').inlineRaw,'A\nB');
});

test('代码：缩进代码、0–3 空格 fence、4 空格 fence 归缩进代码',()=>{
  const indented=parseBlocks('    # foo');
  assert.equal(top(indented,'code').fenced,false);
  assert.equal(top(indented,'code').literal,'# foo\n');

  const fence=parseBlocks('   ```js\nx\n   ```');
  assert.equal(top(fence,'code').fenced,true);
  assert.equal(top(fence,'code').info,'js');
  assert.equal(top(fence,'code').literal,'x\n');

  const four=parseBlocks('    ```\n    x\n    ```');
  assert.equal(top(four,'code').fenced,false);
  assert.match(top(four,'code').literal,/^```/);
});

test('段落打断：2. 不打断段落，1. 可以',()=>{
  const p=parseBlocks('A\n2. B');
  assert.equal(p.children.length,1);
  assert.equal(p.children[0].inlineRaw,'A\n2. B');
  const list=parseBlocks('A\n1. B');
  assert.equal(list.children.length,2);
  assert.equal(list.children[1].type,'list');
});

test('HTML block 与表格',()=>{
  const html=parseBlocks('<div>foo</div>');
  assert.equal(html.children[0].type,'html');
  assert.match(html.children[0].literal,/^<div>/);

  const table=parseBlocks('|a|b|\n|--|--|\n|1|2|');
  const t=top(table,'table');
  assert.ok(t);
  assert.equal(t.children[0].type,'thead');
  assert.equal(t.children[0].children[0].children.length,2);
  assert.equal(t.children[0].children[0].children[0].inlineRaw,'a');
});

test('GFM 任务列表在 item 上标记',()=>{
  const ast=parseBlocks('- [ ] foo\n- [x] bar');
  const list=top(ast,'list');
  assert.equal(list.children[0].task,true);
  assert.equal(list.children[0].checked,false);
  assert.equal(list.children[0].children[0].inlineRaw,'foo');
  assert.equal(list.children[1].checked,true);
});

test('frontmatter 只识别真正像 YAML 的开头',()=>{
  const fm=parseBlocks('---\ntitle: x\n---\n\nA');
  assert.equal(fm.children[0].type,'frontmatter');
  assert.equal(fm.children[0].literal,'title: x');
  assert.equal(fm.children[1].inlineRaw,'A');

  const notFm=parseBlocks('---\n\nTitle\n\n---');
  assert.equal(notFm.children.some(n=>n.type==='frontmatter'),false);
  assert.ok(notFm.children.filter(n=>n.type==='thematic_break').length>=2);
});
