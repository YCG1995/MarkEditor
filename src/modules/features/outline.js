/* P0 右侧大纲与图片/表格折叠：只操作视图 DOM，不改变文档结构。 */
import { $, $$, State, editor, editorHost, sourceArea, toast, escapeHtml, debounce } from '../core.js';
import { cmd, CmdMap } from '../commands/registry.js';
import { saveDraft } from '../io/drafts.js';
import { headingPlainText } from '../heading-text.js';
import { view } from './document-context.js';
import { openLightbox } from './lightbox.js';
import { flash } from '../ui/flash.js';

function outlineData(tab) {
  if (State.sourceMode) {
    const lines = sourceArea.value.split('\n');
    if (tab === 'headings') {
      const out = [];
      lines.forEach((line, i) => {
        const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (m) out.push({ label: m[2], level: m[1].length, line: i });
      });
      return out;
    }
    return [];
  }
  if (tab === 'headings') return $$('.heading', editor).map((h, i) => ({ label: headingPlainText(h), level: +h.dataset.level || 1, target: h, index: i }));
  if (tab === 'images') return $$('.md-img', editor).map((w, i) => {
    const img = $('img', w);
    return { label: (img && img.getAttribute('alt')) || ('图片 ' + (i + 1)), target: w, image: img };
  });
  if (tab === 'tables') return $$('.table-block', editor).map((t, i) => {
    const heads = $$('th', t).slice(0, 4).map(th => th.textContent.trim()).filter(Boolean);
    return { label: heads.length ? heads.join(' · ') : ('表格 ' + (i + 1)), target: t };
  });
  if (tab === 'code') return $$('.codeblock,.mermaid-block,.fence-block', editor).map((b, i) => {
    const lang = b.dataset.lang || (b.classList.contains('mermaid-block') ? 'mermaid' : 'code');
    const first = (b.dataset.code || ($('code', b) && $('code', b).textContent) || '').split('\n').find(Boolean) || '';
    return { label: lang + (first ? ' · ' + first.slice(0, 30) : ''), target: b };
  });
  return [];
}

function jumpToItem(item, tab) {
  if (State.sourceMode && typeof item.line === 'number') {
    const text = sourceArea.value.split('\n').slice(0, item.line).join('\n');
    const pos = text.length ? text.length + 1 : 0;
    sourceArea.focus(); sourceArea.setSelectionRange(pos, pos);
    const lh = parseFloat(getComputedStyle(sourceArea).lineHeight) || 22;
    sourceArea.scrollTop = Math.max(0, (item.line - 4) * lh);
    return;
  }
  if (item.image && tab === 'images') { openLightbox(item.image.src); return; }
  if (item.target && item.target.scrollIntoView) {
    item.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    flash(item.target);
  }
}

export const refreshRightOutline = debounce(() => {
  const panel = $('#right-outline'); if (!panel || !panel.classList.contains('show')) return;
  const v = view(), tab = v.rightTab || 'headings';
  $$('.p0-ro-tab', panel).forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const list = $('#p0-ro-list', panel); if (!list) return;
  const items = outlineData(tab);
  const count = $('#p0-ro-count', panel); if (count) count.textContent = String(items.length);
  if (!items.length) { list.innerHTML = '<div class="p0-ro-empty">' + (State.sourceMode && tab !== 'headings' ? '切回渲染模式查看' : '暂无内容') + '</div>'; return; }
  list.innerHTML = '';
  items.forEach((item, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'p0-ro-item';
    if (tab === 'headings') b.classList.add('p0-ro-l' + (item.level || 1));
    b.innerHTML = '<span class="p0-ro-idx">' + (tab === 'headings' ? (item.index + 1) : (i + 1)) + '</span><span class="p0-ro-label">' + escapeHtml(item.label) + '</span>';
    b.title = item.label;
    b.addEventListener('click', () => jumpToItem(item, tab));
    list.appendChild(b);
  });
}, 80);

export function ensureRightOutline(onClose) {
  if ($('#right-outline')) return;
  const panel = document.createElement('aside');
  panel.id = 'right-outline'; panel.className = 'p0-right-outline'; panel.setAttribute('aria-label', '右侧导航');
  panel.innerHTML = '<div class="p0-ro-head"><span>导航</span><span id="p0-ro-count" class="p0-ro-count">0</span><button type="button" class="p0-ro-close" title="关闭">×</button></div>' +
    '<div class="p0-ro-tabs">' +
      '<button type="button" class="p0-ro-tab active" data-tab="headings">标题</button>' +
      '<button type="button" class="p0-ro-tab" data-tab="images">图片</button>' +
      '<button type="button" class="p0-ro-tab" data-tab="tables">表格</button>' +
      '<button type="button" class="p0-ro-tab" data-tab="code">代码</button>' +
    '</div><div id="p0-ro-list" class="p0-ro-list"></div>';
  document.body.appendChild(panel);
  panel.addEventListener('click', e => {
    if (e.target.closest('.p0-ro-close')) {
      if (typeof onClose === 'function') onClose();
      else if (CmdMap.rightOutline) CmdMap.rightOutline.run();
      return;
    }
    const tab = e.target.closest('.p0-ro-tab'); if (!tab) return;
    view().rightTab = tab.dataset.tab; refreshRightOutline(); saveDraft();
  });
}

/* ---------- 图片/表格折叠 ---------- */
export function scheduleCollapseControls() {
  const run = () => ensureCollapseControls();
  if (editor.children.length > 3000 && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 1200 });
  } else if (editor.children.length > 3000) { setTimeout(run, 300); } else run();
}

export function ensureCollapseControls() {
  $$('.md-img', editor).forEach(w => {
    if (w.querySelector('.md-img-toggle')) return;
    const b = document.createElement('span');
    b.className = 'md-img-toggle'; b.contentEditable = 'false'; b.title = '折叠/展开图片'; b.textContent = '⌃';
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleImageCollapse(w); });
    w.appendChild(b);
  });
  $$('.table-block', editor).forEach(t => {
    const tools = $('.table-tools', t); if (!tools || tools.querySelector('[data-act="collapse"]')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tt-btn'; b.dataset.act = 'collapse'; b.textContent = '折叠'; b.title = '折叠/展开表格'; b.setAttribute('aria-label', '折叠或展开表格');
    tools.appendChild(b);
  });
}

export function toggleImageCollapse(w) {
  if (!w) return;
  const on = w.classList.toggle('p0-img-collapsed');
  const b = $('.md-img-toggle', w); if (b) b.textContent = on ? '⌄' : '⌃';
}
export function toggleTableCollapse(t) {
  if (!t) return;
  const on = t.classList.toggle('table-collapsed');
  const b = $('[data-act="collapse"]', t); if (b) b.textContent = on ? '展开' : '折叠';
}
export function collapseAllBlocks(collapsed) {
  $$('.md-img', editor).forEach(w => { if (w.classList.contains('p0-img-collapsed') !== collapsed) toggleImageCollapse(w); });
  $$('.table-block', editor).forEach(t => { if (t.classList.contains('table-collapsed') !== collapsed) toggleTableCollapse(t); });
  toast(collapsed ? '已折叠全部图片和表格' : '已展开全部图片和表格');
}

export function registerOutlineCommands() {
  cmd('collapseAll', '折叠全部图片和表格', '', () => collapseAllBlocks(true));
  cmd('expandAll', '展开全部图片和表格', '', () => collapseAllBlocks(false));
}

export function bindOutlineEvents() {
  // 表格折叠：在表格工具条点击后切换；表结构不变，序列化不受影响。
  editorHost.addEventListener('click', e => {
    const btn = e.target.closest('.tt-btn[data-act="collapse"]');
    if (btn) { e.preventDefault(); e.stopPropagation(); toggleTableCollapse(btn.closest('.table-block')); }
  }, true);
  editorHost.addEventListener('dblclick', e => {
    const img = e.target.closest('.md-img img'); if (!img) return;
    e.preventDefault(); e.stopPropagation(); openLightbox(img.src);
  }, true);
}

export function bootstrapOutline() {
  registerOutlineCommands();
  ensureRightOutline();
  bindOutlineEvents();
}
