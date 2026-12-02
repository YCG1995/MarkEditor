// io 模块纯逻辑单元测试：文件编码探测（UTF-8/BOM/GB18030）与保存时的换行/BOM 还原。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './browser-env.mjs';
const core = await import('../../src/modules/core.js');
const io = await import('../../src/modules/io.js');

test('encodeForSave 按记录的 CRLF 还原换行', () => {
  core.State.eol = 'crlf';
  core.State.encoding = 'utf-8';
  assert.equal(io.encodeForSave('a\nb\nc'), 'a\r\nb\r\nc');
});

test('encodeForSave 不重复添加 BOM', () => {
  core.State.encoding = 'utf-8-bom';
  core.State.eol = 'lf';
  assert.equal(io.encodeForSave('hello'), '\uFEFFhello');
  assert.equal(io.encodeForSave('\uFEFFhello'), '\uFEFFhello');
});

test('encodeForSave 纯 LF 不做转换', () => {
  core.State.encoding = 'utf-8';
  core.State.eol = 'lf';
  assert.equal(io.encodeForSave('a\nb'), 'a\nb');
});

test('readTextFile 识别 UTF-8 BOM 与 CRLF', async () => {
  const bytes = new TextEncoder().encode('\uFEFFhello\r\nworld');
  const r = await io.readTextFile(new File([bytes], 'a.md'));
  assert.equal(r.encoding, 'utf-8-bom');
  assert.equal(r.eol, 'crlf');
  assert.equal(r.text, 'hello\r\nworld');
});

test('readTextFile 识别无 BOM 的 UTF-8 中文与 LF', async () => {
  const r = await io.readTextFile(new File([new TextEncoder().encode('中文内容\n第二行')], 'u.md'));
  assert.equal(r.encoding, 'utf-8');
  assert.equal(r.eol, 'lf');
  assert.equal(r.text, '中文内容\n第二行');
});

test('readTextFile 对非法 UTF-8 回退 GB18030', async () => {
  // "中文" 的 GBK 字节：D6 D0 CE C4
  const r = await io.readTextFile(new File([new Uint8Array([0xD6, 0xD0, 0xCE, 0xC4])], 'gbk.md'));
  assert.equal(r.encoding, 'gb18030');
  assert.equal(r.text, '中文');
});
