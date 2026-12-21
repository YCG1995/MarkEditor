/* tests/helpers/downloads.js — 浏览器测试下载拦截与等待。 */
(function (global) {
  'use strict';
  const NS = global.METest = global.METest || {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function interceptDownloads(win) {
    if (!win) throw new Error('downloads: window 不存在');
    const downloads = [];
    const blobUrls = new Map();
    const anchorProto = win.HTMLAnchorElement && win.HTMLAnchorElement.prototype;
    const originalClick = anchorProto && anchorProto.click;
    const urlObj = win.URL;
    const originalCreate = urlObj && urlObj.createObjectURL;
    const originalRevoke = urlObj && urlObj.revokeObjectURL;

    if (urlObj && originalCreate) {
      urlObj.createObjectURL = function (blob) {
        const url = originalCreate.call(this, blob);
        blobUrls.set(url, blob);
        return url;
      };
    }
    if (urlObj && originalRevoke) {
      urlObj.revokeObjectURL = function (url) {
        // 测试期间延迟回收前保留 blob 引用，便于断言下载内容。
        blobUrls.delete(url);
        return originalRevoke.call(this, url);
      };
    }
    if (anchorProto && originalClick) {
      anchorProto.click = function () {
        const download = this.getAttribute && this.getAttribute('download');
        const href = this.href || '';
        if (download != null || /^blob:/.test(href) || /^data:/.test(href)) {
          downloads.push({
            name: download || '',
            href,
            blob: blobUrls.get(href) || null,
            element: this,
            at: Date.now(),
          });
          return;
        }
        return originalClick.apply(this, arguments);
      };
    }

    async function waitFor(predicate, timeout) {
      timeout = timeout == null ? 3000 : timeout;
      const match = typeof predicate === 'function' ? predicate : (d) => !predicate || d.name === predicate;
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const found = downloads.find(match);
        if (found) return found;
        await sleep(20);
      }
      return null;
    }
    function restore() {
      if (anchorProto && originalClick) anchorProto.click = originalClick;
      if (urlObj && originalCreate) urlObj.createObjectURL = originalCreate;
      if (urlObj && originalRevoke) urlObj.revokeObjectURL = originalRevoke;
      blobUrls.clear();
    }
    return {
      downloads,
      waitFor,
      restore,
      latest() { return downloads.length ? downloads[downloads.length - 1] : null; },
    };
  }

  NS.downloads = { interceptDownloads };
})(typeof window !== 'undefined' ? window : globalThis);