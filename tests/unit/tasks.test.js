import test from 'node:test';
import assert from 'node:assert/strict';
import { taskStats } from '../../src/modules/task-stats.js';

test('任务统计：未完成/已完成/大写 X', () => {
  const s = taskStats('- [ ] a\n- [x] b\n* [X] c\n1. [ ] d');
  assert.deepEqual(s, { done: 2, total: 4 });
});

test('任务统计：缩进与 CRLF', () => {
  assert.deepEqual(taskStats('  - [ ] a\r\n    - [x] b\r\n'), { done: 1, total: 2 });
});

test('任务统计：忽略非任务列表与正文中的标记', () => {
  assert.deepEqual(taskStats('- 普通项\n段落 - [ ] 不是任务\n- [link] 也不是'), { done: 0, total: 0 });
});

test('任务统计：空输入', () => {
  assert.deepEqual(taskStats(''), { done: 0, total: 0 });
});
