// 移动端快捷格式栏：常驻在编辑区与状态栏之间，拇指可达。
// 只负责把点击转成现有命令，不重复实现编辑逻辑。
import { editor, $ } from './core.js';
import { CmdMap } from './commands.js';
import { commitHistory, updateCurrentHistoryView } from './history.js';

const SKIP_COMMIT = new Set(['undo', 'redo', 'palette']);
const SKIP_REFOCUS = new Set(['palette', 'link']);

// iOS Safari 软键盘不会改变 innerHeight/100dvh，底部快捷栏会被键盘盖住。
// 聚焦编辑区时用 visualViewport.height 临时收缩 #app，让快捷栏浮在键盘上方；
// 失焦或键盘收起后恢复，避免影响正常滚动。
function setupViewportFit(){
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const sync = () => {
    const ae = document.activeElement;
    const typing = ae && (ae === editor || ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
    if (typing && vv.height < window.innerHeight - 80) {
      root.style.setProperty('--app-height', Math.round(vv.height) + 'px');
    } else {
      root.style.removeProperty('--app-height');
    }
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', () => setTimeout(sync, 80));
  sync();
}

export function bootstrap_mobile(){
  const bar = $('#mobile-bar');
  if (!bar) return;
  setupViewportFit();
  // 按下时阻止默认，避免 contenteditable 失焦、选区丢失
  bar.addEventListener('mousedown', e => e.preventDefault());
  bar.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.mbar-btn');
    if (!btn) return;
    const id = btn.dataset.cmd;
    const c = CmdMap[id];
    if (!c) return;
    e.preventDefault();
    updateCurrentHistoryView();
    c.run();
    if (!SKIP_COMMIT.has(id)) commitHistory('struct');
    if (!SKIP_REFOCUS.has(id)) {
      try { editor.focus(); } catch (err) {}
    }
  });
}
