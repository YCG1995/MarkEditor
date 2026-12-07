import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAssetRoot, buildAssetParts, normalizeResourceRef, assetBasename, classifyResources } from '../../src/modules/p1d-utils.js';

test('normalizeAssetRoot 去掉引号、反斜杠与尾斜杠，拒绝外链', () => {
  assert.equal(normalizeAssetRoot(' "../assets/" '), '../assets');
  assert.equal(normalizeAssetRoot("'./docs/assets'"), 'docs/assets');
  assert.equal(normalizeAssetRoot('..\\assets'), '../assets');
  assert.equal(normalizeAssetRoot('https://cdn.example.com/a'), '');
  assert.equal(normalizeAssetRoot('data:image/png;base64,x'), '');
  assert.equal(normalizeAssetRoot(''), '');
  assert.equal(normalizeAssetRoot(null), '');
  assert.equal(normalizeAssetRoot('./'), '');
  assert.equal(normalizeAssetRoot('//cdn.example.com/assets'), '');
  assert.equal(normalizeAssetRoot('C:\\assets'), '');
});

test('buildAssetParts 保持无 assetRoot 时的原有相对路径', () => {
  assert.deepEqual(buildAssetParts('img/a.png', { currentPath: 'docs/note.md', workspace: true }), ['docs', 'img', 'a.png']);
  assert.deepEqual(buildAssetParts('/img/a.png', { currentPath: 'docs/note.md', workspace: true }), ['img', 'a.png']);
  assert.deepEqual(buildAssetParts('../img/a.png', { currentPath: 'docs/note.md', workspace: true }), ['img', 'a.png']);
  assert.deepEqual(buildAssetParts('a/./b/../c.png', { workspace: false }), ['a', 'c.png']);
  assert.deepEqual(buildAssetParts('', { currentPath: 'docs/note.md', workspace: true }), ['docs']);
  assert.deepEqual(buildAssetParts('a.png', { currentPath: '/docs/note.md', workspace: true }), ['docs', 'a.png']);
  assert.deepEqual(buildAssetParts('a.png', { workspace: false, assetRoot: './assets/' }), ['assets', 'a.png']);
  assert.deepEqual(buildAssetParts('a%ZZ/b.png', { workspace: false }), ['a%ZZ', 'b.png']);
  assert.deepEqual(buildAssetParts('b.png', { workspace: false, assetRoot: 'assets/./sub' }), ['assets', 'sub', 'b.png']);
});

test('buildAssetParts 按 front matter root 重定向图片路径', () => {
  assert.deepEqual(buildAssetParts('/pic/a.png', { currentPath: 'docs/note.md', workspace: true, assetRoot: '../assets' }), ['assets', 'pic', 'a.png']);
  assert.deepEqual(buildAssetParts('pic/a.png', { currentPath: 'docs/note.md', workspace: true, assetRoot: '../assets' }), ['assets', 'pic', 'a.png']);
  assert.deepEqual(buildAssetParts('pic/a.png', { currentPath: 'note.md', workspace: true, assetRoot: 'assets' }), ['assets', 'pic', 'a.png']);
  assert.deepEqual(buildAssetParts('pic/a.png', { currentPath: 'docs/note.md', workspace: true, assetRoot: 'assets' }), ['docs', 'assets', 'pic', 'a.png']);
});

test('normalizeResourceRef 过滤外链并统一本地路径', () => {
  assert.equal(normalizeResourceRef('<./assets/a.png>'), 'assets/a.png');
  assert.equal(normalizeResourceRef('/assets/a%20b.png?x=1#y'), 'assets/a b.png');
  assert.equal(normalizeResourceRef('https://x/a.png'), '');
  assert.equal(normalizeResourceRef('data:image/png;base64,x'), '');
  assert.equal(assetBasename('docs/assets/a.png'), 'a.png');
  assert.equal(normalizeResourceRef(null), '');
  assert.equal(normalizeResourceRef('  <./a.png>  '), 'a.png');
  assert.equal(normalizeResourceRef('//cdn/a.png'), '');
  assert.equal(assetBasename(''), '');
  assert.equal(assetBasename('a\\b\\'), 'b');
});

test('classifyResources 区分引用、未引用和缺失资源', () => {
  const files = [
    { path: 'assets/a.png', name: 'a.png', size: 10 },
    { path: 'assets/b.png', name: 'b.png', size: 20 },
    { path: 'assets/sub/c.png', name: 'c.png', size: 30 },
  ];
  const out = classifyResources(['./assets/a.png', 'assets/missing.png', 'https://x/a.png', 'assets/a.png'], files);
  assert.deepEqual(out.refs, ['assets/a.png', 'assets/missing.png']);
  assert.equal(out.referenced.length, 1);
  assert.equal(out.referenced[0].file.path, 'assets/a.png');
  assert.deepEqual(out.missing, ['assets/missing.png']);
  assert.deepEqual(out.unreferenced.map(f => f.path), ['assets/b.png', 'assets/sub/c.png']);
});

test('classifyResources 支持 basename 兜底并保留资源对象', () => {
  const file = { path: 'docs/assets/pic.png', name: 'pic.png', size: 1 };
  const out = classifyResources(['/assets/pic.png'], [file]);
  assert.equal(out.referenced.length, 1);
  assert.equal(out.referenced[0].file, file);
  assert.equal(out.unreferenced.length, 0);
  assert.equal(out.missing.length, 0);
});

test('classifyResources 处理空输入、重复 basename 与 name 兜底', () => {
  assert.deepEqual(classifyResources(null, null), { refs: [], referenced: [], unreferenced: [], missing: [] });
  const files = [
    { name: 'a.png', size: 1 },
    { path: 'x/a.png', name: 'a.png', size: 2 },
    { path: '', name: '', size: 3 },
  ];
  const out = classifyResources(['', 'assets/a.png', 'assets/a.png', 'https://x/a.png'], files);
  assert.deepEqual(out.refs, ['assets/a.png']);
  assert.equal(out.referenced[0].file.name, 'a.png');
  assert.equal(out.unreferenced.length, 2);
  assert.deepEqual(out.missing, []);
});
