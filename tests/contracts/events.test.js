// 事件总线契约：锁定同步 on/emit 语义与已使用事件名，避免重构时改名或引入隐式异步。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as events from '../../src/modules/events.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SRC = path.join(ROOT, 'src');

const APPROVED_EVENTS = [
  'history:commit',
  'history:update-view',
  'load:after',
  'load:after-images',
  'load:after-structure',
  'load:before',
  'math:open',
  'view:refresh',
];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('events：只导出同步 on / emit 两个函数', () => {
  assert.deepEqual(Object.keys(events).sort(), ['emit', 'on']);
  assert.equal(typeof events.on, 'function');
  assert.equal(typeof events.emit, 'function');
});

test('events：on 注册回调按注册顺序同步收到参数', () => {
  const got = [];
  const first = (...args) => got.push(['first', ...args]);
  events.on('contract:event-order', first);
  events.on('contract:event-order', (a, b) => got.push(['second', b, a]));
  events.emit('contract:event-unused', 1, 2);
  assert.deepEqual(got, [], '未注册事件不应触发回调');
  events.emit('contract:event-order', 'a', 'b');
  assert.deepEqual(got, [['first', 'a', 'b'], ['second', 'b', 'a']], 'emit 应同步按注册顺序调用');
});

test('events：同一回调重复注册只保留一次，emit 无监听不抛异常', () => {
  let count = 0;
  const fn = () => { count++; };
  events.on('contract:event-dedupe', fn);
  events.on('contract:event-dedupe', fn);
  events.emit('contract:event-dedupe');
  events.emit('contract:event-dedupe');
  assert.equal(count, 2, '重复注册同一函数只应每次触发一次');
  assert.doesNotThrow(() => events.emit('contract:never-registered'));
});

test('events：源码中的 emit/on 事件名都在白名单内', () => {
  const approved = new Set(APPROVED_EVENTS);
  const emitted = new Set();
  const subscribed = new Set();
  for (const file of walk(SRC)) {
    const s = fs.readFileSync(file, 'utf8');
    for (const m of s.matchAll(/\bemit\(\s*['"]([^'"]+)['"]/g)) emitted.add(m[1]);
    for (const m of s.matchAll(/\bon\(\s*['"]([^'"]+)['"]/g)) subscribed.add(m[1]);
  }
  assert.deepEqual([...emitted].sort(), [...APPROVED_EVENTS].sort(), 'emit 事件集合发生变化，需同步契约与订阅方');
  for (const name of subscribed) {
    assert.ok(approved.has(name), `出现未登记的事件订阅：${name}`);
  }
  for (const name of emitted) {
    assert.match(name, /^[a-z]+:[a-z-]+$/, `事件名应保持 domain:action 格式：${name}`);
  }
});