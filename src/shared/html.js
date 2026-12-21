/* 共享 HTML 转义与链接安全函数：纯函数，不依赖 DOM 和业务模块。 */

export function escapeHtml(value, escapeSingleQuote = false) {
  const out = String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return escapeSingleQuote ? out.replace(/'/g, '&#39;') : out;
}

export function escapeAttr(value) {
  return escapeHtml(value, true);
}

export function unescapeHtml(value) {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

export function safeHref(url) {
  const value = String(url || '').trim();
  return /^(?:https?:|mailto:|#|\/|\.\.?\/)/i.test(value) || !/^\s*[a-z][a-z0-9+.-]*:/i.test(value)
    ? value
    : '#';
}