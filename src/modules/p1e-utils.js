/* P1-E 文件树分类的纯函数层：Markdown / 图片 / 其他附件。 */
const MD_RE = /\.(?:md|markdown|txt)$/i;
const IMAGE_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;

export function isMarkdownName(name) {
  return MD_RE.test(String(name == null ? '' : name));
}

export function isImageName(name) {
  return IMAGE_RE.test(String(name == null ? '' : name));
}

export function workspaceFileKind(name) {
  if (isMarkdownName(name)) return 'markdown';
  if (isImageName(name)) return 'image';
  return 'asset';
}

export function workspaceFileIcon(kind) {
  if (kind === 'directory') return '▱';
  if (kind === 'image') return '▧';
  if (kind === 'asset') return '▫';
  return '·';
}
