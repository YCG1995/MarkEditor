import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseImageSizeToken, imageSizeStyle, formatImageSize } from '../../src/modules/image-size.js';

test('解析 Typora 图片尺寸语法', () => {
  assert.deepEqual(parseImageSizeToken('=300x200'), { raw: '=300x200', width: 300, height: 200 });
  assert.deepEqual(parseImageSizeToken('=240x'), { raw: '=240x', width: 240, height: null });
  assert.deepEqual(parseImageSizeToken('=x120'), { raw: '=x120', width: null, height: 120 });
  assert.deepEqual(parseImageSizeToken('=300X200'), { raw: '=300X200', width: 300, height: 200 });
});

test('非法尺寸标记不生效', () => {
  assert.equal(parseImageSizeToken('=x'), null);
  assert.equal(parseImageSizeToken('=0x200'), null);
  assert.equal(parseImageSizeToken('300x200'), null);
  assert.equal(parseImageSizeToken(''), null);
  assert.equal(parseImageSizeToken(null), null);
});

test('尺寸样式与格式化', () => {
  assert.equal(imageSizeStyle({ width: 300, height: 200 }), 'width:300px;height:200px');
  assert.equal(imageSizeStyle({ width: 300, height: null }), 'width:300px');
  assert.equal(imageSizeStyle({ width: null, height: 120 }), 'height:120px');
  assert.equal(imageSizeStyle(null), '');
  assert.equal(formatImageSize({ width: 300, height: 200 }), '=300x200');
  assert.equal(formatImageSize({ width: 300, height: null }), '=300x');
  assert.equal(formatImageSize({ width: null, height: 120 }), '=x120');
});
