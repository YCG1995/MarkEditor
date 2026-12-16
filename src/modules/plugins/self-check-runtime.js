/* 插件入口运行时自检：收集运行时快照 → 纯函数校验 → 界面诊断与启动提示。 */
import { $, $$, escapeHtml, escapeAttr, toast, warnLog, APP_VERSION } from '../core.js';
import { listPlugins, setPluginEnabled } from './registry.js';
import { listMenuPlugins, listContextMenuItems } from '../menu-registry.js';
import { CmdMap, Cmds } from '../commands/registry.js';
import { copyText } from '../line-type.js';
import { checkPluginEntries, formatPluginSelfCheck } from './self-check.js';

export function runPluginSelfCheck() {
  return checkPluginEntries({
    plugins: listPlugins(),
    menuPlugins: listMenuPlugins(),
    menuItems: listContextMenuItems(),
    commandMap: CmdMap,
    commands: Cmds,
  });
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
      const next = runPluginSelfCheck();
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
  box.innerHTML = '<div class="plugin-selfcheck-head"><strong>插件入口自检</strong>' +
    '<span class="plugin-selfcheck-state ' + (res.ok ? 'ok' : 'bad') + '" data-plugin-check-state="' + state + '">' +
    (res.ok ? '通过' : '发现 ' + res.issues.length + ' 个问题') + '</span>' +
    '<button type="button" class="btn" id="plugin-selfcheck-copy" aria-label="复制全部诊断信息">复制全部</button>' +
    '<button type="button" class="btn" id="plugin-selfcheck-run" aria-label="重新运行插件入口自检">重新自检</button></div>' +
    '<div class="easy-hint" data-plugin-check-summary>检查 ' + s.plugins + ' 个插件 / ' + s.menuPlugins + ' 个菜单插件 / ' + s.menuItems + ' 个菜单项 / ' + s.commands + ' 条命令</div>' +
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
    if (next.ok) { try { toast(okToastText(next), 3200); } catch (e) {} }
    else notifyIssues(next, '插件入口自检发现 ');
    return next;
  };
  const copyAll = box.querySelector('#plugin-selfcheck-copy');
  if (copyAll) copyAll.onclick = () => copyDiagnostics(reportText(res), '全部诊断信息');
  bindIssueActions(box, root, res);
  return res;
}

export function openPluginSelfCheck() {
  const result = runPluginSelfCheck();
  renderPluginSelfCheck(document, result);
  if (result.ok) { try { toast(okToastText(result), 3200); } catch (e) {} }
  else notifyIssues(result, '插件入口自检发现 ');
  return result;
}

export function bootstrapPluginSelfCheck() {
  const result = runPluginSelfCheck();
  renderPluginSelfCheck(document, result);
  if (!result.ok) notifyIssues(result, '插件入口自检发现 ');
  return result;
}
