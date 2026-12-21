/* P1-A Markdown 检查：问题列表、单条/全部修复与定位到源码行。 */
import { $, State, sourceArea, toast, markDirty, escapeHtml } from '../core.js';
import { serialize } from '../serialize.js';
import { commitHistory } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { copyText } from '../line-type.js';
import { lintMarkdown, lintSummary, fixMarkdown, isLintFixable } from '../markdown-lint.js';
import { currentMarkdown, commitSourceOrRender } from './markdown-gateway.js';
import { cmd, CmdMap } from '../commands/registry.js';
import { ensureModal, openModal, closeModal } from '../ui/modal.js';

const LINT_MODAL_ID = 'p1-lint-modal';
let lastLintIssues = [];

function ensureLintModal() {
  return ensureModal({
    id: LINT_MODAL_ID,
    html: '<div class="modal p1-lint-modal"><div class="modal-head">Markdown 检查</div><div class="modal-body"><div id="p1-lint-summary" class="p1-lint-summary"></div><div id="p1-lint-list" class="p1-lint-list"></div></div><div class="modal-foot"><button class="btn" data-p1-lint-fixall>全部修复</button><button class="btn" data-p1-lint-refresh>重新检查</button><button class="btn" data-p1-lint-copy>复制报告</button><button class="btn" data-p1-lint-close>关闭</button></div></div>',
    onMount(mask) {
      mask.addEventListener('click', e => {
        if (e.target === mask || e.target.closest('[data-p1-lint-close]')) { closeModal(mask); return; }
        if (e.target.closest('[data-p1-lint-fixall]')) { fixLintAll(); return; }
        if (e.target.closest('[data-p1-lint-refresh]')) { renderLint(); return; }
        if (e.target.closest('[data-p1-lint-copy]')) { copyLintReport(); return; }
        const fix = e.target.closest('[data-p1-lint-fix]');
        if (fix) { fixLintIssue(+fix.dataset.p1LintFix); return; }
        const row = e.target.closest('.p1-lint-row');
        if (row) jumpToLintLine(+row.dataset.line);
      });
    }
  });
}

function renderLint() {
  ensureLintModal();
  const issues = lintMarkdown(State.sourceMode ? sourceArea.value : serialize());
  lastLintIssues = issues;
  const sum = lintSummary(issues);
  const summary = $('#p1-lint-summary');
  const fixableCount = issues.filter(isLintFixable).length;
  if (summary) {
    summary.innerHTML = issues.length
      ? '<span class="p1-lint-badge error">错误 ' + sum.error + '</span><span class="p1-lint-badge warning">警告 ' + sum.warning + '</span><span class="p1-lint-badge info">提示 ' + sum.info + '</span>' + (fixableCount ? '<span class="p1-lint-fixable">可自动修复 ' + fixableCount + ' 项</span>' : '') + '<span class="p1-lint-total">共 ' + sum.total + ' 项</span>'
      : '<span class="p1-lint-clean">✓ 没有发现问题</span>';
  }
  const fixAll = $('[data-p1-lint-fixall]', $('#p1-lint-modal'));
  if (fixAll) { fixAll.disabled = !fixableCount; fixAll.title = fixableCount ? '修复当前可安全处理的问题' : '没有可自动修复的问题'; }
  const list = $('#p1-lint-list');
  if (!list) return;
  if (!issues.length) { list.innerHTML = '<div class="p1-empty">可以放心导出或发布。</div>'; return; }
  list.innerHTML = '';
  const icon = { error: '⛔', warning: '⚠️', info: 'ℹ️' };
  issues.forEach((issue, i) => {
    const row = document.createElement('div');
    row.className = 'p1-lint-row sev-' + issue.severity;
    row.dataset.line = String(issue.line);
    row.dataset.issueIndex = String(i);
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.innerHTML = '<span class="p1-lint-ico">' + icon[issue.severity] + '</span><span class="p1-lint-main"><span class="p1-lint-msg">' + escapeHtml(issue.message) + '</span><span class="p1-lint-hint">' + escapeHtml(issue.hint || '') + '</span></span><span class="p1-lint-line">第 ' + issue.line + ' 行</span>' + (isLintFixable(issue) ? '<button type="button" class="p1-lint-fix" data-p1-lint-fix="' + i + '">修复</button>' : '');
    row.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); row.click(); } });
    list.appendChild(row);
  });
}
function currentLintSource() {
  return currentMarkdown();
}
function applyLintResult(result, label) {
  if (!result.changed) {
    toast(label === '全部' ? '没有可自动修复的问题' : '这个问题需要手动处理');
    return false;
  }
  commitSourceOrRender(result.text, { markSerializedDirty: true });
  markDirty();
  saveDraft();
  commitHistory('struct');
  renderLint();
  const remaining = result.remaining.filter(isLintFixable).length;
  toast('已修复 ' + result.fixed.length + ' 项' + (remaining ? '，仍有 ' + remaining + ' 项可修复' : ''));
  return true;
}
export function fixLintIssue(index) {
  const issue = lastLintIssues[Number(index)];
  if (!issue || !isLintFixable(issue)) return false;
  const source = currentLintSource();
  return applyLintResult(fixMarkdown(source, [issue]), '单条');
}
export function fixLintAll() {
  const source = currentLintSource();
  const fixable = lastLintIssues.filter(isLintFixable);
  if (!fixable.length) { toast('没有可自动修复的问题'); return false; }
  return applyLintResult(fixMarkdown(source, fixable), '全部');
}
export function openMarkdownLint() {
  ensureLintModal();
  renderLint();
  openModal(LINT_MODAL_ID);
}
export function refreshMarkdownLint() { renderLint(); }
function copyLintReport() {
  const lines = ['Markdown 检查报告', '文件：' + (State.filename || 'untitled'), '问题：' + lastLintIssues.length];
  lastLintIssues.forEach((issue, i) => lines.push((i + 1) + '. 第 ' + issue.line + ' 行 [' + issue.severity + '] ' + issue.message + (issue.hint ? ' —— ' + issue.hint : '')));
  copyText(lines.join('\n')).then(() => toast('检查报告已复制')).catch(() => toast('复制检查报告失败', 3000));
}
function jumpToLintLine(line) {
  closeModal(LINT_MODAL_ID);
  const go = () => {
    const lines = sourceArea.value.split('\n');
    const target = Math.max(1, Math.min(line, lines.length));
    let pos = 0;
    for (let i = 0; i < target - 1; i++) pos += lines[i].length + 1;
    sourceArea.focus();
    sourceArea.setSelectionRange(pos, pos + (lines[target - 1] || '').length);
    const lh = parseFloat(getComputedStyle(sourceArea).lineHeight) || 22;
    sourceArea.scrollTop = Math.max(0, (target - 4) * lh);
  };
  if (!State.sourceMode && CmdMap.source) {
    CmdMap.source.run();
    setTimeout(go, 80);
  } else setTimeout(go, 0);
}

export function registerLintCommands() {
  cmd('markdownLint', 'Markdown 检查…', 'Ctrl+Alt+M', openMarkdownLint);
}

export function initLint() {
  ensureLintModal();
}

export function bootstrapLint() {
  registerLintCommands();
  initLint();
}
