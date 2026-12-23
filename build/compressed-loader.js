'use strict';

(function () {
  var B85_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%()*+,-./:;=?@[]^_{}';
  var B85_TABLE = (function () {
    var table = new Int16Array(128);
    for (var i = 0; i < 128; i += 1) table[i] = -1;
    for (var j = 0; j < B85_ALPHABET.length; j += 1) table[B85_ALPHABET.charCodeAt(j)] = j;
    return table;
  })();

  function fail(message) {
    try {
      var box = document.getElementById('me-boot-loading');
      if (!box) {
        box = document.createElement('pre');
        box.id = 'me-boot-error';
        box.style.cssText = 'margin:24px;padding:16px;border-radius:8px;background:#2a1b1b;color:#ffb4b4;white-space:pre-wrap;font-family:system-ui;';
        box.setAttribute('role', 'alert');
        (document.body || document.documentElement).appendChild(box);
      }
      box.textContent = 'MarkEditor 启动失败：' + message + '\n\n请确认文件完整，或使用最新版 Chrome / Edge / Firefox / Safari 打开。';
    } catch (error) { /* 忽略展示失败 */ }
    if (window.console && console.error) console.error('[MarkEditor] 启动失败:', message);
  }

  function decodeBase85(text) {
    var input = String(text || '').replace(/\s+/g, '');
    if (!input.length || input.length % 5 !== 0) throw new Error('Base85 载荷长度无效');
    var groups = input.length / 5;
    var raw = new Uint8Array(groups * 4);
    var pos = 0;
    for (var i = 0; i < input.length; i += 5) {
      var value = 0;
      for (var j = 0; j < 5; j += 1) {
        var code = input.charCodeAt(i + j);
        var digit = code < 128 ? B85_TABLE[code] : -1;
        if (digit < 0) throw new Error('Base85 载荷包含非法字符');
        value = value * 85 + digit;
      }
      raw[pos++] = (value >>> 24) & 255;
      raw[pos++] = (value >>> 16) & 255;
      raw[pos++] = (value >>> 8) & 255;
      raw[pos++] = value & 255;
    }
    var size = ((raw[0] << 24) | (raw[1] << 16) | (raw[2] << 8) | raw[3]) >>> 0;
    if (size > raw.length - 4) throw new Error('Base85 载荷长度无效');
    return raw.subarray(4, 4 + size);
  }

  function decodePayload(text) {
    var raw = lzmaDecode(decodeBase85(text));
    if (raw.byteLength < 16) throw new Error('启动载荷长度无效');
    var view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    var count = view.getUint32(0);
    if (count !== 3) throw new Error('启动载荷分段数量无效');
    var lengths = [view.getUint32(4), view.getUint32(8), view.getUint32(12)];
    var offset = 16;
    if (offset + lengths[0] + lengths[1] + lengths[2] !== raw.byteLength) throw new Error('启动载荷分段长度无效');
    var decoder = new TextDecoder('utf-8');
    return {
      css: decoder.decode(raw.subarray(offset, offset + lengths[0])),
      body: decoder.decode(raw.subarray(offset + lengths[0], offset + lengths[0] + lengths[1])),
      js: decoder.decode(raw.subarray(offset + lengths[0] + lengths[1]))
    };
  }

  function start() {
    var payloadEl = document.getElementById('me-boot-payload');
    if (!payloadEl) { fail('缺少启动载荷'); return; }
    var parts;
    try {
      parts = decodePayload(payloadEl.textContent);
    } catch (error) {
      fail(error && error.message ? error.message : String(error));
      return;
    }
    try {
      var bootStyle = document.getElementById('me-boot-style');
      if (bootStyle) bootStyle.remove();
      var style = document.createElement('style');
      style.id = 'me-app-style';
      style.textContent = parts.css;
      (document.head || document.documentElement).appendChild(style);
      // 替换正文会同时清理加载提示、压缩载荷与启动脚本，导出的可编辑 HTML 不会残留这些节点。
      document.body.innerHTML = parts.body;
      var failure = null;
      var onError = function (event) {
        if (!failure) failure = event.error || new Error(event.message || '脚本执行失败');
      };
      window.addEventListener('error', onError);
      try {
        var appScript = document.createElement('script');
        appScript.id = 'me-app-script';
        appScript.textContent = parts.js;
        document.body.appendChild(appScript);
      } finally {
        window.removeEventListener('error', onError);
      }
      if (failure) throw failure;
    } catch (error) {
      fail(error && error.message ? error.message : String(error));
    }
  }

  if (typeof lzmaDecode !== 'function') { fail('缺少 LZMA 解码器'); return; }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 0); }, { once: true });
  } else {
    setTimeout(start, 0);
  }
})();
