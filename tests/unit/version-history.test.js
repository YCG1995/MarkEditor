import test from 'node:test';
import assert from 'node:assert/strict';
import { contentHash, docKeyOf, planRetention } from '../../src/modules/version-history.js';

function versions(n, opts = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'v' + i,
    ts: 1000 + i,
    bytes: opts.bytes || 100,
    label: opts.label ? opts.label(i) : '自动快照'
  }));
}

test('版本历史：内容哈希稳定且区分内容', () => {
  assert.equal(contentHash('alpha'), contentHash('alpha'));
  assert.notEqual(contentHash('alpha'), contentHash('beta'));
  assert.match(contentHash(''), /^[0-9a-f]{16}$/);
  assert.equal(contentHash('中文\n😀'), contentHash('中文\n😀'));
});

test('版本历史：docKey 优先路径，无路径用文件名', () => {
  assert.equal(docKeyOf('a.md', 'docs/a.md'), 'docs/a.md');
  assert.equal(docKeyOf('a.md', ''), 'a.md');
  assert.equal(docKeyOf('', ''), 'untitled.md');
});

test('版本历史：默认保留最新 50 个', () => {
  const list = versions(60);
  const plan = planRetention(list);
  assert.equal(plan.count, 50);
  assert.equal(plan.deleteIds.length, 10);
  assert.deepEqual(plan.deleteIds, list.slice(0, 10).map(v => v.id).reverse());
});

test('版本历史：旧的手动保存最多额外保护 10 个', () => {
  const list = versions(60, { label: i => (i >= 45 && i < 55 ? '手动保存' : '自动快照') });
  const plan = planRetention(list);
  assert.equal(plan.count, 50);
  for (let i = 45; i < 55; i++) assert.ok(plan.keepIds.includes('v' + i), 'v' + i + ' 应保留');
  assert.deepEqual(plan.deleteIds, list.slice(0, 10).map(v => v.id).reverse());
});

test('版本历史：字节上限优先淘汰最旧版本', () => {
  const list = versions(20, { bytes: 2 * 1024 * 1024 });
  const plan = planRetention(list, { maxBytes: 10 * 1024 * 1024, maxCount: 50 });
  assert.equal(plan.count, 5);
  assert.equal(plan.bytes, 10 * 1024 * 1024);
  assert.deepEqual(plan.deleteIds, list.slice(0, 15).map(v => v.id).reverse());
});

test('版本历史：空列表', () => {
  assert.deepEqual(planRetention([]), { keepIds: [], deleteIds: [], count: 0, bytes: 0 });
});
