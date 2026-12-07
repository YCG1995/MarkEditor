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

test('中文标点兼容：**标签：**正文',()=>{
  const cases=[
    ['**主题：**VSWe告警优化','主题：','VSWe告警优化'],
    ['**时间：**2022-06-02 16:30-17:00','时间：','2022-06-02 16:30-17:00'],
    ['**地点：**研二407-4','地点：','研二407-4'],
    ['A **主题：**VSWe B','主题：','VSWe B']
  ];
  for(const [src,label,tail] of cases){
    const ast=parseInline(src);
    const strong=ast.children.find(c=>c.type==='strong');
    assert.ok(strong,src);
    assert.equal(strong.markup,'**',src);
    assert.equal(strong.children.map(c=>c.literal).join(''),label,src);
    assert.equal(ast.children[ast.children.length-1].literal,tail,src);
  }
  // 仍由 markdown-it 处理的标准写法不变
  const spaced=parseInline('**主题：** VSWe');
  assert.equal(spaced.children.find(c=>c.type==='strong').children[0].literal,'主题：');
  // ASCII 冒号不在“中文标点”兼容范围内
  const ascii=parseInline('**主题:**VSWe');
  assert.equal(ascii.children.some(c=>c.type==='strong'),false);
  // 转义星号/星号实体是字面量，不能误判为粗体
  for(const src of ['\\*\\*主题：\\*\\*VSWe','&#42;&#42;主题：&#42;&#42;VSWe']){
    const literal=parseInline(src);
    assert.equal(literal.children.some(c=>c.type==='strong'),false,src);
    assert.equal(literal.children.map(c=>c.literal).join(''),'**主题：**VSWe',src);
  }
  // 三星号不误吞
  const triple=parseInline('***主题：***VSWe');
  assert.equal(triple.children.some(c=>c.type==='strong'),false);
});


test('行内解析：null 源、空图片 alt 与引用回退', () => {
  assert.equal(parseInline(null).type, 'inline');
  const img = parseInline('![](a.png)').children[0];
  assert.equal(img.type, 'image');
  assert.equal(img.altRaw, '');
  const ref = parseInline('[a]', { references: null });
  assert.equal(ref.type, 'inline');
});

test('行内解析：CJK 标签前有星号时保持原样', () => {
  const root = parseInline('***标签：***正文');
  assert.equal(root.type, 'inline');
});

test('粗体标记内侧空格容错：** Ctrl+K**', () => {
  for (const src of ['** Ctrl+K**', '**Ctrl+K **', '** Ctrl+K **']) {
    const ast = parseInline(src);
    const strong = ast.children.find(c => c.type === 'strong');
    assert.ok(strong, src);
    assert.equal(strong.markup, '**', src);
    assert.equal(strong.children.map(c => c.literal).join(''), 'Ctrl+K', src);
  }
  // 行内其他文字保留，且不会被转义星号误判
  const around = parseInline('使用 ** Ctrl+K** 打开');
  assert.equal(around.children.some(c => c.type === 'strong'), true);
  const escaped = parseInline('\\** Ctrl+K**');
  assert.equal(escaped.children.some(c => c.type === 'strong'), false);
});
