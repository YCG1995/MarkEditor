/* AI 助手纯函数层（v2.9.62）：服务商预设、配置归一化、请求构造、SSE 解析、提示词与错误文案。
   不内置任何 API Key：预设只含 Base URL 与建议模型名，Key 只能由用户在设置里填写并由运行时保存在本机。 */

export const AI_KEY_STORAGE = 'me-ai-key';

/* 预设：id / 名称 / OpenAI 兼容 Base URL / 建议模型 / 说明。禁止在这里放任何密钥字段。 */
export const AI_PROVIDERS = [
  { id: 'zhipu', label: '智谱 GLM（免费）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash', note: '国内直连；免费模型与额度以官网为准' },
  { id: 'openai', label: 'OpenAI 官方', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', note: '需自备 Key，按量计费；国内需可访问 api.openai.com 的网络' },
  { id: 'openrouter', label: 'OpenRouter（含免费模型）', baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/free', note: '需自备 Key；免费模型有频率限制' },
  { id: 'custom', label: '自定义（OpenAI 兼容）', baseUrl: '', model: '', note: 'Ollama 可填 http://localhost:11434/v1' },
];

export const AI_FALLBACK_PRESET = { id: 'custom', label: '自定义（OpenAI 兼容）', baseUrl: '', model: '', note: '' };

export function aiPreset(id) {
  return AI_PROVIDERS.find(p => p.id === id) || AI_FALLBACK_PRESET;
}

/* 配置归一化：未知 provider 归为 custom；baseUrl / model 留空时回退到当前预设的建议值。 */
export function normalizeAiConfig(cfg = {}) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const provider = AI_PROVIDERS.some(p => p.id === c.provider) ? c.provider : 'custom';
  const preset = aiPreset(provider);
  const baseUrl = String(c.baseUrl || '').trim() || preset.baseUrl || '';
  const model = String(c.model || '').trim() || preset.model || '';
  return { provider, baseUrl, model };
}

/* 把 Base URL 拼成 chat/completions 端点；已带 /chat/completions 的原样返回。 */
export function aiEndpoint(baseUrl) {
  const u = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (/\/chat\/completions$/i.test(u)) return u;
  return u + '/chat/completions';
}

export function maskAiKey(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  if (k.length <= 8) return '*'.repeat(k.length);
  return k.slice(0, 3) + '****' + k.slice(-4);
}

/* 构造 OpenAI 兼容的 chat/completions 请求；缺少 Key 或 Base URL 时抛出带 code 的错误。 */
export function buildAiRequest({ baseUrl, model, apiKey, messages, stream = true, maxTokens = 0 } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw Object.assign(new Error('缺少 API Key：请先在 偏好设置 → AI 助手 填入你自己的 Key'), { code: 'AI_NO_KEY' });
  const url = aiEndpoint(baseUrl);
  if (!url) throw Object.assign(new Error('缺少接口地址（Base URL）'), { code: 'AI_NO_URL' });
  const body = { model: String(model || '').trim(), messages: Array.isArray(messages) ? messages : [], stream: !!stream };
  if (maxTokens > 0) body.max_tokens = maxTokens;
  return {
    url,
    body,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    },
  };
}

function readSseBlock(block, events) {
  const dataLines = String(block || '').split('\n').map(l => l.trim()).filter(l => /^data:/.test(l)).map(l => l.slice(5).trim());
  if (!dataLines.length) return;
  const payload = dataLines.join('\n');
  if (payload === '[DONE]') { events.push({ done: true }); return; }
  let obj;
  try { obj = JSON.parse(payload); } catch (e) { return; }
  if (obj && obj.error) {
    events.push({ error: typeof obj.error === 'string' ? obj.error : (obj.error.message || JSON.stringify(obj.error)) });
    return;
  }
  const choice = obj && Array.isArray(obj.choices) ? obj.choices[0] : null;
  const delta = choice && ((choice.delta && typeof choice.delta.content === 'string' && choice.delta.content) ||
    (choice.message && typeof choice.message.content === 'string' && choice.message.content));
  if (delta) events.push({ delta });
  if (choice && choice.finish_reason) events.push({ done: true });
}

/* 增量解析 SSE：返回本批完整事件与未闭合的剩余缓冲；final=true 时把尾部残留也当一块解析。 */
export function parseSseBuffer(buffer, opts = {}) {
  const events = [];
  let text = String(buffer == null ? '' : buffer).replace(/\r\n/g, '\n');
  let idx;
  while ((idx = text.indexOf('\n\n')) >= 0) {
    const block = text.slice(0, idx);
    text = text.slice(idx + 2);
    readSseBlock(block, events);
  }
  if (opts.final && text.trim()) { readSseBlock(text, events); text = ''; }
  return { events, rest: text };
}

/* 非流式 JSON 响应（或兼容返回）里的正文提取。 */
export function extractAiContent(data) {
  if (!data || typeof data !== 'object') return '';
  const c = data.choices && data.choices[0];
  const content = c && ((c.message && c.message.content) || (c.delta && c.delta.content));
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(x => (x && x.text) || '').join('');
  return '';
}

/* 把 HTTP 错误翻译成用户能看懂的提示；附带最多 140 字响应片段方便排查。 */
export function describeAiHttpError(status, bodyText) {
  const code = Number(status) || 0;
  const snippet = String(bodyText || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const base = (code === 401 || code === 403) ? 'API Key 无效、已失效或没有权限（HTTP ' + code + '）'
    : code === 402 ? '账户余额不足（HTTP 402）'
    : code === 404 ? '接口地址或模型名不存在（HTTP 404）'
    : code === 429 ? '请求太频繁或免费额度已用完（HTTP 429），请稍后再试'
    : code >= 500 ? 'AI 服务暂时不可用（HTTP ' + code + '），请稍后再试'
    : 'AI 请求失败（HTTP ' + code + '）';
  return snippet ? base + '：' + snippet : base;
}

/* 六个内置写作动作：system 提示词只要求输出结果本身，便于直接替换选区。 */
export const AI_ACTIONS = [
  { id: 'polish', label: '润色', system: '你是一位严谨的中文写作编辑。请润色用户提供的文字：保持原意与原有 Markdown 结构，让表达更通顺、准确、简洁。只输出润色后的正文，不要解释，不要添加代码块围栏。' },
  { id: 'rewrite', label: '改写', system: '你是一位中文写作助手。请在不改变核心含义的前提下改写用户提供的文字，使表达更清晰、更有条理。只输出改写后的正文，不要解释，不要添加代码块围栏。' },
  { id: 'translate', label: '翻译', system: '你是一位专业翻译。把用户提供的文字翻译成目标语言：原文以中文为主就译成英文，否则译成中文。保持原有 Markdown 结构。只输出译文，不要解释，不要添加代码块围栏。' },
  { id: 'summarize', label: '总结摘要', system: '你是一位擅长提炼要点的编辑。请用简洁的中文总结用户提供的文字，突出关键信息，可用短列表。只输出摘要，不要解释，不要添加代码块围栏。' },
  { id: 'continue', label: '续写', system: '你是一位中文写作助手。请紧接用户提供的文字继续写 1–2 段，保持原有语气、人称与 Markdown 风格。只输出续写的部分，不要重复原文，不要解释。' },
  { id: 'custom', label: '自定义指令', system: '你是一位写作助手。请严格按照用户给出的指令修改其提供的文字。只输出修改后的结果，不要解释，不要添加代码块围栏。' },
];

export function aiAction(id) {
  return AI_ACTIONS.find(a => a.id === id) || AI_ACTIONS[0];
}

export function buildActionMessages(actionId, text, opts = {}) {
  const action = aiAction(actionId);
  const src = String(text == null ? '' : text);
  if (action.id === 'custom') {
    const instruction = String((opts && opts.instruction) || '').trim();
    if (!instruction) throw Object.assign(new Error('请填写自定义指令'), { code: 'AI_NO_INSTRUCTION' });
    return [{ role: 'system', content: action.system }, { role: 'user', content: '指令：' + instruction + '\n\n文字：\n' + src }];
  }
  return [{ role: 'system', content: action.system }, { role: 'user', content: src }];
}

/* 结果清洗：统一换行、去首尾空白；整段被代码块围栏包住时拆掉围栏。 */
export function sanitizeAiOutput(text) {
  let out = String(text == null ? '' : text).replace(/\r\n/g, '\n').trim();
  const fence = out.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  if (fence) out = fence[1].trim();
  return out;
}