/* 插件入口运行时自检：收集运行时快照 → 纯函数校验 → 界面诊断与启动提示。 */
import { $, $$, escapeHtml, escapeAttr, toast, warnLog, APP_VERSION } from '../core.js';
import { listPlugins, setPluginEnabled } from './registry.js';
import { listMenuPlugins, listContextMenuItems } from '../menu-registry.js';
import { CmdMap, Cmds } from '../commands/registry.js';
import { copyText } from '../line-type.js';
import {
  checkPluginEntries, formatPluginSelfCheck, collectEntrySnapshot, diffEntrySnapshot,
  makePluginBaseline, parsePluginBaseline, PLUGIN_BASELINE_KEY, ENTRY_KIND_LABEL,
  summarizePluginHealth, formatPluginHealthSummary, formatPluginHealthTitle, healthTransition,
} from './self-check.js';

export function buildSelfCheckInput() {
  return {
    plugins: listPlugins(),
    menuPlugins: listMenuPlugins(),
    menuItems: listContextMenuItems(),
    commandMap: CmdMap,
    commands: Cmds,
  };
}

function loadPluginBaseline() {
  try { return parsePluginBaseline(window.localStorage.getItem(PLUGIN_BASELINE_KEY)); } catch (e) { return null; }
}

function savePluginBaseline(baseline) {
  try { window.localStorage.setItem(PLUGIN_BASELINE_KEY, JSON.stringify(baseline)); return true; } catch (e) { return false; }
}

export function acceptPluginSelfCheckBaseline() {
  const input = buildSelfCheckInput();
  const baseline = makePluginBaseline(input, { version: APP_VERSION, at: new Date().toLocaleString() });
  savePluginBaseline(baseline);
  return baseline;
}

/* 结果字段：problems（原 issues）+ snapshot（当前入口键）+ drift（对比上次通过基线）。
   基线只在「通过且没有减少的入口」时自动刷新；有减少时保留旧基线并在面板持续提示，直到用户选择「以此为新基线」。 */
/* 只读快照：与 runPluginSelfCheck 同一套校验与基线对比，但不写 localStorage、不刷新基线。 */
export function peekPluginSelfCheck() {
  const input = buildSelfCheckInput();
  const res = checkPluginEntries(input);
  const entries = collectEntrySnapshot(input);
  res.snapshot = entries;
  const saved = loadPluginBaseline();
  if (saved) {
    const diff = diffEntrySnapshot(saved.entries, entries, saved.owners || null);
    res.drift = { baselineVersion: saved.version, baselineAt: saved.at, added: diff.added, removed: diff.removed };
  } else {
    res.drift = null;
  }
  res.baselineVersion = saved ? saved.version || '' : '';
  res.baselineAt = saved ? saved.at || '' : '';
  return res;
}

export function runPluginSelfCheck(opts = {}) {
  const input = buildSelfCheckInput();
  const res = checkPluginEntries(input);
  const entries = collectEntrySnapshot(input);
  res.snapshot = entries;
  const accept = !!opts.acceptBaseline;
  const saved = accept ? null : loadPluginBaseline();
  if (saved) {
    const diff = diffEntrySnapshot(saved.entries, entries, saved.owners || null);
    res.drift = { baselineVersion: saved.version, baselineAt: saved.at, added: diff.added, removed: diff.removed };
  } else {
    res.drift = null;
  }
  let effective = saved;
  if (accept || (res.ok && (!res.drift || !res.drift.removed.length))) {
    effective = makePluginBaseline(input, { version: APP_VERSION, at: new Date().toLocaleString() });
    savePluginBaseline(effective);
    if (accept) res.drift = null;
  }
  res.baselineVersion = effective ? effective.version || '' : '';
  res.baselineAt = effective ? effective.at || '' : '';
  try { renderStatusPluginHealth(res); } catch (e) {}
  return res;
}

/* 状态栏常驻小圆点：只读预览插件入口健康度，title/aria-label 给出一行提示；点击/键盘行为由 commands.js 绑定。
   同时记忆上一次摘要：状态发生变化时给圆点加 attn 类闪烁 1.6s，并在 data-health-prev / data-health-dir 记录迁移。 */
let lastHealthSummary = null;
let healthAttnTimer = 0;
export function renderStatusPluginHealth(result = null) {
  const el = $('#st-plugin-health');
  if (!el) return null;
  let res = result;
  if (!res) {
    try { res = peekPluginSelfCheck(); } catch (e) { el.hidden = true; return null; }
  }
  const h = summarizePluginHealth(res);
  const transition = healthTransition(lastHealthSummary, h);
  lastHealthSummary = h;
  const title = formatPluginHealthTitle(res);
  el.hidden = false;
  el.dataset.healthState = h.state;
  el.dataset.healthIssues = String(h.issues);
  el.dataset.healthRemoved = String(h.removed);
  el.className = 'st-btn st-plugin-health ' + h.state;
  if (transition) {
    el.dataset.healthPrev = transition.from;
    el.dataset.healthDir = transition.direction;
    el.classList.add('attn');
    if (healthAttnTimer) clearTimeout(healthAttnTimer);
    healthAttnTimer = setTimeout(() => { healthAttnTimer = 0; el.classList.remove('attn'); }, 1600);
  } else {
    delete el.dataset.healthPrev;
    delete el.dataset.healthDir;
  }
  el.setAttribute('title', title);
  el.setAttribute('aria-label', title);
  h.transition = transition;
  return h;
}

function okToastText(result) {
  const s = result.summary;
  return '插件入口自检通过：' + s.plugins + ' 个插件 / ' + s.menuPlugins + ' 个菜单插件 / ' + s.menuItems + ' 个菜单项';
}

function notifyIssues(result, prefix) {
  if (result.ok) return;
  const n = result.issues.length;
  const first = result.issues[0] && result.issues[0].message ? result.issues[0].message : '未知问题';
  try { toast((prefix || '插件入口自检发现 ') + n + ' 个问题：' + first + '（详见 偏好设置 → 插件自检）', 5000); } catch (e) {}
  try { warnLog('[plugin-selfcheck]', result.issues); } catch (e) {}
}

export function driftToastText(result) {
  const removed = result && result.drift && Array.isArray(result.drift.removed) ? result.drift.removed : [];
  const first = removed[0];
  const firstText = first ? (ENTRY_KIND_LABEL[first.kind] || first.kind) + '：' + first.id : '';
  return '插件入口自检：相比上次通过少了 ' + removed.length + ' 项（' + firstText + '）（详见 偏好设置 → 插件自检）';
}

function notifyResult(result, prefix) {
  if (!result.ok) { notifyIssues(result, prefix); return; }
  if (result.drift && result.drift.removed.length) {
    try { toast(driftToastText(result), 5000); } catch (e) {}
    try { warnLog('[plugin-selfcheck]', result.drift.removed); } catch (e) {}
    return;
  }
  try { toast(okToastText(result), 3200); } catch (e) {}
}

function copyDiagnostics(text, label) {
  return copyText(String(text == null ? '' : text)).then(() => {
    try { toast('已复制' + (label || '诊断信息'), 2400); } catch (e) {}
    return true;
  }).catch(() => {
    try { toast('复制失败，请手动选择文本', 3000); } catch (e) {}
    return false;
  });
}

function reportText(result) {
  return formatPluginSelfCheck(result, { version: APP_VERSION, at: new Date().toLocaleString() });
}

/* 问题条目上的处置动作：停用出问题的插件（停用后立即复跑自检），或复制单条诊断文本。 */
function bindIssueActions(box, root, res) {
  for (const btn of $$('[data-selfcheck-disable]', box)) {
    btn.onclick = () => {
      const pluginId = btn.dataset.selfcheckDisable;
      const ok = setPluginEnabled(pluginId, false);
      const next = runPluginSelfCheck({ acceptBaseline: true });
      renderPluginSelfCheck(root, next);
      // 设置面板里的启用复选框同步为未选中，避免和自检结果互相矛盾
      const cb = $('#settings-plugins [data-plugin-id="' + pluginId + '"] [data-plugin-enabled]', root);
      if (cb) cb.checked = false;
      try {
        toast(ok ? '已停用插件“' + pluginId + '”，自检已重新运行' : '插件“' + pluginId + '”停用失败', 3200);
      } catch (e) {}
      return next;
    };
  }
  for (const btn of $$('[data-selfcheck-copy]', box)) {
    btn.onclick = () => {
      const idx = Number(btn.dataset.selfcheckCopy);
      const item = res.issues[idx];
      if (!item) return Promise.resolve(false);
      const text = reportText({ ok: false, issues: [item], summary: res.summary });
      return copyDiagnostics(text, '该问题的诊断信息');
    };
  }
}

/* 把基线里的归属插件定位到设置面板里的卡片：滚动到可见并短暂高亮。 */
export function locatePluginCard(pluginId, root = document) {
  const id = String(pluginId || '');
  const box = $('#settings-plugins', root);
  let card = null;
  if (box && id) {
    try {
      const esc = window.CSS && typeof window.CSS.escape === 'function' ? window.CSS.escape(id) : id.replace(/["\\]/g, '\\$&');
      card = box.querySelector('.plugin-settings[data-plugin-id="' + esc + '"]');
    } catch (e) { card = null; }
  }
  if (!card) {
    try { toast('未找到插件“' + id + '”的设置卡片', 3000); } catch (e) {}
    return false;
  }
  try { if (typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
  card.classList.add('plugin-card-focus');
  try { clearTimeout(card._selfcheckFocusTimer); } catch (e) {}
  card._selfcheckFocusTimer = setTimeout(() => { try { card.classList.remove('plugin-card-focus'); } catch (e) {} }, 2200);
  return true;
}

function driftHtml(res, plugins = []) {
  const drift = res && res.drift;
  const removed = drift && Array.isArray(drift.removed) ? drift.removed : [];
  const added = drift && Array.isArray(drift.added) ? drift.added : [];
  if (!drift || (!removed.length && !added.length)) return '';
  const meta = [drift.baselineVersion ? 'v' + drift.baselineVersion : '', drift.baselineAt || '未知时间'].filter(Boolean).join(' · ');
  const registered = id => id && plugins.some(p => p && String(p.id) === String(id));
  return '<div class="plugin-selfcheck-drift" data-drift-removed="' + removed.length + '" data-drift-added="' + added.length + '">' +
    '<div class="plugin-selfcheck-drift-head">相比上次通过（' + escapeHtml(meta) + '）：' +
    (removed.length ? '少了 ' + removed.length + ' 项' : '无减少') + '，新增 ' + added.length + ' 项</div>' +
    (removed.length
      ? '<ul class="plugin-selfcheck-drift-list">' + removed.map(entry => {
          const owner = entry.owner ? String(entry.owner) : '';
          return '<li class="plugin-selfcheck-drift-item" data-code="ENTRY_MISSING_SINCE_BASELINE" data-kind="' + escapeAttr(entry.kind) +
            '" data-entry-id="' + escapeAttr(entry.id) + '"' + (owner ? ' data-owner="' + escapeAttr(owner) + '"' : '') + '>' +
            '<span class="plugin-selfcheck-drift-msg">少了' + escapeHtml(ENTRY_KIND_LABEL[entry.kind] || entry.kind) + '：' + escapeHtml(entry.id) +
            (owner ? '<span class="plugin-selfcheck-drift-owner">插件：' + escapeHtml(owner) + '</span>' : '') + '</span>' +
            (registered(owner)
              ? '<button type="button" class="plugin-selfcheck-locate" data-selfcheck-locate="' + escapeAttr(owner) + '" aria-label="定位到插件 ' + escapeAttr(owner) + ' 的设置卡片">定位插件</button>'
              : '') +
            '</li>';
        }).join('') + '</ul>' +
        '<button type="button" class="btn" id="plugin-selfcheck-accept" aria-label="以此为新基线">以此为新基线</button>'
      : '') +
    '</div>';
}

/* 顶部健康度摘要：状态 / 问题数 / 基线差异 / 最近一次通过 / 复制摘要。 */
function healthHtml(res) {
  const h = summarizePluginHealth(res);
  const tone = h.state === 'issues' ? 'bad' : h.state === 'drift' ? 'warn' : 'ok';
  return '<div class="plugin-selfcheck-health" role="group" aria-label="插件入口健康度" data-plugin-health-state="' + escapeAttr(h.state) + '" data-health-issues="' + h.issues + '" data-health-removed="' + h.removed + '" data-health-added="' + h.added + '">' +
    '<span class="psc-health-chip ' + tone + '" data-health-kpi="state">' + escapeHtml(h.badge) + '</span>' +
    '<span class="psc-health-chip" data-health-kpi="issues">问题 ' + h.issues + '</span>' +
    '<span class="psc-health-chip" data-health-kpi="removed">基线少 ' + h.removed + ' 项</span>' +
    '<span class="psc-health-chip" data-health-kpi="lastpass">最近通过：' + escapeHtml(h.lastPassText) + '</span>' +
    '<button type="button" class="btn" id="plugin-selfcheck-health-copy" aria-label="复制健康度摘要">复制摘要</button>' +
    '</div>';
}

export function renderPluginSelfCheck(root = document, result = null) {
  const box = $('#plugin-selfcheck', root);
  if (!box) return null;
  const res = result || runPluginSelfCheck();
  const s = res.summary;
  const state = res.ok ? 'ok' : 'issues';
  const plugins = listPlugins();
  const canDisable = id => {
    const plugin = plugins.find(p => p.id === id);
    return !!plugin && plugin.enabled !== false && plugin.status !== 'disabled';
  };
  box.setAttribute('tabindex', '-1');
  box.innerHTML = '<div class="plugin-selfcheck-head"><strong>插件入口自检</strong>' +
    '<span class="plugin-selfcheck-state ' + (res.ok ? 'ok' : 'bad') + '" data-plugin-check-state="' + state + '">' +
    (res.ok ? '通过' : '发现 ' + res.issues.length + ' 个问题') + '</span>' +
    '<button type="button" class="btn" id="plugin-selfcheck-copy" aria-label="复制全部诊断信息">复制全部</button>' +
    '<button type="button" class="btn" id="plugin-selfcheck-run" aria-label="重新运行插件入口自检">重新自检</button></div>' +
    healthHtml(res) +
    '<div class="easy-hint" data-plugin-check-summary>检查 ' + s.plugins + ' 个插件 / ' + s.menuPlugins + ' 个菜单插件 / ' + s.menuItems + ' 个菜单项 / ' + s.commands + ' 条命令</div>' +
    driftHtml(res, plugins) +
    (res.issues.length ? '<ul class="plugin-selfcheck-list">' + res.issues.map((item, idx) =>
      '<li class="plugin-selfcheck-issue" data-code="' + escapeAttr(item.code) + '" data-severity="' + escapeAttr(item.severity) + '">' +
      '<span class="plugin-selfcheck-msg">' + escapeHtml(item.message) + '</span>' +
      '<span class="plugin-selfcheck-actions">' +
      (item.pluginId && canDisable(item.pluginId)
        ? '<button type="button" class="psc-act" data-selfcheck-disable="' + escapeAttr(item.pluginId) + '" aria-label="停用插件 ' + escapeAttr(item.pluginId) + '">停用插件</button>'
        : '') +
      '<button type="button" class="psc-act" data-selfcheck-copy="' + idx + '" aria-label="复制该问题的诊断信息">复制</button>' +
      '</span></li>').join('') + '</ul>' : '');
  const btn = box.querySelector('#plugin-selfcheck-run');
  if (btn) btn.onclick = () => {
    const next = runPluginSelfCheck();
    renderPluginSelfCheck(root, next);
    notifyResult(next, '插件入口自检发现 ');
    return next;
  };
  for (const locateBtn of $$('[data-selfcheck-locate]', box)) {
    locateBtn.onclick = () => locatePluginCard(locateBtn.dataset.selfcheckLocate, root);
  }
  const acceptBtn = box.querySelector('#plugin-selfcheck-accept');
  if (acceptBtn) acceptBtn.onclick = () => {
    acceptPluginSelfCheckBaseline();
    const next = runPluginSelfCheck();
    renderPluginSelfCheck(root, next);
    try { toast('已更新自检基线', 2400); } catch (e) {}
    return next;
  };
  const copyAll = box.querySelector('#plugin-selfcheck-copy');
  if (copyAll) copyAll.onclick = () => copyDiagnostics(reportText(res), '全部诊断信息');
  const healthCopy = box.querySelector('#plugin-selfcheck-health-copy');
  if (healthCopy) healthCopy.onclick = () => copyDiagnostics(
    formatPluginHealthSummary(res, { version: APP_VERSION, at: new Date().toLocaleString() }),
    '健康度摘要'
  );
  bindIssueActions(box, root, res);
  return res;
}

export function openPluginSelfCheck() {
  const result = runPluginSelfCheck();
  renderPluginSelfCheck(document, result);
  notifyResult(result, '插件入口自检发现 ');
  return result;
}

export function bootstrapPluginSelfCheck() {
  const result = runPluginSelfCheck();
  renderPluginSelfCheck(document, result);
  if (!result.ok) notifyIssues(result, '插件入口自检发现 ');
  else if (result.drift && result.drift.removed.length) {
    try { warnLog('[plugin-selfcheck]', result.drift.removed); } catch (e) {}
    try { toast(driftToastText(result), 5000); } catch (e) {}
  }
  return result;
}
