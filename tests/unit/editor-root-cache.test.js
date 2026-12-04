// 文档根节点缓存预算：当前 20 标签上限内全部保留，预留淘汰能力给更高上限。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_EDITOR_ROOTS, selectEvictedRoots } from '../../src/modules/editor-root-cache.js';

function fakeDoc(n, root = true) {
  return { id: 'doc-' + n, editorRoot: root ? { id: n } : null, rootLastUsed: n };
}

test('根节点缓存：20 标签以内全部保留', () => {
  const docs = Array.from({ length: 20 }, (_, i) => fakeDoc(i + 1));
  assert.equal(MAX_EDITOR_ROOTS, 20);
  assert.deepEqual(selectEvictedRoots(docs, 'doc-20'), []);
});

test('根节点缓存：超过上限时淘汰最久未用的非活动根', () => {
  const docs = Array.from({ length: 21 }, (_, i) => fakeDoc(i + 1));
  const evicted = selectEvictedRoots(docs, 'doc-21');
  assert.deepEqual(evicted.map(d => d.id), ['doc-1']);
});

test('根节点缓存：活动标签无根时，预算全给非活动缓存', () => {
  const docs = Array.from({ length: 22 }, (_, i) => fakeDoc(i + 1));
  docs[21].editorRoot = null;
  const evicted = selectEvictedRoots(docs, 'doc-22');
  assert.deepEqual(evicted.map(d => d.id), ['doc-1']);
});

test('根节点缓存：无根节点不产生淘汰', () => {
  const docs = Array.from({ length: 25 }, (_, i) => fakeDoc(i + 1, false));
  assert.deepEqual(selectEvictedRoots(docs, 'doc-25'), []);
});


test('根节点缓存：非法列表与缺失活动标签安全降级', () => {
  assert.deepEqual(selectEvictedRoots(null, 'missing'), []);
  const docs = [fakeDoc(1), fakeDoc(2), fakeDoc(3)];
  assert.deepEqual(selectEvictedRoots(docs, 'missing', 2).map(d => d.id), ['doc-1']);
});
