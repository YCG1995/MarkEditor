/* 插件入口运行时自检：收集运行时快照 → 纯函数校验 → 界面诊断与启动提示。 */
import { $, escapeHtml, escapeAttr, toast, warnLog } from '../core.js';
import { listPlugins } from './registry.js';
import { listMenuPlugins, listContextMenuItems } from '../menu-registry.js';
import { CmdMap, Cmds } from '../commands/registry.js';
import { checkPluginEntries } from './self-check.js';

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

export function renderPluginSelfCheck(root = document, result = null) {
  const box = $('#plugin-selfcheck', root);
  if (!box) return null;
  const res = result || runPluginSelfCheck();
  const s = res.summary;
  const state = res.ok ? 'ok' : 'issues';
  box.innerHTML = '<div class="plugin-selfcheck-head"><strong>插件入口自检</strong>' +
    '<span class="plugin-selfcheck-state ' + (res.ok ? 'ok' : 'bad') + '" data-plugin-check-state="' + state + '">' +
    (res.ok ? '通过' : '发现 ' + res.issues.length + ' 个问题') + '</span>' +
    '<button type="button" class="btn" id="plugin-selfcheck-run">重新自检</button></div>' +
    '<div class="easy-hint" data-plugin-check-summary>检查 ' + s.plugins + ' 个插件 / ' + s.menuPlugins + ' 个菜单插件 / ' + s.menuItems + ' 个菜单项 / ' + s.commands + ' 条命令</div>' +
    (res.issues.length ? '<ul class="plugin-selfcheck-list">' + res.issues.map(item =>
      '<li class="plugin-selfcheck-issue" data-code="' + escapeAttr(item.code) + '" data-severity="' + escapeAttr(item.severity) + '">' +
      escapeHtml(item.message) + '</li>').join('') + '</ul>' : '');
  const btn = box.querySelector('#plugin-selfcheck-run');
  if (btn) btn.onclick = () => {
    const next = runPluginSelfCheck();
    renderPluginSelfCheck(root, next);
    if (next.ok) { try { toast(okToastText(next), 3200); } catch (e) {} }
    else notifyIssues(next, '插件入口自检发现 ');
    return next;
  };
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
