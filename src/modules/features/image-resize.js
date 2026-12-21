/* P1-B 图片 Alt+滚轮缩放：只改图片缩放尺寸，防抖后写回文档。 */
import { $, State, editorHost, toast, markDirty } from '../core.js';
import { scheduleMutate } from '../caret.js';
import { commitHistory } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { getImgZoom, setImgZoom } from './image.js';

const zoomTimers = new WeakMap();

export function nextImageZoom(current, deltaY) {
  const factor = deltaY < 0 ? 1.1 : 1 / 1.1;
  return Math.max(0.25, Math.min(4, Math.round(current * factor * 20) / 20));
}
function isReadOnly() {
  return !!(State.view && State.view.readOnly);
}

export function bindImageResize() {
  editorHost.addEventListener('wheel', e => {
    if (isReadOnly()) return;
    const img = e.target.closest && e.target.closest('.md-img img');
    if (!img || !e.altKey) return;
    e.preventDefault();
    const wrap = img.closest('.md-img');
    if (!wrap) return;
    const current = getImgZoom(wrap);
    const next = nextImageZoom(current, e.deltaY);
    setImgZoom(wrap, next, { silent: true });
    let badge = $('.p1b-zoom-badge', wrap);
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'p1b-zoom-badge p1b-ui';
      badge.contentEditable = 'false';
      wrap.appendChild(badge);
    }
    badge.textContent = Math.round(next * 100) + '%';
    clearTimeout(zoomTimers.get(wrap));
    zoomTimers.set(wrap, setTimeout(() => {
      zoomTimers.delete(wrap);
      badge.remove();
      if (!wrap.isConnected) return;
      markDirty();
      scheduleMutate();
      commitHistory('struct');
      saveDraft();
      toast('图片大小：' + Math.round(getImgZoom(wrap) * 100) + '%');
    }, 320));
  }, { passive: false });
}

export function bootstrapImageResize() {
  bindImageResize();
}
