// 公开 API 契约：锁定 src/modules/public-api.js 的静态白名单与分层结果。
// 任何新增、删除或移动公共/测试/调试 API 都必须显式更新基线并在评审中说明。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const baseline = JSON.parse(fs.readFileSync(path.join(HERE, 'baselines/public-api.json'), 'utf8'));
const { ME_API, ME_PUBLIC, ME_TEST, ME_DEBUG } = await import('../../src/modules/public-api.js');

test('API 基线版本与 package.json 一致', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(baseline.version, pkg.version);
});

test('ME_API 静态白名单与基线完全一致（含顺序）', () => {
  assert.deepEqual([...ME_API].sort(), baseline.source.api);
  assert.equal(new Set(ME_API).size, ME_API.length, 'ME_API 不能有重复项');
});

test('ME_PUBLIC / ME_TEST / ME_DEBUG 分层与基线完全一致', () => {
  assert.deepEqual([...ME_PUBLIC].sort(), baseline.source.public);
  assert.deepEqual([...ME_TEST].sort(), baseline.source.test);
  assert.deepEqual([...ME_DEBUG].sort(), baseline.source.debug);
});

test('PUBLIC / TEST / DEBUG 三层两两不重叠且并集等于 ME_API', () => {
  const pub = new Set(ME_PUBLIC);
  const tst = new Set(ME_TEST);
  const dbg = new Set(ME_DEBUG);
  for (const k of pub) assert.equal(tst.has(k) || dbg.has(k), false, `重复分层：${k}`);
  for (const k of tst) assert.equal(dbg.has(k), false, `重复分层：${k}`);
  const union = new Set([...ME_PUBLIC, ...ME_TEST, ...ME_DEBUG]);
  assert.deepEqual([...union].sort(), [...new Set(ME_API)].sort());
});

test('运行时 API 基线字段完整且与静态基线结构一致', () => {
  for (const layer of ['api', 'public', 'test', 'debug']) {
    assert.ok(Array.isArray(baseline.runtime[layer]), `runtime.${layer} 应为数组`);
    assert.equal(new Set(baseline.runtime[layer]).size, baseline.runtime[layer].length);
  }
  assert.equal(baseline.runtime.public.length, baseline.source.public.length);
  assert.equal(baseline.runtime.debug.length, baseline.source.debug.length);
});