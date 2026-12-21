/* tests/helpers/dom.js — 浏览器测试通用点击、键盘、选区与输入事件。 */
(function (global) {
  'use strict';
  const NS = global.METest = global.METest || {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function windowOf(targetOrWin) {
    if (!targetOrWin) return global;
    if (targetOrWin.window === targetOrWin) return targetOrWin;
    if (targetOrWin.ownerDocument && targetOrWin.ownerDocument.defaultView) return targetOrWin.ownerDocument.defaultView;
    if (targetOrWin.defaultView) return targetOrWin.defaultView;
    return global;
  }
  function inputEvent(win, type, init) {
    return new win.InputEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true }, init || {}));
  }
  function keydown(target, key, init) {
    const win = windowOf(target);
    return target.dispatchEvent(new win.KeyboardEvent('keydown', Object.assign({
      key, bubbles: true, cancelable: true,
    }, init || {})));
  }
  function click(el, init) {
    if (!el) throw new Error('dom.click: 元素不存在');
    const win = windowOf(el);
    const opts = Object.assign({ bubbles: true, cancelable: true }, init || {});
    el.dispatchEvent(new win.MouseEvent('mousedown', opts));
    el.dispatchEvent(new win.MouseEvent('mouseup', opts));
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new win.MouseEvent('click', opts));
  }
  function clickNative(el, init) {
    if (!el) throw new Error('dom.clickNative: 元素不存在');
    const win = windowOf(el);
    el.dispatchEvent(new win.MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, init || {})));
  }
  function contextmenu(el, init) {
    const win = windowOf(el);
    el.dispatchEvent(new win.MouseEvent('contextmenu', Object.assign({
      bubbles: true, cancelable: true, button: 2, clientX: 240, clientY: 240,
    }, init || {})));
  }
  function selection(win) { return win.getSelection(); }
  function selectRange(win, startNode, startOffset, endNode, endOffset) {
    const r = win.document.createRange();
    r.setStart(startNode, startOffset);
    r.setEnd(endNode == null ? startNode : endNode, endOffset == null ? startOffset : endOffset);
    const sel = win.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    return r;
  }
  function selectNode(win, node) {
    const r = win.document.createRange();
    r.selectNodeContents(node);
    const sel = win.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    return r;
  }
  function clearSelection(win) {
    try { const sel = win.getSelection(); if (sel) sel.removeAllRanges(); } catch (e) {}
  }
  function lastText(doc, el) {
    const w = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
    let last = null, n;
    while ((n = w.nextNode())) last = n;
    return last;
  }
  function stripDirectBr(container) {
    const el = container.nodeType === 3 ? container.parentElement : container;
    if (!el || !el.querySelectorAll) return;
    el.querySelectorAll(':scope > br').forEach((b) => b.remove());
  }
  /* 模拟真实键入：beforeinput(insertText) → 未被拦截则在选区处插入字符 → input */
  function typeText(win, editor, text, opts) {
    opts = opts || {};
    const doc = win.document;
    for (const ch of String(text)) {
      const before = editor.dispatchEvent(inputEvent(win, 'beforeinput', { inputType: 'insertText', data: ch }));
      if (!before) continue;
      const sel = win.getSelection();
      const r = sel.getRangeAt(0);
      r.deleteContents();
      if (r.startContainer.nodeType === 3) {
        const tn = r.startContainer, o = r.startOffset;
        tn.nodeValue = tn.nodeValue.slice(0, o) + ch + tn.nodeValue.slice(o);
        r.setStart(tn, o + 1);
        r.collapse(true);
      } else {
        if (opts.stripBr) stripDirectBr(r.startContainer);
        const tn = doc.createTextNode(ch);
        r.insertNode(tn);
        r.setStartAfter(tn);
        r.collapse(true);
      }
      sel.removeAllRanges();
      sel.addRange(r);
      editor.dispatchEvent(inputEvent(win, 'input', { inputType: 'insertText', data: ch }));
    }
  }
  function backspace(win, editor, n, opts) {
    opts = opts || {};
    n = n == null ? 1 : n;
    for (let k = 0; k < n; k++) {
      const before = editor.dispatchEvent(inputEvent(win, 'beforeinput', { inputType: 'deleteContentBackward' }));
      if (!before) continue;
      const sel = win.getSelection();
      const r = sel.getRangeAt(0);
      let node = r.startContainer, off = r.startOffset;
      if (node.nodeType !== 3) {
        const tn = lastText(win.document, node);
        if (!tn) continue;
        node = tn;
        off = tn.nodeValue.length;
      }
      if (off === 0) continue;
      node.nodeValue = node.nodeValue.slice(0, off - 1) + node.nodeValue.slice(off);
      r.setStart(node, off - 1);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      editor.dispatchEvent(inputEvent(win, 'input', { inputType: 'deleteContentBackward' }));
    }
  }
  function pasteEvent(win, editor, text, html, init) {
    const dt = new win.DataTransfer();
    dt.setData('text/plain', text || '');
    if (html) dt.setData('text/html', html);
    return editor.dispatchEvent(new win.ClipboardEvent('paste', Object.assign({
      bubbles: true, cancelable: true, clipboardData: dt,
    }, init || {})));
  }
  function focus(element) {
    if (element && typeof element.focus === 'function') element.focus();
    return element;
  }
  function blurActive(doc) {
    try { if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur(); } catch (e) {}
  }
  function frame(win, ms) {
    return new Promise((resolve) => {
      if (win && win.requestAnimationFrame) {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        win.requestAnimationFrame(() => finish());
        setTimeout(finish, ms == null ? 80 : ms);
      } else setTimeout(resolve, ms == null ? 60 : ms);
    });
  }

  NS.dom = {
    sleep, frame, windowOf, inputEvent, keydown, click, clickNative, contextmenu,
    selection, selectRange, selectNode, clearSelection, lastText,
    typeText, backspace, pasteEvent, focus, blurActive,
  };
})(typeof window !== 'undefined' ? window : globalThis);