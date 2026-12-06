import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCode, clampDiagramZoom } from '../../src/modules/p1c-utils.js';

test('formatCode 格式化 JSON 并保持无尾换行', () => {
  const out = formatCode('{"a":1,"b":[2,3]}', 'json');
  assert.equal(out.ok, true);
  assert.equal(out.kind, 'json');
  assert.equal(out.text, '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
});

test('formatCode 对非 JSON 去行尾空格与首尾空行', () => {
  const out = formatCode('\n  const a = 1;   \n\tconst b = 2;\t\n\n', 'js');
  assert.equal(out.ok, true);
  assert.equal(out.kind, 'trim');
  assert.equal(out.text, '  const a = 1;\n\tconst b = 2;');
});

test('formatCode 遇到非法 JSON 回退为整理', () => {
  const out = formatCode('{bad}\n', 'json');
  assert.equal(out.ok, false);
  assert.equal(out.kind, 'trim');
  assert.equal(out.text, '{bad}');
  assert.ok(out.error);
});

test('clampDiagramZoom 夹取并吸附到 25% 网格', () => {
  assert.equal(clampDiagramZoom(0.1), 0.5);
  assert.equal(clampDiagramZoom(9), 3);
  assert.equal(clampDiagramZoom(1.37), 1.25);
  assert.equal(clampDiagramZoom('bad'), 1);
});

test('formatCode 处理空值、空文档、CRLF 与自定义语言大小写', () => {
  assert.equal(formatCode(null, 'json').text, '');
  assert.equal(formatCode('\n\n', '').text, '');
  assert.equal(formatCode('{"a":1}', 'JSONC').text, '{\n  "a": 1\n}');
  assert.equal(formatCode('a  \r\n\r\nb\r\n', 'text').text, 'a\n\nb');
});

test('clampDiagramZoom 支持自定义范围与非数字输入', () => {
  assert.equal(clampDiagramZoom(1, 2, 3), 2);
  assert.equal(clampDiagramZoom(1, 0, 0.5), 0.5);
  assert.equal(clampDiagramZoom(undefined), 1);
  assert.equal(clampDiagramZoom(null), 0.5);
});
