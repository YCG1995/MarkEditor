/* P0 文档模板：内置模板、自定义模板存储与“从模板新建”弹窗。 */
import { $, State, toast, lsGet, lsSet, escapeHtml, confirmDiscard, markDirty, updateFileStatus } from '../core.js';
import { serialize } from '../serialize.js';
import { loadMarkdown } from '../parser.js';
import { commitHistory } from '../history.js';
import { saveDraft } from '../io/drafts.js';
import { tabNew } from '../tabs.js';
import { cmd } from '../commands/registry.js';
import { ensureModal, openModal, closeModal } from '../ui/modal.js';

const TEMPLATE_KEY = 'me-p0-templates';
const TEMPLATE_MODAL_ID = 'p0-template-modal';

const BUILTIN_TEMPLATES = [
  {id:'blank',name:'空白文档',desc:'从零开始',filename:'untitled',md:''},
  {id:'meeting',name:'会议记录',desc:'主题、时间、地点、结论与待办',filename:'会议记录',md:
`# 会议记录

**主题：**

**时间：** ${new Date().toLocaleString('zh-CN',{hour12:false})}

**地点：**

## 参会人

-

## 议题

1.

## 结论

## 待办

- [ ]
`},
  {id:'spec',name:'技术方案',desc:'背景、目标、方案、风险与验收',filename:'技术方案',md:
`# 技术方案

## 背景

## 目标

## 方案

### 总体设计

### 关键流程

## 风险与取舍

## 验收标准

- [ ]
`},
  {id:'weekly',name:'工作周报',desc:'本周完成、问题与下周计划',filename:'工作周报',md:
`# 工作周报

**周期：** ${new Date().toLocaleDateString('zh-CN')}

## 本周完成

-

## 问题与风险

-

## 下周计划

- [ ]
`},
  {id:'reading',name:'读书笔记',desc:'观点、摘录与行动',filename:'读书笔记',md:
`# 读书笔记

**书名：**

**作者：**

## 核心观点

## 摘录

>

## 我的思考

## 行动清单

- [ ]
`},
];

function getSavedTemplates() {
  try { const a = JSON.parse(lsGet(TEMPLATE_KEY) || '[]'); return Array.isArray(a) ? a.filter(t => t && typeof t.md === 'string') : []; } catch (e) { return []; }
}
function setSavedTemplates(list) { try { lsSet(TEMPLATE_KEY, JSON.stringify(list.slice(0, 30))); } catch (e) {} }

function ensureTemplateModal() {
  return ensureModal({
    id: TEMPLATE_MODAL_ID,
    html: '<div class="modal p0-template-modal"><div class="modal-head">从模板新建</div><div class="modal-body"><div id="p0-template-list" class="p0-template-list"></div></div><div class="modal-foot"><button class="btn" data-p0-tpl-save>保存当前为模板</button><button class="btn" data-p0-tpl-close>取消</button></div></div>',
    onMount(m) {
      m.addEventListener('click', e => {
        if (e.target === m || e.target.closest('[data-p0-tpl-close]')) { closeModal(m); return; }
        if (e.target.closest('[data-p0-tpl-save]')) { saveCurrentTemplate(); return; }
        const del = e.target.closest('[data-p0-tpl-del]');
        if (del) { e.stopPropagation(); const list = getSavedTemplates(); list.splice(+del.dataset.p0TplDel, 1); setSavedTemplates(list); renderTemplateList(); return; }
      });
    }
  });
}

export function renderTemplateList() {
  const list = $('#p0-template-list'); if (!list) return;
  const saved = getSavedTemplates();
  const all = BUILTIN_TEMPLATES.concat(saved.map((t, i) => ({ id: 'saved-' + i, name: t.name || ('模板 ' + (i + 1)), desc: '自定义模板', filename: t.name || '模板', md: t.md, savedIndex: i })));
  list.innerHTML = '';
  all.forEach(t => {
    const card = document.createElement('div'); card.className = 'p0-tpl-card';
    card.innerHTML = '<div class="p0-tpl-name">' + escapeHtml(t.name) + '</div><div class="p0-tpl-desc">' + escapeHtml(t.desc || '') + '</div>' + (t.savedIndex != null ? '<button type="button" class="p0-tpl-del" data-p0-tpl-del="' + t.savedIndex + '" title="删除模板">×</button>' : '');
    card.addEventListener('click', e => { if (e.target.closest('[data-p0-tpl-del]')) return; applyTemplate(t); });
    list.appendChild(card);
  });
}

export function openTemplateModal() {
  ensureTemplateModal(); renderTemplateList(); openModal(TEMPLATE_MODAL_ID);
}

export function applyTemplate(tpl) {
  if (!tpl) return false;
  if (!confirmDiscard()) return false;
  tabNew();
  loadMarkdown(tpl.md || '');
  State.filename = (tpl.filename || tpl.name || 'untitled') + '.md';
  State.currentPath = ''; State.fileHandle = null; State.lastSavedMtime = 0;
  markDirty(); updateFileStatus(); commitHistory('struct'); saveDraft();
  closeModal(TEMPLATE_MODAL_ID);
  toast('已从模板新建：' + tpl.name);
  return true;
}

export function saveCurrentTemplate() {
  const name = prompt('模板名称', '我的模板'); if (name == null) return false;
  const n = name.trim(); if (!n) return false;
  const list = getSavedTemplates(); list.unshift({ name: n, md: serialize(), ts: Date.now() });
  setSavedTemplates(list); renderTemplateList(); toast('已保存模板：' + n);
  return true;
}

export function registerTemplateCommands() {
  cmd('templateNew', '从模板新建…', '', openTemplateModal);
  cmd('templateSave', '保存当前文档为模板…', '', saveCurrentTemplate);
}

export function initTemplates() {
  ensureTemplateModal();
}

export function bootstrapTemplates() {
  registerTemplateCommands();
  initTemplates();
}
