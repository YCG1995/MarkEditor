/* P1-C 的纯工具：代码整理与图表缩放夹取，不依赖 DOM。 */

function trimCode(raw) {
  const lines = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''));
  while (lines.length && lines[0] === '') lines.shift();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

export function formatCode(text, lang = '') {
  const raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const language = String(lang || '').trim().toLowerCase();
  if (language === 'json' || language === 'jsonc') {
    try {
      const parsed = JSON.parse(raw);
      return { text: JSON.stringify(parsed, null, 2), ok: true, kind: 'json' };
    } catch (error) {
      return { text: trimCode(raw), ok: false, kind: 'trim', error: error.message };
    }
  }
  return { text: trimCode(raw), ok: true, kind: 'trim' };
}

export function clampDiagramZoom(value, min = 0.5, max = 3) {
  const number = Number(value);
  const safe = Number.isFinite(number) ? number : 1;
  const clamped = Math.max(min, Math.min(max, safe));
  return Math.round(clamped * 4) / 4;
}
