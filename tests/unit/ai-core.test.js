import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AI_KEY_STORAGE, AI_PROVIDERS, AI_FALLBACK_PRESET, AI_ACTIONS, aiPreset, normalizeAiConfig, aiEndpoint,
  maskAiKey, buildAiRequest, parseSseBuffer, extractAiContent, describeAiHttpError, aiAction,
  buildActionMessages, sanitizeAiOutput,
} from '../../src/modules/ai/ai-core.js';

test('AI 预设不内置任何密钥：字段只有 id/label/baseUrl/model/note，源码无 sk- 字面量', () => {
  assert.equal(AI_KEY_STORAGE, 'me-ai-key');
  assert.ok(AI_PROVIDERS.length >= 4);
  const ids = new Set();
  for (const p of AI_PROVIDERS) {
    assert.deepEqual(Object.keys(p).sort(), ['baseUrl', 'id', 'label', 'model', 'note']);
    assert.ok(!('apiKey' in p) && !('key' in p) && !('token' in p) && !('secret' in p));
    assert.ok(!/sk-[A-Za-z0-9]/.test(JSON.stringify(p)));
    assert.ok(!ids.has(p.id)); ids.add(p.id);
  }
  assert.deepEqual(AI_PROVIDERS.map(p => p.id), ['zhipu', 'openai', 'openrouter', 'custom']);
  assert.equal(AI_PROVIDERS[1].baseUrl, 'https://api.openai.com/v1');
  assert.equal(AI_PROVIDERS[0].model, 'glm-4.7-flash');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/modules/ai');
  for (const f of ['ai-core.js', 'ai-runtime.js']) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/\bsk-[A-Za-z0-9]/.test(src), f + ' 不应包含 sk- 字面量');
  }
});

test('aiPreset：已知预设返回自身，未知/空值回退到 custom', () => {
  assert.equal(aiPreset('openai').baseUrl, 'https://api.openai.com/v1');
  assert.equal(aiPreset('custom').id, 'custom');
  assert.equal(aiPreset('custom').baseUrl, '');
  assert.equal(aiPreset('nope'), AI_FALLBACK_PRESET);
  assert.equal(aiPreset(), AI_FALLBACK_PRESET);
});

test('normalizeAiConfig：未知 provider 归 custom，留空回退预设值，覆盖值去空白', () => {
  assert.deepEqual(normalizeAiConfig(), { provider: 'custom', baseUrl: '', model: '' });
  assert.deepEqual(normalizeAiConfig(null), { provider: 'custom', baseUrl: '', model: '' });
  assert.deepEqual(normalizeAiConfig({ provider: 'zhipu' }), { provider: 'zhipu', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash' });
  assert.deepEqual(normalizeAiConfig({ provider: 'openai', baseUrl: '  https://proxy.example/v1  ', model: '  gpt-x  ' }),
    { provider: 'openai', baseUrl: 'https://proxy.example/v1', model: 'gpt-x' });
  assert.deepEqual(normalizeAiConfig({ provider: 'ghost', baseUrl: '', model: '' }), { provider: 'custom', baseUrl: '', model: '' });
  assert.deepEqual(normalizeAiConfig({ provider: 'custom', baseUrl: 'http://localhost:11434/v1', model: 'qwen' }),
    { provider: 'custom', baseUrl: 'http://localhost:11434/v1', model: 'qwen' });
});

test('aiEndpoint：补 /chat/completions、去尾部斜杠、已带端点原样返回、空值返回空串', () => {
  assert.equal(aiEndpoint('https://api.openai.com/v1'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(aiEndpoint('https://api.openai.com/v1/'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(aiEndpoint('https://api.openai.com/v1/chat/completions'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(aiEndpoint('  https://x.test/v1//  '), 'https://x.test/v1/chat/completions');
  assert.equal(aiEndpoint(''), '');
  assert.equal(aiEndpoint(null), '');
});

test('maskAiKey：空串、短 Key 全星号、长 Key 前 3 后 4', () => {
  assert.equal(maskAiKey(''), '');
  assert.equal(maskAiKey(null), '');
  assert.equal(maskAiKey('12345678'), '********');
  assert.equal(maskAiKey('sk-abcdef123456'), 'sk-****3456');
  assert.equal(maskAiKey('  sk-abcdef123456  '), 'sk-****3456');
});

test('buildAiRequest：构造 OpenAI 兼容请求；缺 Key / Base URL 抛带 code 的错误', () => {
  const messages = [{ role: 'user', content: 'hi' }];
  const r = buildAiRequest({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-user-own', messages });
  assert.equal(r.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(r.init.method, 'POST');
  assert.equal(r.init.headers['Content-Type'], 'application/json');
  assert.equal(r.init.headers.Authorization, 'Bearer sk-user-own');
  assert.deepEqual(r.body, { model: 'gpt-4o-mini', messages, stream: true });
  assert.deepEqual(JSON.parse(r.init.body), r.body);
  const r2 = buildAiRequest({ baseUrl: 'http://localhost:11434/v1', model: 'qwen', apiKey: 'k', messages, stream: false, maxTokens: 8 });
  assert.equal(r2.url, 'http://localhost:11434/v1/chat/completions');
  assert.deepEqual(r2.body, { model: 'qwen', messages, stream: false, max_tokens: 8 });
  assert.throws(() => buildAiRequest({ baseUrl: 'https://x', model: 'm', messages }), e => e.code === 'AI_NO_KEY' && /API Key/.test(e.message));
  assert.throws(() => buildAiRequest({ baseUrl: 'https://x', model: 'm', apiKey: '   ', messages }), e => e.code === 'AI_NO_KEY');
  assert.throws(() => buildAiRequest({ baseUrl: '', model: 'm', apiKey: 'k', messages }), e => e.code === 'AI_NO_URL');
  assert.deepEqual(buildAiRequest({ baseUrl: 'https://x/v1', apiKey: 'k' }).body, { model: '', messages: [], stream: true });
});

test('parseSseBuffer：增量分块、CRLF、多 data 行、[DONE]、finish_reason、错误对象与坏 JSON', () => {
  const chunk = [
    'data: {"choices":[{"delta":{"content":"你"}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"好"}}]}',
    '',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
    '',
  ].join('\n') + '\ndata: [DONE]\n\n';
  const p = parseSseBuffer(chunk);
  assert.deepEqual(p.events, [{ delta: '你' }, { delta: '好' }, { done: true }, { done: true }]);
  assert.equal(p.rest, '');

  const split = parseSseBuffer('data: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: {"choi');
  assert.deepEqual(split.events, [{ delta: 'a' }]);
  assert.equal(split.rest, 'data: {"choi');
  const joined = parseSseBuffer(split.rest + 'ces":[{"delta":{"content":"b"}}]}\n\n');
  assert.deepEqual(joined.events, [{ delta: 'b' }]);

  const crlf = parseSseBuffer('data: {"choices":[{"message":{"content":"M"}}]}\r\n\r\n');
  assert.deepEqual(crlf.events, [{ delta: 'M' }]);

  const multi = parseSseBuffer('data: {"choices":\ndata: [{"delta":{"content":"X"}}]}\n\n');
  assert.deepEqual(multi.events, [{ delta: 'X' }]);

  assert.deepEqual(parseSseBuffer('data: {"error":{"message":"quota"}}\n\n').events, [{ error: 'quota' }]);
  assert.deepEqual(parseSseBuffer('data: {"error":"boom"}\n\n').events, [{ error: 'boom' }]);
  assert.deepEqual(parseSseBuffer('data: {"error":{}}\n\n').events, [{ error: '{}' }]);
  assert.deepEqual(parseSseBuffer('data: {"id":1}\n\n').events, []);
  assert.deepEqual(parseSseBuffer('data: not-json\n\n').events, []);
  assert.deepEqual(parseSseBuffer('event: ping\n\n').events, []);
  assert.deepEqual(parseSseBuffer('data: {"choices":[{"delta":{"content":""}}]}\n\n').events, []);
  assert.deepEqual(parseSseBuffer(null), { events: [], rest: '' });

  const tail = parseSseBuffer('data: {"choices":[{"delta":{"content":"tail"}}]}', { final: true });
  assert.deepEqual(tail.events, [{ delta: 'tail' }]);
  assert.equal(tail.rest, '');
});

test('extractAiContent：string / 数组 content / delta / 非对象返回空串', () => {
  assert.equal(extractAiContent({ choices: [{ message: { content: 'hello' } }] }), 'hello');
  assert.equal(extractAiContent({ choices: [{ delta: { content: 'delta' } }] }), 'delta');
  assert.equal(extractAiContent({ choices: [{ message: { content: [{ text: 'a' }, null, { text: 'b' }] } }] }), 'ab');
  assert.equal(extractAiContent({ choices: [] }), '');
  assert.equal(extractAiContent({}), '');
  assert.equal(extractAiContent(null), '');
  assert.equal(extractAiContent('text'), '');
});

test('describeAiHttpError：401/403、402、404、429、5xx 与通用错误，附响应片段', () => {
  assert.match(describeAiHttpError(401, '{bad key}'), /API Key 无效/);
  assert.match(describeAiHttpError(403, ''), /没有权限/);
  assert.match(describeAiHttpError(402, ''), /余额不足/);
  assert.match(describeAiHttpError(404, ''), /接口地址或模型名不存在/);
  assert.match(describeAiHttpError(429, ''), /请求太频繁或免费额度已用完/);
  assert.match(describeAiHttpError(503, ''), /服务暂时不可用/);
  assert.match(describeAiHttpError(418, ''), /HTTP 418/);
  assert.match(describeAiHttpError(undefined, ''), /HTTP 0/);
  assert.equal(describeAiHttpError(400, '  line1\n  line2  '), 'AI 请求失败（HTTP 400）：line1 line2');
  const long = describeAiHttpError(500, 'x'.repeat(300));
  assert.ok(long.length < 180);
});

test('AI_ACTIONS：六个动作 id 唯一，aiAction 未知回退 polish', () => {
  assert.deepEqual(AI_ACTIONS.map(a => a.id), ['polish', 'rewrite', 'translate', 'summarize', 'continue', 'custom']);
  assert.equal(new Set(AI_ACTIONS.map(a => a.id)).size, 6);
  for (const a of AI_ACTIONS) { assert.ok(a.label && a.system); }
  assert.equal(aiAction('translate').id, 'translate');
  assert.equal(aiAction('nope').id, 'polish');
  assert.equal(aiAction().id, 'polish');
});

test('buildActionMessages：内置动作 system+user；自定义指令必填并拼进 user', () => {
  const m = buildActionMessages('polish', '原文');
  assert.equal(m.length, 2);
  assert.equal(m[0].role, 'system');
  assert.match(m[0].content, /润色/);
  assert.deepEqual(m[1], { role: 'user', content: '原文' });
  assert.deepEqual(buildActionMessages('translate', 'hi')[1], { role: 'user', content: 'hi' });
  const custom = buildActionMessages('custom', '原文', { instruction: '  更正式  ' });
  assert.equal(custom[0].role, 'system');
  assert.equal(custom[1].content, '指令：更正式\n\n文字：\n原文');
  assert.throws(() => buildActionMessages('custom', '原文'), e => e.code === 'AI_NO_INSTRUCTION');
  assert.throws(() => buildActionMessages('custom', '原文', { instruction: '   ' }), e => e.code === 'AI_NO_INSTRUCTION');
  assert.deepEqual(buildActionMessages('polish', null)[1], { role: 'user', content: '' });
});

test('sanitizeAiOutput：去首尾空白、统一换行、拆掉整段代码围栏', () => {
  assert.equal(sanitizeAiOutput('  hello  '), 'hello');
  assert.equal(sanitizeAiOutput('a\r\nb'), 'a\nb');
  assert.equal(sanitizeAiOutput('```\ncode\n```'), 'code');
  assert.equal(sanitizeAiOutput('```markdown\n# 标题\n```'), '# 标题');
  assert.equal(sanitizeAiOutput('前 ```x``` 后'), '前 ```x``` 后');
  assert.equal(sanitizeAiOutput(''), '');
  assert.equal(sanitizeAiOutput(null), '');
  assert.equal(sanitizeAiOutput(undefined), '');
});