import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInline } from '../../src/md/inline-parser.js';

function types(n){return n.children.map(c=>c.type);}

test('标准行内：强调、删除线、代码、实体、链接',()=>{
  const ast=parseInline('A **bold** and *em* ~~del~~ [x](https://e.com "t") ` a ` &amp;');
  assert.deepEqual(types(ast),['text','strong','text','em','text','del','text','link','text','code','text']);
  assert.equal(ast.children[1].markup,'**');
  assert.equal(ast.children[3].markup,'*');
  assert.equal(ast.children[5].markup,'~~');
  const link=ast.children[7];
  assert.equal(link.href,'https://e.com');
  assert.equal(link.title,'t');
  assert.equal(link.children[0].literal,'x');
  const code=ast.children[9];
  assert.equal(code.literal,'a');
  assert.equal(code.markup,'`');
  assert.equal(ast.children[10].literal,' &');
});

test('嵌套强调与跨行强调',()=>{
  const nested=parseInline('***foo** bar*');
  assert.equal(nested.children[0].type,'em');
  assert.equal(nested.children[0].children.some(c=>c.type==='strong'),true);
  const cross=parseInline('**bold\nstill bold**');
  const strong=cross.children.find(c=>c.type==='strong');
  assert.ok(strong);
  assert.equal(strong.children.some(c=>c.type==='softbreak'),true);
});

test('硬换行与软换行 token',()=>{
  const soft=parseInline('A\nB');
  assert.equal(soft.children.some(c=>c.type==='softbreak'),true);
  const hard=parseInline('A  \nB');
  assert.equal(hard.children.some(c=>c.type==='hardbreak'),true);
});

test('链接目标：平衡括号、尖括号空格、autolink',()=>{
  const paren=parseInline('[x](https://e.com/a_(b))');
  assert.equal(paren.children[0].href,'https://e.com/a_(b)');
  const angle=parseInline('[x](<https://e.com/a b>)');
  assert.equal(angle.children[0].href,'https://e.com/a%20b');
  const auto=parseInline('<https://x.com>');
  assert.equal(auto.children[0].type,'link');
  assert.equal(auto.children[0].autolink,true);
});

test('引用链接：full / collapsed / shortcut',()=>{
  const refs={id:{href:'https://e.com',title:'t'},x:{href:'https://e.com',title:''}};
  for(const src of ['[x][id]','[x][]','[x]']){
    const ast=parseInline(src,{references:refs});
    assert.equal(ast.children[0].type,'link',src);
    assert.equal(ast.children[0].href,'https://e.com',src);
  }
});

test('图片：src/title/alt',()=>{
  const ast=parseInline('![alt](https://e.com "t")');
  assert.equal(ast.children[0].type,'image');
  assert.equal(ast.children[0].src,'https://e.com');
  assert.equal(ast.children[0].title,'t');
  assert.equal(ast.children[0].altRaw,'alt');
});

test('raw HTML 与实体',()=>{
  const ast=parseInline('a <kbd>Ctrl</kbd> &amp; b');
  assert.equal(ast.children.filter(c=>c.type==='html').length,2);
  assert.equal(ast.children.find(c=>c.type==='text'&&c.literal==='Ctrl').literal,'Ctrl');
  assert.equal(ast.children.find(c=>c.type==='text'&&c.literal===' & b').literal,' & b');
});
