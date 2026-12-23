import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeBase85, decodeBase85, packPayload, unpackPayload, B85_ALPHABET } from '../../build/compressed-format.mjs';

test('compressed-format：Base85 对任意字节长度往返一致', () => {
  for (let len = 0; len <= 17; len += 1) {
    const data = Buffer.from(Array.from({ length: len }, (_, i) => (i * 73 + 19) & 255));
    const text = encodeBase85(data);
    assert.ok([...text].every((ch) => B85_ALPHABET.includes(ch)));
    assert.deepEqual(decodeBase85(text), data);
  }
});

test('compressed-format：载荷三段往返保留中文与脚本边界字符', () => {
  const css = '.a{color:#333}'.repeat(200);
  const body = '<div id="editor">正文 & <b>加粗</b></div>' + '内容'.repeat(500);
  const js = 'function x(){ return "</script>"; }' + 'const a = "中文";'.repeat(500);
  const payload = packPayload([css, body, js]);
  assert.ok(!payload.includes('<') && !payload.includes('>'));
  assert.ok(payload.length < Buffer.byteLength(css + body + js, 'utf8'), '重复内容应被压缩');
  const parts = unpackPayload(payload).map((buf) => buf.toString('utf8'));
  assert.deepEqual(parts, [css, body, js]);
});

test('compressed-format：非法 Base85 载荷被拒绝', () => {
  assert.throws(() => decodeBase85(''), /Base85 载荷长度无效/);
  assert.throws(() => decodeBase85('abc'), /Base85 载荷长度无效/);
  assert.throws(() => decodeBase85('~~~~~'), /Base85 载荷包含非法字符/);
  assert.throws(() => unpackPayload('00000'), /./);
});
