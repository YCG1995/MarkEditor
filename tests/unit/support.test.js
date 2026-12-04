// AST、事件总线、欢迎文档与片段桥的纯逻辑单元测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const ast = await import('../../src/md/ast.js');
const events = await import('../../src/modules/events.js');
const welcome = await import('../../src/modules/welcome.js');
const bridge = await import('../../src/modules/fragment-bridge.js');

test('AST：node / append 建立父子关系与默认字段', () => {
  const root = ast.node('root');
  const child = ast.node('paragraph', { raw: 'x' });
  assert.match(root.id, /^n\d+$/);
  assert.equal(root.type, 'root');
  assert.equal(child.raw, 'x');
  assert.equal(ast.append(root, child), child);
  assert.equal(child.parent, root);
  assert.deepEqual(root.children, [child]);
});

test('AST：isBlockNode 只接受带 children 数组的节点', () => {
  assert.equal(ast.isBlockNode(ast.node('p')), true);
  assert.equal(ast.isBlockNode({ type: 'p', children: 'no' }), false);
  assert.equal(ast.isBlockNode(null), false);
});

test('AST：walk / leaves / findFirst 遍历容器树', () => {
  const root = ast.node('root');
  const quote = ast.append(root, ast.node('blockquote'));
  const p = ast.append(quote, ast.node('paragraph'));
  const leaf = ast.append(p, ast.node('text', { raw: 'hello' }));
  const seen = [];
  ast.walk(root, n => seen.push(n.type));
  assert.deepEqual(seen, ['root', 'blockquote', 'paragraph', 'text']);
  assert.deepEqual(ast.leaves(root).map(n => n.type), ['text']);
  assert.equal(ast.findFirst(root, n => n.raw === 'hello'), leaf);
  assert.equal(ast.findFirst(root, n => n.type === 'missing'), null);
});

test('事件总线：on 注册后 emit 按顺序触发，未注册事件安全', () => {
  const got = [];
  const fn = (...args) => got.push(args);
  events.on('unit:event', fn);
  events.emit('unit:event', 1, 2);
  events.emit('unit:missing', 3);
  assert.deepEqual(got, [[1, 2]]);
  events.on('unit:event', () => got.push(['second']));
  events.emit('unit:event', 4, 5);
  assert.deepEqual(got[1], [4, 5]);
  assert.deepEqual(got[2], ['second']);
});

test('欢迎文档：精确识别标题与离线说明', () => {
  assert.equal(welcome.isWelcomeMarkdown(welcome.WELCOME), true);
  assert.equal(welcome.isWelcomeMarkdown('  # 欢迎使用 MarkEditor\n\n完全离线'), true);
  assert.equal(welcome.isWelcomeMarkdown('# 欢迎使用 MarkEditorX\n完全离线'), false);
  assert.equal(welcome.isWelcomeMarkdown('# 欢迎使用 MarkEditor\n在线'), false);
  assert.equal(welcome.isWelcomeMarkdown(null), false);
  assert.match(welcome.WELCOME, /手机 \/ 平板操作/);
  assert.equal(welcome.WELCOME_REV, '2026-12-04');
});

test('片段桥：未绑定时默认实现返回 DocumentFragment', () => {
  assert.ok(bridge.parseFragmentViaBridge('raw'));
});

test('片段桥：默认返回 DocumentFragment，绑定后可替换实现', () => {
  const fake = { kind: 'fragment' };
  bridge.bindParseFragment(() => fake);
  assert.equal(bridge.parseFragmentViaBridge('text'), fake);
  bridge.bindParseFragment(() => document.createDocumentFragment());
  assert.ok(bridge.parseFragmentViaBridge('text'));
});
