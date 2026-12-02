// serialize 模块 originalImageSrc 回归：P0 修复的核心——从 data-md 还原原始图片路径，
// 避免把运行时 blob:/data: 地址写回 Markdown。
// 调用结构：originalImageSrc(wrap(md), fallback)，wrap 只构造带 dataset 的对象，fallback 是运行时 src。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const ser = await import('../../src/modules/serialize.js');

const wrap = (md) => ({ dataset: { md } });

test('从 Markdown 图片语法提取原始 URL（优先于运行时 fallback）', () => {
  assert.equal(ser.originalImageSrc(wrap('![图](assets/a.png)'), 'blob:run'), 'assets/a.png');
  assert.equal(ser.originalImageSrc(wrap('![x](https://e.com/c.png)'), 'data:run'), 'https://e.com/c.png');
});

test('提取带尖括号或 title 的 URL', () => {
  assert.equal(ser.originalImageSrc(wrap('![x](<assets/sp ace.png>)'), 'fb'), 'assets/sp ace.png');
  assert.equal(ser.originalImageSrc(wrap('![x](assets/d.png "标题")'), 'fb'), 'assets/d.png');
});

test('从原始 HTML img 标签提取 src', () => {
  assert.equal(ser.originalImageSrc(wrap('<img src="assets/c.png" alt="x" style="zoom:50%;" />'), 'blob:run'), 'assets/c.png');
  assert.equal(ser.originalImageSrc(wrap("<img src='https://e.com/f.png'>"), 'fb'), 'https://e.com/f.png');
});

test('Markdown 与 HTML 都匹配不到时，使用兜底运行时值', () => {
  assert.equal(ser.originalImageSrc(wrap('no image here'), 'blob:fallback'), 'blob:fallback');
  assert.equal(ser.originalImageSrc(wrap(''), 'data:fb'), 'data:fb');
});

test('Markdown 优先于 HTML 与兜底', () => {
  const w = wrap('![a](first.png) <img src="second.png">');
  assert.equal(ser.originalImageSrc(w, 'third'), 'first.png');
});
