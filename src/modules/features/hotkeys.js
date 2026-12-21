/* P0 快捷键自定义：本地覆盖存储、冲突检测与快捷键设置弹窗。 */
import { $, toast, lsGet, lsSet, escapeHtml } from '../core.js';
import { Cmds, cmd } from '../commands/registry.js';
import { parseHot } from '../commands/keyboard.js';
import { ensureModal, openModal, closeModal } from '../ui/modal.js';

const HOTKEY_KEY = 'me-p0-hotkeys';
const HOTKEY_MODAL_ID = 'p0-hotkey-modal';

function getHotkeyOverrides() {
  try { const o = JSON.parse(lsGet(HOTKEY_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
function setHotkeyOverrides(o) { try { lsSet(HOTKEY_KEY, JSON.stringify(o)); } catch (e) {} }
function effectiveHotkey(c, o = getHotkeyOverrides()) { return Object.prototype.hasOwnProperty.call(o, c.id) ? (o[c.id] || '') : (c.hot || ''); }

export function applyHotkeyOverrides() {
  const o = getHotkeyOverrides();
  for (const c of Cmds) c._hot = parseHot(Object.prototype.hasOwnProperty.call(o, c.id) ? o[c.id] : c.hot);
}

export function setCommandHotkey(id, hot) {
  const c = Cmds.find(x => x.id === id); if (!c) return false;
  const o = getHotkeyOverrides();
  if (hot) o[id] = hot; else o[id] = '';
  setHotkeyOverrides(o); applyHotkeyOverrides();
  return true;
}

export function resetCommandHotkey(id) {
  const o = getHotkeyOverrides(); delete o[id]; setHotkeyOverrides(o); applyHotkeyOverrides();
}

function eventHot(e) {
  const mods = []; if (e.ctrlKey || e.metaKey) mods.push('Ctrl'); if (e.altKey) mods.push('Alt'); if (e.shiftKey) mods.push('Shift');
  let k = e.key;
  if (!k || ['Control', 'Alt', 'Shift', 'Meta'].includes(k)) return '';
  if (k === ' ') k = 'Space';
  else if (k.length === 1) k = k.toUpperCase();
  else if (k === 'Esc') k = 'Escape';
  return mods.concat([k]).join('+');
}

function ensureHotkeyModal() {
  return ensureModal({
    id: HOTKEY_MODAL_ID,
    html: '<div class="modal p0-hotkey-modal"><div class="modal-head">自定义快捷键</div><div class="modal-body"><div class="p0-hk-tip">点击右侧输入框后直接按组合键；Esc 取消，Backspace 清除。</div><input id="p0-hk-search" class="p0-hk-search" placeholder="搜索命令…" autocomplete="off"><div id="p0-hk-list" class="p0-hk-list"></div></div><div class="modal-foot"><button class="btn" data-p0-hk-resetall>全部恢复默认</button><button class="btn" data-p0-hk-close>关闭</button></div></div>',
    onMount(m) {
      m.addEventListener('click', e => {
        if (e.target === m || e.target.closest('[data-p0-hk-close]')) { closeModal(m); return; }
        if (e.target.closest('[data-p0-hk-resetall]')) { setHotkeyOverrides({}); applyHotkeyOverrides(); renderHotkeyList(); toast('快捷键已恢复默认'); }
      });
      $('#p0-hk-search', m).addEventListener('input', e => renderHotkeyList(e.target.value));
    }
  });
}

function renderHotkeyList(filter = '') {
  const list = $('#p0-hk-list'); if (!list) return;
  const overrides = getHotkeyOverrides();
  const effectiveHot = c => effectiveHotkey(c, overrides);
  const q = String(filter || '').trim().toLowerCase();
  const rows = Cmds.filter(c => !q || c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
  list.innerHTML = '';
  rows.forEach(c => {
    const row = document.createElement('div'); row.className = 'p0-hk-row';
    row.innerHTML = '<span class="p0-hk-name" title="' + escapeHtml(c.id) + '">' + escapeHtml(c.title) + '</span><input class="p0-hk-input" readonly value="' + escapeHtml(effectiveHot(c)) + '" placeholder="未设置"><button type="button" class="p0-hk-reset" title="恢复默认">↺</button>';
    const input = $('.p0-hk-input', row);
    input.addEventListener('keydown', e => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { input.blur(); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { setCommandHotkey(c.id, ''); input.value = ''; return; }
      const hot = eventHot(e); if (!hot) return;
      const conflict = Cmds.find(x => x.id !== c.id && effectiveHotkey(x) === hot);
      if (conflict) { toast('快捷键 ' + hot + ' 已被「' + conflict.title + '」使用，未修改'); return; }
      setCommandHotkey(c.id, hot); input.value = hot; input.classList.add('saved');
      setTimeout(() => input.classList.remove('saved'), 700);
    });
    $('.p0-hk-reset', row).addEventListener('click', () => { resetCommandHotkey(c.id); input.value = c.hot || ''; });
    list.appendChild(row);
  });
  if (!rows.length) list.innerHTML = '<div class="p0-ro-empty">没有匹配的命令</div>';
}

export function openHotkeyModal() {
  ensureHotkeyModal(); const s = $('#p0-hk-search'); if (s) s.value = ''; renderHotkeyList(); openModal(HOTKEY_MODAL_ID);
}

export function registerHotkeyCommands() {
  cmd('hotkeys', '自定义快捷键…', '', openHotkeyModal);
}

export function initHotkeys() {
  ensureHotkeyModal();
}

export function bootstrapHotkeys() {
  registerHotkeyCommands();
  initHotkeys();
}
