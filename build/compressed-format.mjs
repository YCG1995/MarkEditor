// 压缩发布载荷格式（构建脚本、校验脚本与单测共用）：
//   Base85 外层：[4B 压缩数据长度][LZMA(mode 6) 数据] -> Base85 文本
//   解压后内层：[4B 段数][每段 4B 字节长度][各段 UTF-8 内容...]
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LZMA = require('lzma');

export const B85_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%()*+,-./:;=?@[]^_{}';

export function encodeBase85(buffer) {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length, 0);
  const framed = Buffer.concat([header, data]);
  const pad = (4 - (framed.length % 4)) % 4;
  const padded = pad ? Buffer.concat([framed, Buffer.alloc(pad)]) : framed;
  const out = [];
  for (let i = 0; i < padded.length; i += 4) {
    let value = ((padded[i] << 24) | (padded[i + 1] << 16) | (padded[i + 2] << 8) | padded[i + 3]) >>> 0;
    const chunk = new Array(5);
    for (let j = 4; j >= 0; j -= 1) {
      chunk[j] = B85_ALPHABET[value % 85];
      value = Math.floor(value / 85);
    }
    out.push(chunk.join(''));
  }
  return out.join('');
}

export function decodeBase85(text) {
  const input = String(text || '').replace(/\s+/g, '');
  if (!input.length || input.length % 5 !== 0) throw new Error('Base85 载荷长度无效');
  const raw = Buffer.alloc((input.length / 5) * 4);
  let pos = 0;
  for (let i = 0; i < input.length; i += 5) {
    let value = 0;
    for (let j = 0; j < 5; j += 1) {
      const digit = B85_ALPHABET.indexOf(input[i + j]);
      if (digit < 0) throw new Error('Base85 载荷包含非法字符');
      value = value * 85 + digit;
    }
    raw.writeUInt32BE(value >>> 0, pos);
    pos += 4;
  }
  const size = raw.readUInt32BE(0);
  if (size > raw.length - 4) throw new Error('Base85 载荷长度无效');
  return raw.subarray(4, 4 + size);
}

export function packPayload(parts) {
  const buffers = parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(String(part), 'utf8')));
  const header = Buffer.alloc(4 * (buffers.length + 1));
  header.writeUInt32BE(buffers.length, 0);
  buffers.forEach((buf, index) => header.writeUInt32BE(buf.length, 4 * (index + 1)));
  const raw = Buffer.concat([header, ...buffers]);
  return encodeBase85(Buffer.from(LZMA.compress(raw, 6)));
}

export function unpackPayload(payloadText) {
  const raw = Buffer.from(LZMA.decompress(decodeBase85(payloadText)));
  if (raw.length < 4) throw new Error('启动载荷长度无效');
  const count = raw.readUInt32BE(0);
  if (count < 1 || count > 32) throw new Error(`启动载荷分段数量无效：${count}`);
  const headerBytes = 4 * (count + 1);
  if (raw.length < headerBytes) throw new Error('启动载荷长度无效');
  const lengths = Array.from({ length: count }, (_, index) => raw.readUInt32BE(4 * (index + 1)));
  const total = lengths.reduce((sum, len) => sum + len, 0);
  if (headerBytes + total !== raw.length) throw new Error('启动载荷分段长度无效');
  const parts = [];
  let cursor = headerBytes;
  for (const len of lengths) {
    parts.push(raw.subarray(cursor, cursor + len));
    cursor += len;
  }
  return parts;
}
