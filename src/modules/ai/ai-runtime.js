/* AI 助手运行时（v2.9.62）：设置面板读写、连接测试、流式对话与结果确认弹窗。
   纯函数（预设 / 请求 / SSE / 提示词 / 错误文案）在 ai-core.js；这里只做 DOM、fetch 与编辑器集成。
   不内置任何 API Key：Key 只来自用户输入，勾选「记住」时存 localStorage(me-ai-key)，否则仅在内存。 */
import { $, State, editor, sourceArea, toast, markDirty } from '../core.js';
import { activeBlock, isTextBlock, getCaret, rerenderBlock } from '../caret.js';
import { nodeToMd } from '../serialize.js';
import { saveDraft } from '../io/drafts.js';
import { commitHistory } from '../history.js';
import { buildTextBlock } from '../blocks.js';
import { copyText } from '../line-type.js';
import { CmdMap } from '../commands/registry.js';
import {
  AI_KEY_STORAGE, AI_PROVIDERS, aiPreset, aiAction, normalizeAiConfig, maskAiKey, buildAiRequest,
  parseSseBuffer, extractAiContent, describeAiHttpError, buildActionMessages, sanitizeAiOutput, diffTokens,
} from './ai-core.js';

let aiMemoryKey = '';
let activeRun = null;
let lastTarget = null;
let lastAction = null;
let lastOutput = '';
let aiView = 'text';

/* ---------- 本机 Key 存储（绝不内置、绝不随设置导出） ---------- */
export function loadAiKey() {
  try { const k = window.localStorage.getItem(AI_KEY_STORAGE); if (k) return k; } catch (e) {}
  return aiMemoryKey || '';
}
export function saveAiKey(key, remember) {
  const k = String(key == null ? '' : key).trim();
  aiMemoryKey = k;
  try { if (remember && k) window.localStorage.setItem(AI_KEY_STORAGE, k); else window.localStorage.removeItem(AI_KEY_STORAGE); } catch (e) {}
  return k;
}
export function clearAiKey() {
  aiMemoryKey = '';
  try { window.localStorage.removeItem(AI_KEY_STORAGE); } catch (e) {}
}

export function getAiConfig() {
  return normalizeAiConfig((State.settings && State.settings.ai) || {});
}

/* ---------- 设置面板 ---------- */
function updateAiSettingsHint() {
  const hint = $('#set-ai-hint'); if (!hint) return;
  const key = loadAiKey();
  const preset = aiPreset(getAiConfig().provider);
  const keyText = key ? ('已保存 Key：' + maskAiKey(key) + '（仅本机浏览器）') : '未配置 Key：不内置任何密钥，请填入你自己的 Key';
  hint.textContent = keyText + (preset.note ? ' · ' + preset.note : '');
}

export function renderAiSettings() {
  const sel = $('#set-ai-provider'); if (!sel) return;
  if (!sel.options.length) {
    AI_PROVIDERS.forEach(p => {
      const o = document.createElement('option'); o.value = p.id; o.textContent = p.label; sel.appendChild(o);
    });
  }
  sel.onchange = () => {
    const p = aiPreset(sel.value);
    const base = $('#set-ai-base'), model = $('#set-ai-model');
    if (base) base.value = p.baseUrl;
    if (model) model.value = p.model;
    updateAiSettingsHint();
  };
  const saved = (State.settings && State.settings.ai) || {};
  const cfg = normalizeAiConfig(saved);
  sel.value = cfg.provider;
  const baseEl = $('#set-ai-base'), modelEl = $('#set-ai-model'), keyEl = $('#set-ai-key'), rem = $('#set-ai-remember');
  if (baseEl) baseEl.value = String(saved.baseUrl || '').trim() || cfg.baseUrl;
  if (modelEl) modelEl.value = String(saved.model || '').trim() || cfg.model;
  if (keyEl) keyEl.value = '';
  let stored = false;
  try { stored = !!window.localStorage.getItem(AI_KEY_STORAGE); } catch (e) {}
  if (rem) rem.checked = stored || !loadAiKey();
  updateAiSettingsHint();
  const clearBtn = $('#set-ai-clear');
  if (clearBtn) clearBtn.onclick = () => { clearAiKey(); if (keyEl) keyEl.value = ''; updateAiSettingsHint(); toast('已清除本机保存的 AI Key'); };
  const testBtn = $('#set-ai-test');
  if (testBtn) testBtn.onclick = () => { testAiConnection(); };
}

/* 保存设置时调用：把表单里新填的 Key 落到本机存储，并按「记住 Key」勾选决定是否持久化。 */
export function commitAiSettingsForm() {
  const inp = $('#set-ai-key'), rem = $('#set-ai-remember');
  if (!inp) return;
  const typed = String(inp.value || '').trim();
  const remember = rem ? rem.checked !== false : true;
  if (typed) { saveAiKey(typed, remember); inp.value = ''; return; }
  const current = loadAiKey();
  if (!current) return;
  if (remember) { aiMemoryKey = current; try { window.localStorage.setItem(AI_KEY_STORAGE, current); } catch (e) {} }
  else { aiMemoryKey = current; try { window.localStorage.removeItem(AI_KEY_STORAGE); } catch (e) {} }
}

function aiErrorMessage(e) {
  if (e && e.friendly) return e.message || '请求失败';
  if (e && (e.code === 'AI_NO_KEY' || e.code === 'AI_NO_URL' || e.code === 'AI_NO_INSTRUCTION')) return e.message;
  const s = String((e && e.message) || e || '');
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(s)) return '无法连接到 AI 服务：请检查网络、接口地址，或该服务是否允许浏览器跨域（CORS）';
  return s || '未知错误';
}

/* 测试连接：用表单当前值发一条非流式最小请求（stream:false, max_tokens:8）。 */
export async function testAiConnection() {
  const hint = $('#set-ai-hint');
  const setHint = t => { if (hint) hint.textContent = t; };
  const provider = $('#set-ai-provider') ? $('#set-ai-provider').value : '';
  const preset = aiPreset(provider);
  const baseUrl = ($('#set-ai-base') && $('#set-ai-base').value.trim()) || preset.baseUrl || '';
  const model = ($('#set-ai-model') && $('#set-ai-model').value.trim()) || preset.model || '';
  const key = ($('#set-ai-key') && $('#set-ai-key').value.trim()) || loadAiKey();
  if (!model) { const msg = '请填写模型名'; setHint('连接失败：' + msg); toast('AI 连接失败：' + msg, 4000); return { ok: false, message: msg }; }
  try {
    const req = buildAiRequest({ baseUrl, model, apiKey: key, messages: [{ role: 'user', content: 'ping' }], stream: false, maxTokens: 8 });
    const res = await fetch(req.url, req.init);
    const text = await res.text();
    if (!res.ok) throw Object.assign(new Error(describeAiHttpError(res.status, text)), { friendly: true });
    let content = '';
    try { content = extractAiContent(JSON.parse(text)); } catch (e) {}
    const reply = content ? '（返回：' + String(content).replace(/\s+/g, ' ').slice(0, 30) + '）' : '';
    setHint('连接成功：' + model + reply);
    toast('AI 连接成功：' + model);
    return { ok: true, model };
  } catch (e) {
    const msg = aiErrorMessage(e);
    setHint('连接失败：' + msg);
    toast('AI 连接失败：' + msg, 4500);
    return { ok: false, message: msg };
  }
}

/* ---------- AI 结果确认弹窗 ---------- */
function setAiButtons({ running, hasOutput }) {
  const dis = (id, flag) => { const el = $('#' + id); if (el) el.disabled = !!flag; };
  dis('ai-stop', !running);
  dis('ai-copy', !hasOutput);
  dis('ai-replace', !hasOutput);
  dis('ai-insert', !hasOutput);
  dis('ai-view-diff', !hasOutput);
  const gen = $('#ai-generate'); if (gen) gen.disabled = !!running;
}
function setAiStatus(text, tone) {
  const el = $('#ai-status'); if (!el) return;
  el.textContent = text;
  if (tone) el.dataset.tone = tone; else delete el.dataset.tone;
}
/* ---------- 结果视图：纯文本 / 与原文逐词对比 ---------- */
function resetAiDiff() {
  const stats = $('#ai-diff-stats'); if (stats) stats.textContent = '';
  const left = $('#ai-diff-left'), right = $('#ai-diff-right');
  if (left) left.textContent = '';
  if (right) right.textContent = '';
}
function renderAiDiff() {
  const left = $('#ai-diff-left'), right = $('#ai-diff-right'), stats = $('#ai-diff-stats');
  if (!left || !right) return null;
  if (!lastOutput || !lastTarget) {
    resetAiDiff();
    if (stats) stats.textContent = '';
    return null;
  }
  const d = diffTokens(lastTarget.text, lastOutput);
  left.textContent = '';
  right.textContent = '';
  const fragL = document.createDocumentFragment(), fragR = document.createDocumentFragment();
  for (const op of d.ops) {
    const mk = (tag, text) => { const el = document.createElement(tag); el.textContent = text; return el; };
    if (op.type === 'same') { fragL.appendChild(mk('span', op.text)); fragR.appendChild(mk('span', op.text)); }
    else if (op.type === 'del') { fragL.appendChild(mk('del', op.text)); }
    else { fragR.appendChild(mk('ins', op.text)); }
  }
  if (!fragL.childNodes.length) { const e = document.createElement('span'); e.className = 'ai-diff-empty'; e.textContent = '（原文整段被改写）'; fragL.appendChild(e); }
  if (!fragR.childNodes.length) { const e = document.createElement('span'); e.className = 'ai-diff-empty'; e.textContent = '（结果为空）'; fragR.appendChild(e); }
  left.appendChild(fragL);
  right.appendChild(fragR);
  if (stats) stats.textContent = '相似度 ' + d.stats.similarity + '% · 新增 ' + d.stats.added + ' · 删除 ' + d.stats.removed + (d.truncated ? '（文本过长，按整段对比）' : '');
  return d;
}
function setAiView(view) {
  aiView = view === 'diff' ? 'diff' : 'text';
  const textBtn = $('#ai-view-text'), diffBtn = $('#ai-view-diff');
  const out = $('#ai-output'), diff = $('#ai-diff');
  const on = aiView === 'diff';
  if (textBtn) { textBtn.classList.toggle('on', !on); textBtn.setAttribute('aria-pressed', String(!on)); }
  if (diffBtn) { diffBtn.classList.toggle('on', on); diffBtn.setAttribute('aria-pressed', String(on)); }
  if (out) out.hidden = on;
  if (diff) diff.hidden = !on;
  if (on) renderAiDiff(); else resetAiDiff();
  return aiView;
}

function openAiModal(action, target) {
  const modal = $('#ai-modal'); if (!modal) return;
  lastTarget = target; lastAction = action; lastOutput = '';
  const cfg = getAiConfig();
  const title = $('#ai-modal-title'); if (title) title.textContent = 'AI 助手 · ' + action.label;
  const chip = $('#ai-modal-model'); if (chip) chip.textContent = (cfg.model || '未配置模型') + ' · ' + cfg.provider;
  const preview = $('#ai-target-preview');
  if (preview) preview.textContent = target.text.length > 240 ? target.text.slice(0, 240) + '…' : target.text;
  const out = $('#ai-output'); if (out) out.textContent = '';
  resetAiDiff();
  setAiView('text');
  setAiStatus('', '');
  const row = $('#ai-instruction-row'); if (row) row.hidden = action.id !== 'custom';
  const inp = $('#ai-instruction'); if (inp) inp.value = '';
  setAiButtons({ running: false, hasOutput: false });
  modal.classList.add('show');
  try {
    if (action.id === 'custom' && $('#ai-instruction')) $('#ai-instruction').focus();
    else if ($('#ai-output')) $('#ai-output').focus({ preventScroll: true });
  } catch (e) {}
}

export function closeAiModal() {
  const m = $('#ai-modal'); if (m) m.classList.remove('show');
  if (activeRun && activeRun.controller) { try { activeRun.controller.abort(); } catch (e) {} }
  activeRun = null;
}

async function startAiRun(messages, action) {
  const cfg = getAiConfig();
  const key = loadAiKey();
  let req;
  try { req = buildAiRequest({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey: key, messages, stream: true }); }
  catch (e) {
    const msg = aiErrorMessage(e);
    setAiStatus('生成失败：' + msg, 'bad');
    setAiButtons({ running: false, hasOutput: false });
    toast('AI 生成失败：' + msg, 4200);
    return { ok: false, message: msg };
  }
  if (activeRun && activeRun.controller) { try { activeRun.controller.abort(); } catch (e) {} }
  const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const run = { controller, action: action.id };
  activeRun = run;
  lastOutput = '';
  const outEl = $('#ai-output'); if (outEl) outEl.textContent = '';
  setAiButtons({ running: true, hasOutput: false });
  setAiStatus('正在生成…', 'busy');
  const appendOut = text => { lastOutput = text; if (outEl) outEl.textContent = text; };
  try {
    const res = await fetch(req.url, Object.assign({}, req.init, controller ? { signal: controller.signal } : {}));
    if (!res.ok) {
      let body = ''; try { body = await res.text(); } catch (e) {}
      throw Object.assign(new Error(describeAiHttpError(res.status, body)), { friendly: true });
    }
    const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
    let finalText = '';
    if (res.body && typeof res.body.getReader === 'function' && !/application\/json/i.test(ct)) {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '', full = '';
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        buf += dec.decode(step.value, { stream: true });
        const parsed = parseSseBuffer(buf); buf = parsed.rest;
        for (const ev of parsed.events) {
          if (ev.error) throw Object.assign(new Error('AI 返回错误：' + ev.error), { friendly: true });
          if (ev.delta) { full += ev.delta; appendOut(full); }
        }
      }
      buf += dec.decode();
      const tail = parseSseBuffer(buf, { final: true });
      for (const ev of tail.events) {
        if (ev.error) throw Object.assign(new Error('AI 返回错误：' + ev.error), { friendly: true });
        if (ev.delta) { full += ev.delta; appendOut(full); }
      }
      finalText = full;
    } else {
      const data = await res.json();
      finalText = extractAiContent(data);
      appendOut(finalText);
    }
    finalText = sanitizeAiOutput(finalText);
    lastOutput = finalText;
    if (outEl) outEl.textContent = finalText;
    if (!finalText) {
      setAiStatus('AI 没有返回内容', 'bad');
      setAiButtons({ running: false, hasOutput: false });
      return { ok: false, output: '' };
    }
    setAiStatus('已生成 ' + finalText.length + ' 个字符，确认后可替换选区或插入下方', 'ok');
    setAiButtons({ running: false, hasOutput: true });
    if (aiView === 'diff') renderAiDiff();
    return { ok: true, output: finalText, action: action.id };
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const partial = sanitizeAiOutput(lastOutput);
      lastOutput = partial;
      if (outEl) outEl.textContent = partial;
      setAiStatus('已停止生成', 'warn');
      setAiButtons({ running: false, hasOutput: !!partial });
      return { ok: false, aborted: true, output: partial };
    }
    const msg = aiErrorMessage(e);
    setAiStatus('生成失败：' + msg, 'bad');
    setAiButtons({ running: false, hasOutput: !!lastOutput });
    toast('AI 生成失败：' + msg, 4800);
    return { ok: false, message: msg };
  } finally {
    if (activeRun === run) activeRun = null;
  }
}

/* 取待处理文字：源码模式用选区；渲染模式同一文本块内选区；无选区时回退到光标所在纯段落。 */
function selectedEditorRange() {
  const sel = window.getSelection && window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  if (!editor.contains(r.startContainer) || !editor.contains(r.endContainer)) return null;
  return r;
}
function captureAiTarget() {
  if (State.sourceMode) {
    if (!sourceArea) { toast('请先选中要交给 AI 处理的文字'); return null; }
    const s = sourceArea.selectionStart == null ? 0 : sourceArea.selectionStart;
    const e = sourceArea.selectionEnd == null ? 0 : sourceArea.selectionEnd;
    const text = s === e ? '' : sourceArea.value.slice(s, e);
    if (!text.trim()) { toast('请先选中要交给 AI 处理的文字'); return null; }
    return { mode: 'source', start: s, end: e, text };
  }
  const range = selectedEditorRange();
  const blockOf = node => { const el = node && node.nodeType === 3 ? node.parentElement : node; return el && el.closest ? el.closest('.md-block') : null; };
  if (range) {
    const sb = blockOf(range.startContainer), eb = blockOf(range.endContainer);
    if (sb && eb && sb !== eb) { toast('请在同一段落内选择文字后再使用 AI'); return null; }
    if (sb) {
      if (!isTextBlock(sb)) { toast('AI 助手目前只支持正文文本块'); return null; }
      const src = nodeToMd(sb);
      const c = getCaret(sb);
      if (!c || c.e <= c.s) { toast('请先选中要交给 AI 处理的文字'); return null; }
      const text = src.slice(c.s, c.e);
      if (!text.trim()) { toast('请先选中要交给 AI 处理的文字'); return null; }
      return { mode: 'rendered', block: sb, src, start: c.s, end: c.e, text };
    }
  }
  const b = activeBlock();
  if (!b || !isTextBlock(b)) { toast('请先选中要交给 AI 处理的文字'); return null; }
  const src = nodeToMd(b);
  if (!src.trim()) { toast('当前段落为空'); return null; }
  const stripped = src.replace(/^\s+/, '');
  if (/^(#{1,6}\s|>|[-*+]\s|\d+\.\s|```|~~~|\|)/.test(stripped)) { toast('请先选中要交给 AI 处理的文字（当前块带列表/标题等标记）'); return null; }
  return { mode: 'rendered', block: b, src, start: 0, end: src.length, text: src, whole: true };
}

function openAiSettingsPanel() {
  try {
    if (CmdMap && CmdMap.settings && typeof CmdMap.settings.run === 'function') CmdMap.settings.run();
    else { const m = $('#settings-modal'); if (m) m.classList.add('show'); }
  } catch (e) {}
  const sec = $('#settings-ai');
  if (sec) {
    if (typeof sec.scrollIntoView === 'function') sec.scrollIntoView({ block: 'center' });
    const keyEl = $('#set-ai-key');
    if (keyEl) { try { keyEl.focus({ preventScroll: true }); } catch (e) {} }
  }
}

export async function runAiAction(actionId, opts = {}) {
  const action = aiAction(actionId);
  const cfg = getAiConfig();
  if (!loadAiKey()) { toast('请先在 偏好设置 → AI 助手 填入你自己的 API Key（不内置任何密钥）', 4800); openAiSettingsPanel(); return null; }
  if (!cfg.baseUrl || !cfg.model) { toast('请先在 偏好设置 → AI 助手 配置接口地址与模型名', 4800); openAiSettingsPanel(); return null; }
  const target = opts.target || captureAiTarget();
  if (!target) return null;
  openAiModal(action, target);
  if (action.id === 'custom') {
    setAiStatus('填写指令后点击「生成」', '');
    return { modal: true, pending: true };
  }
  let messages;
  try { messages = buildActionMessages(action.id, target.text, opts); }
  catch (e) { toast(e.message || '无法生成请求'); return null; }
  return startAiRun(messages, action);
}

/* 把结果写回编辑器：替换原选区或插入到下方；所有修改走正常 dirty/draft/history 链路。 */
export function applyAiResult(mode) {
  const output = lastOutput, target = lastTarget;
  if (!output) { toast('还没有可用的结果'); return false; }
  if (!target) { toast('原始选区已失效，请重新选择'); return false; }
  if (target.mode === 'source') {
    if (!sourceArea || !sourceArea.isConnected) { toast('原始选区已失效，请重新选择'); return false; }
    const len = sourceArea.value.length;
    const s = Math.max(0, Math.min(len, target.start));
    const e = Math.max(s, Math.min(len, target.end));
    try { sourceArea.focus(); } catch (err) {}
    if (mode === 'replace') sourceArea.setRangeText(output, s, e, 'end');
    else { const at = Math.max(s, e); sourceArea.setRangeText('\n' + output, at, at, 'end'); }
    markDirty(); saveDraft(); commitHistory('struct');
    closeAiModal();
    toast(mode === 'replace' ? '已替换选区为 AI 结果' : '已在下方插入 AI 结果');
    return true;
  }
  const block = target.block;
  if (!block || !block.isConnected) { toast('原始段落已失效，请重新选择'); return false; }
  if (mode === 'replace') {
    const src = String(target.src || '');
    const next = src.slice(0, target.start) + output + src.slice(target.end);
    rerenderBlock(block, next, target.start, target.start + output.length);
  } else {
    const parts = String(output).replace(/\r\n/g, '\n').split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    let anchor = block;
    try {
      for (const part of parts) { const nb = buildTextBlock(part); anchor.after(nb); anchor = nb; }
    } catch (err) { toast('插入失败：无法生成新段落'); return false; }
  }
  markDirty(); saveDraft(); commitHistory('struct');
  closeAiModal();
  toast(mode === 'replace' ? '已替换选区为 AI 结果' : '已在下方插入 AI 结果');
  return true;
}

/* 一次性事件绑定（main.js 启动时调用）；重复调用安全。 */
export function bindAiUi() {
  const modal = $('#ai-modal');
  if (modal && modal.dataset.bound !== '1') {
    modal.dataset.bound = '1';
    const discard = $('#ai-discard'); if (discard) discard.onclick = () => closeAiModal();
    const stop = $('#ai-stop'); if (stop) stop.onclick = () => { if (activeRun && activeRun.controller) { try { activeRun.controller.abort(); } catch (e) {} } };
    const copy = $('#ai-copy'); if (copy) copy.onclick = async () => {
      if (!lastOutput) { toast('还没有可复制的 AI 结果'); return; }
      try { await copyText(lastOutput); toast('已复制 AI 结果'); } catch (e) { toast('复制失败，请手动选择文本'); }
    };
    const textBtn = $('#ai-view-text'); if (textBtn) textBtn.onclick = () => setAiView('text');
    const diffBtn = $('#ai-view-diff'); if (diffBtn) diffBtn.onclick = () => {
      if (!lastOutput) { toast('还没有可对比的 AI 结果'); return; }
      setAiView(aiView === 'diff' ? 'text' : 'diff');
    };
    const rep = $('#ai-replace'); if (rep) rep.onclick = () => applyAiResult('replace');
    const ins = $('#ai-insert'); if (ins) ins.onclick = () => applyAiResult('insert');
    const gen = $('#ai-generate'); if (gen) gen.onclick = () => {
      if (!lastTarget) { toast('请重新选择要处理的文字'); return; }
      const inp = $('#ai-instruction');
      const instruction = inp ? inp.value : '';
      if (!String(instruction || '').trim()) { toast('请先填写自定义指令'); return; }
      let messages;
      try { messages = buildActionMessages('custom', lastTarget.text, { instruction }); }
      catch (e) { toast(e.message || '指令无效'); return; }
      startAiRun(messages, lastAction || aiAction('custom'));
    };
    modal.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); closeAiModal(); }
    });
  }
  setAiButtons({ running: false, hasOutput: false });
  renderAiSettings();
}