/* P0 动作按钮 dock 与状态栏阅读视图控件。 */
import { $, lsGet, lsSet } from '../core.js';
import { Cmds, CmdMap, cmd } from '../commands/registry.js';
import { commitHistory } from '../history.js';
import { view } from './document-context.js';
import { setPageWidthPx, syncViewButtons, syncWidthSlider, toggleBlur, toggleNoImage, toggleReadOnly, toggleRightOutline } from './reading-view.js';

const ACTION_KEY = 'me-p0-actions';

function getActions() {
  try { const a = JSON.parse(lsGet(ACTION_KEY) || 'null'); if (Array.isArray(a) && a.length) return a.slice(0, 8); } catch (e) {}
  return ['mdPadding', 'rightOutline', 'readOnly', 'templateNew'];
}

export function buildActionDock() {
  if ($('#p0-actions')) return;
  const dock = document.createElement('div'); dock.id = 'p0-actions'; dock.className = 'p0-actions';
  dock.setAttribute('aria-label', '快捷动作');
  const shortLabels = { mdPadding: '排版', rightOutline: '大纲', readOnly: '只读', templateNew: '模板', noImage: '隐图', blurMode: '模糊', collapseAll: '全折叠', expandAll: '全展开', actionDock: '动作', templateSave: '存模板' };
  getActions().forEach(id => {
    const c = CmdMap[id] || Cmds.find(x => x.id === id); if (!c) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'p0-action-btn'; b.dataset.cmd = id;
    b.textContent = shortLabels[id] || c.title.replace(/…$/, '').slice(0, 6); b.title = c.title;
    dock.appendChild(b);
  });
  document.body.appendChild(dock);
  dock.addEventListener('mousedown', e => e.preventDefault());
  dock.addEventListener('click', e => {
    const b = e.target.closest('.p0-action-btn'); if (!b) return;
    const c = CmdMap[b.dataset.cmd]; if (!c) return;
    c.run();
    if (!['readOnly', 'rightOutline', 'templateNew'].includes(c.id)) commitHistory('struct');
  });
  view().actionDock = lsGet(ACTION_KEY + '-visible') !== '0';
  syncViewButtons();
}

export function buildStatusControls() {
  const status = $('#statusbar'); if (!status || $('#p0-width-range')) return;
  const width = document.createElement('label'); width.className = 'p0-width'; width.title = '页面宽度';
  width.innerHTML = '<span>宽</span><input id="p0-width-range" type="range" min="560" max="1500" step="20" aria-label="页面宽度"><span id="p0-width-val">860px</span>';
  const source = $('#st-source'); status.insertBefore(width, source || null);
  $('#p0-width-range').addEventListener('input', e => setPageWidthPx(e.target.value));
  const add = (id, label, title, fn) => { const b = document.createElement('button'); b.className = 'st-btn p0-st-btn'; b.id = id; b.textContent = label; b.title = title; b.onclick = fn; status.insertBefore(b, source || null); };
  add('st-readonly', '只读', '只读模式', () => toggleReadOnly());
  add('st-noimage', '隐图', '隐藏图片', () => toggleNoImage());
  add('st-blur', '模糊', '非当前块模糊', () => toggleBlur());
  add('st-rightoutline', '右纲', '右侧大纲', () => toggleRightOutline());
  syncWidthSlider();
}

export function registerActionDockCommands() {
  cmd('actionDock', '显示/隐藏快捷动作', '', () => {
    const v = view(); v.actionDock = !v.actionDock; lsSet(ACTION_KEY + '-visible', v.actionDock ? '1' : '0'); syncViewButtons();
  });
}

export function initActionDock() {
  buildStatusControls();
  buildActionDock();
}

export function bootstrapActionDock() {
  registerActionDockCommands();
  initActionDock();
}
