import test from 'node:test';
import assert from 'node:assert/strict';
import { expandReplacement } from '../../src/modules/replace-expand.js';

test('expandReplacement: $1/$2 分组互换', () => {
  assert.equal(expandReplacement('$2/$1', 'abc-123', ['abc', '123']), '123/abc');
});

test('expandReplacement: $& 整个匹配', () => {
  assert.equal(expandReplacement('[$&]', 'abc-123', ['abc', '123']), '[abc-123]');
});

test('expandReplacement: $$ 转义为字面 $', () => {
  assert.equal(expandReplacement('$$1', 'abc', ['abc']), '$1');
});

test('expandReplacement: \\n 与 \\t 转义', () => {
  assert.equal(expandReplacement('a\\nb\\tc', 'x', []), 'a\nb\tc');
});

test('expandReplacement: 反斜杠自身转义', () => {
  assert.equal(expandReplacement('a\\\\b', 'x', []), 'a\\b');
});

test('expandReplacement: 越界组号保持字面量', () => {
  assert.equal(expandReplacement('$9', 'abc', ['abc']), '$9');
  assert.equal(expandReplacement('$0', 'abc', ['abc']), '$0');
});

test('expandReplacement: $10 在组数不足时退化为 $1 + 0', () => {
  assert.equal(expandReplacement('$10', 'abc', ['A']), 'A0');
});

test('expandReplacement: 两位数组号命中', () => {
  const groups = Array.from({ length: 10 }, (_, i) => 'g' + (i + 1));
  assert.equal(expandReplacement('$10', 'm', groups), 'g10');
});

test('expandReplacement: 空匹配与空替换串', () => {
  assert.equal(expandReplacement('', '', []), '');
  assert.equal(expandReplacement('x$&y', '', []), 'xy');
});

test('expandReplacement: 未定义捕获组输出空串', () => {
  assert.equal(expandReplacement('[$2]', 'a', ['a', undefined]), '[]');
});

test('expandReplacement: 中文内容', () => {
  assert.equal(expandReplacement('$1年$2月', '2026-12', ['2026', '12']), '2026年12月');
});


test('expandReplacement: $ 字面量与两位分组回退', () => {
  assert.equal(expandReplacement('$1', 'm', ['a']), 'a');
  assert.equal(expandReplacement('$99', 'm', ['a']), '$99');
  assert.equal(expandReplacement('$0', 'm', ['a']), '$0');
  assert.equal(expandReplacement('a$', 'm', ['a']), 'a$');
  assert.equal(expandReplacement('$$1', 'm', ['a']), '$1');
});
