'use strict';

/*
 * Pure-JS LZMA-alone decoder (no WebAssembly, no native dependencies).
 *
 * Adapted from lzma-purejs decoder modules (MIT / BSD):
 *   Copyright (c) 2011 Juan Mellado (js-lzma / LZMA SDK port)
 *   lzma-purejs packaging: Copyright (c) Gary Linscott, C. Scott Ananian
 * The decoder has been rewritten to decode directly into the output buffer
 * (no ring window allocation) and stripped down to the minimum needed for
 * built-in HTML payloads. See THIRD-PARTY-NOTICES.md.
 *
 * Input format: standard .lzma / LZMA-alone stream with 13-byte header
 * (1 byte properties + 4 byte dictionary size + 8 byte uncompressed size).
 */
function lzmaDecode(src) {
  if (!src || src.length < 13) throw new Error('LZMA 数据过短');
  var pos = 13;
  var props = src[0];
  var lc = props % 9;
  var rest = (props / 9) | 0;
  var lp = rest % 5;
  var pb = (rest / 5) | 0;
  if (lc > 8 || lp > 4 || pb > 4) throw new Error('LZMA 属性无效');
  var sizeLo = (src[5] | (src[6] << 8) | (src[7] << 16) | (src[8] << 24)) >>> 0;
  var sizeHi = (src[9] | (src[10] << 8) | (src[11] << 16) | (src[12] << 24)) >>> 0;
  if (sizeHi) throw new Error('LZMA 载荷过大或缺少长度头');
  var outSize = sizeLo;
  // 内置载荷解压后都是数 MiB 级；把上限从 512 MiB 收紧到 64 MiB，避免文件头损坏时在手机上一次分配数百 MiB 导致标签页 OOM 白屏。
  if (outSize > 0x04000000) throw new Error('LZMA 载荷过大或已损坏');
  var out = new Uint8Array(outSize);

  var code = 0;
  var range = -1;
  function readByte() { return pos < src.length ? src[pos++] : 0; }
  for (var i = 0; i < 5; i += 1) code = (code << 8) | readByte();

  function decodeBit(probs, idx) {
    var prob = probs[idx];
    var bound = (range >>> 11) * prob;
    if ((code ^ 0x80000000) < (bound ^ 0x80000000)) {
      range = bound;
      probs[idx] = prob + ((2048 - prob) >>> 5);
      if ((range & 0xff000000) === 0) { code = (code << 8) | readByte(); range <<= 8; }
      return 0;
    }
    range -= bound;
    code -= bound;
    probs[idx] = prob - (prob >>> 5);
    if ((range & 0xff000000) === 0) { code = (code << 8) | readByte(); range <<= 8; }
    return 1;
  }
  function decodeDirectBits(n) {
    var res = 0;
    while (n > 0) {
      range >>>= 1;
      var t = (code - range) >>> 31;
      code -= range & (t - 1);
      res = (res << 1) | (1 - t);
      if ((range & 0xff000000) === 0) { code = (code << 8) | readByte(); range <<= 8; }
      n -= 1;
    }
    return res;
  }
  function initProbs(n) {
    var a = new Uint16Array(n);
    a.fill(1024);
    return a;
  }
  function BitTree(bits) {
    this.bits = bits;
    this.models = initProbs(1 << bits);
  }
  BitTree.prototype.decode = function () {
    var m = 1;
    for (var i = this.bits; i > 0; i -= 1) m = (m << 1) | decodeBit(this.models, m);
    return m - (1 << this.bits);
  };
  BitTree.prototype.reverseDecode = function () {
    var m = 1;
    var sym = 0;
    for (var i = 0; i < this.bits; i += 1) {
      var bit = decodeBit(this.models, m);
      m = (m << 1) | bit;
      sym |= bit << i;
    }
    return sym;
  };
  function reverseDecode(models, start, bits) {
    var m = 1;
    var sym = 0;
    for (var i = 0; i < bits; i += 1) {
      var bit = decodeBit(models, start + m);
      m = (m << 1) | bit;
      sym |= bit << i;
    }
    return sym;
  }
  function LenDecoder() {
    this.choice = new Uint16Array([1024, 1024]);
    this.low = [];
    this.mid = [];
    this.high = new BitTree(8);
    this.states = 0;
  }
  LenDecoder.prototype.create = function (n) {
    while (this.states < n) {
      this.low[this.states] = new BitTree(3);
      this.mid[this.states] = new BitTree(3);
      this.states += 1;
    }
  };
  LenDecoder.prototype.init = function () {
    this.choice[0] = 1024;
    this.choice[1] = 1024;
    for (var i = 0; i < this.states; i += 1) {
      this.low[i].models.fill(1024);
      this.mid[i].models.fill(1024);
    }
    this.high.models.fill(1024);
  };
  LenDecoder.prototype.decode = function (posState) {
    if (decodeBit(this.choice, 0) === 0) return this.low[posState].decode();
    if (decodeBit(this.choice, 1) === 0) return 8 + this.mid[posState].decode();
    return 16 + this.high.decode();
  };

  var posMask = (1 << pb) - 1;
  var litCtxs = [];
  var numLit = 1 << (lc + lp);
  for (i = 0; i < numLit; i += 1) litCtxs[i] = initProbs(0x300);
  function litContext(p, prev) {
    return litCtxs[((p & ((1 << lp) - 1)) << lc) + (prev >>> (8 - lc))];
  }
  function decodeLiteral(p, prev) {
    var probs = litContext(p, prev);
    var sym = 1;
    do { sym = (sym << 1) | decodeBit(probs, sym); } while (sym < 0x100);
    return sym & 0xff;
  }
  function decodeLiteralMatch(p, prev, matchByte) {
    var probs = litContext(p, prev);
    var sym = 1;
    do {
      var mb = (matchByte >> 7) & 1;
      matchByte <<= 1;
      var bit = decodeBit(probs, ((1 + mb) << 8) + sym);
      sym = (sym << 1) | bit;
      if (mb !== bit) {
        while (sym < 0x100) sym = (sym << 1) | decodeBit(probs, sym);
        break;
      }
    } while (sym < 0x100);
    return sym & 0xff;
  }

  var isMatch = initProbs(12 << 4);
  var isRep = initProbs(12);
  var isRepG0 = initProbs(12);
  var isRepG1 = initProbs(12);
  var isRepG2 = initProbs(12);
  var isRep0Long = initProbs(12 << 4);
  var posSlot = [new BitTree(6), new BitTree(6), new BitTree(6), new BitTree(6)];
  var posDecoders = initProbs((1 << 7) - 14);
  var posAlign = new BitTree(4);
  var lenDec = new LenDecoder();
  var repLenDec = new LenDecoder();
  lenDec.create(1 << pb);
  repLenDec.create(1 << pb);
  lenDec.init();
  repLenDec.init();

  var CH = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 4, 5];
  var MATCH = [7, 7, 7, 7, 7, 7, 7, 10, 10, 10, 10, 10];
  var REP = [8, 8, 8, 8, 8, 8, 8, 11, 11, 11, 11, 11];
  var SHORT = [9, 9, 9, 9, 9, 9, 9, 11, 11, 11, 11, 11];
  var state = 0;
  var rep0 = 0;
  var rep1 = 0;
  var rep2 = 0;
  var rep3 = 0;
  var now = 0;
  var prevByte = 0;

  while (now < outSize) {
    var ps = now & posMask;
    if (decodeBit(isMatch, (state << 4) + ps) === 0) {
      prevByte = state < 7
        ? decodeLiteral(now, prevByte)
        : decodeLiteralMatch(now, prevByte, out[now - rep0 - 1]);
      out[now] = prevByte;
      now += 1;
      state = CH[state];
      continue;
    }

    var len;
    if (decodeBit(isRep, state) === 1) {
      len = 0;
      if (decodeBit(isRepG0, state) === 0) {
        if (decodeBit(isRep0Long, (state << 4) + ps) === 0) {
          state = SHORT[state];
          len = 1;
        }
      } else if (decodeBit(isRepG1, state) === 0) {
        var dist1 = rep1;
        rep1 = rep0;
        rep0 = dist1;
      } else if (decodeBit(isRepG2, state) === 0) {
        var dist2 = rep2;
        rep2 = rep1;
        rep1 = rep0;
        rep0 = dist2;
      } else {
        var dist3 = rep3;
        rep3 = rep2;
        rep2 = rep1;
        rep1 = rep0;
        rep0 = dist3;
      }
      if (len === 0) {
        len = 2 + repLenDec.decode(ps);
        state = REP[state];
      }
    } else {
      rep3 = rep2;
      rep2 = rep1;
      rep1 = rep0;
      len = 2 + lenDec.decode(ps);
      state = MATCH[state];
      var slot = posSlot[Math.min(len - 2, 3)].decode();
      if (slot >= 4) {
        var direct = (slot >> 1) - 1;
        rep0 = (2 | (slot & 1)) << direct;
        if (slot < 14) {
          rep0 += reverseDecode(posDecoders, rep0 - slot - 1, direct);
        } else {
          rep0 += decodeDirectBits(direct - 4) << 4;
          rep0 += posAlign.reverseDecode();
          if (rep0 < 0) {
            if (rep0 === -1) break;
            throw new Error('LZMA 数据损坏');
          }
        }
      } else {
        rep0 = slot;
      }
    }
    if (rep0 + 1 > now || now + len > outSize) throw new Error('LZMA 匹配越界');
    var from = now - rep0 - 1;
    for (var j = 0; j < len; j += 1) out[now + j] = out[from + j];
    now += len;
    prevByte = out[now - 1];
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) module.exports = lzmaDecode;
