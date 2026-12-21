/* tests/helpers/app-frame.js — 测试用 iframe 的创建、启动、ready 与复位。 */
(function (global) {
  'use strict';
  const NS = global.METest = global.METest || {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function createAppFrame(frameOrId, opts) {
    opts = opts || {};
    let frame = frameOrId;
    if (typeof frame === 'string') frame = document.getElementById(frame);
    if (!frame && opts.create !== false) {
      frame = document.createElement('iframe');
      frame.id = opts.id || 'app';
      frame.src = opts.src || '../offline-markdown-editor.html';
      frame.style.width = (opts.width || 1200) + 'px';
      frame.style.height = (opts.height || 760) + 'px';
      frame.style.border = '0';
      frame.style.display = 'block';
      document.body.appendChild(frame);
    }
    if (!frame) throw new Error('app-frame: iframe 不存在');
    let win = null, doc = null;

    function isReady() {
      try {
        const w = frame.contentWindow;
        return !!(w && frame.contentDocument && w.ME);
      } catch (e) { return false; }
    }
    async function ready(readyOpts) {
      readyOpts = readyOpts || {};
      const timeout = readyOpts.timeout == null ? 6000 : readyOpts.timeout;
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (isReady()) break;
        await sleep(50);
      }
      if (!isReady()) throw new Error('ME 未启动');
      win = frame.contentWindow;
      doc = frame.contentDocument;
      if (readyOpts.readyDelay) await sleep(readyOpts.readyDelay);
      if (readyOpts.afterReady) await readyOpts.afterReady(api);
      return api;
    }
    function frameWait(ms) {
      return sleep(ms == null ? 60 : ms);
    }
    async function reset(resetOpts) {
      if (!win || !doc) await ready({ readyDelay: 0 });
      if (!NS.resetApp) throw new Error('reset 未加载：请先引入 helpers/reset.js');
      return NS.resetApp(win, doc, resetOpts);
    }
    function start(fn, startOpts) {
      startOpts = startOpts || {};
      let started = false;
      const invoke = async () => {
        if (started) return;
        started = true;
        try {
          await ready({ readyDelay: startOpts.readyDelay == null ? 0 : startOpts.readyDelay, timeout: startOpts.timeout });
          if (startOpts.delay) await sleep(startOpts.delay);
          await fn(api);
        } catch (e) {
          if (startOpts.onError) startOpts.onError(e);
          else {
            const out = document.getElementById(startOpts.resultId || 'result') ||
              document.getElementById('summary');
            if (out) out.textContent = 'FAIL (runner error) ' + (e && (e.message || e));
            if (global.console) console.error(e);
          }
        }
      };
      if (frame.contentWindow && frame.contentWindow.ME) invoke();
      else frame.addEventListener('load', invoke, { once: true });
      // 缓存命中或脚本晚于 load 注册时，由轮询兜底启动。
      const timer = setInterval(() => {
        if (started) { clearInterval(timer); return; }
        if (isReady()) { clearInterval(timer); invoke(); }
      }, 200);
      return function cancel() { clearInterval(timer); started = true; };
    }

    const api = {
      frame,
      get window() { return win || frame.contentWindow; },
      get document() { return doc || frame.contentDocument; },
      ready, reset, start, frame: frameWait, isReady,
      sleep,
      query(sel, root) { return (root || api.document).querySelector(sel); },
      queryAll(sel, root) { return Array.from((root || api.document).querySelectorAll(sel)); },
    };
    return api;
  }

  NS.createAppFrame = createAppFrame;
  NS.ensureAppFrame = function (opts) {
    opts = opts || {};
    const existing = document.getElementById(opts.id || 'app');
    return createAppFrame(existing, Object.assign({ create: true }, opts));
  };
})(typeof window !== 'undefined' ? window : globalThis);