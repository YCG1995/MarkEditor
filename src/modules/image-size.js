/* Typora 图片尺寸语法：![alt](url =300x200)、![alt](url =300x)、![alt](url =x200)。
   解析与样式生成保持纯函数，便于单元测试和序列化复用。 */

export const IMAGE_SIZE_RE = /^=(\d*)[xX](\d*)$/u;

function positive(value) {
  if (!value) return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function parseImageSizeToken(token) {
  const raw = String(token == null ? '' : token).trim();
  const m = IMAGE_SIZE_RE.exec(raw);
  if (!m) return null;
  const width = positive(m[1]);
  const height = positive(m[2]);
  if ((m[1] && width == null) || (m[2] && height == null)) return null;
  if (width == null && height == null) return null;
  return { raw, width, height };
}

export function imageSizeStyle(size) {
  if (!size) return '';
  const out = [];
  if (size.width != null) out.push('width:' + size.width + 'px');
  if (size.height != null) out.push('height:' + size.height + 'px');
  return out.join(';');
}

export function formatImageSize(size) {
  if (!size) return '';
  const w = size.width == null ? '' : String(size.width);
  const h = size.height == null ? '' : String(size.height);
  return '=' + w + 'x' + h;
}
