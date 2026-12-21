/* tests/helpers/fixtures.js — 浏览器测试通用 Markdown、表格、图片与文件句柄夹具。 */
(function (global) {
  'use strict';
  const NS = global.METest = global.METest || {};

  const PIXEL_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

  function tableMarkdown(headers, rows) {
    headers = headers || ['列A', '列B'];
    rows = rows || [];
    const line = (cells) => '| ' + cells.join(' | ') + ' |';
    return [line(headers), line(headers.map(() => '---'))]
      .concat(rows.map(line)).join('\n');
  }
  function imageMarkdown(alt, src) {
    return '![' + (alt || '图片') + '](' + (src || PIXEL_PNG) + ')';
  }
  function codeBlock(lang, code) {
    return '```' + (lang || '') + '\n' + (code || '') + '\n```';
  }
  const markdown = {
    basic: () => '# 标题\n\n正文段落。',
    mobile: () => '# 手机端标题\n\n' +
      '这是一段很长的正文，用来验证在 390px 宽度下会自动换行，而不是被横向裁切。' +
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 继续写一些内容。\n\n' +
      '## 二级标题\n\n- 列表一\n- 列表二\n\n' +
      codeBlock('js', 'const a = 1;') + '\n\n' +
      tableMarkdown(['列A', '列B'], [['单元格1', '单元格2']]) + '\n\n' +
      imageMarkdown('像素', PIXEL_PNG),
    table: tableMarkdown,
    image: imageMarkdown,
    code: codeBlock,
    math: (expr) => '$$\n' + (expr || 'E=mc^2') + '\n$$',
    longDoc: (blocks) => Array.from({ length: blocks || 200 }, (_, i) =>
      '## 第 ' + (i + 1) + ' 节\n\n第 ' + (i + 1) + ' 段正文内容。').join('\n\n'),
  };

  function createFileHandle(name, text, opts) {
    text = text == null ? '' : String(text);
    opts = opts || {};
    const Win = opts.win || global;
    const st = { text, lastModified: opts.lastModified || 1, removed: false };
    const handle = {
      name,
      kind: 'file',
      _state: st,
      _parentMap: opts.parentMap || null,
      async getFile() {
        return new Win.File([st.text], name, { lastModified: st.lastModified });
      },
      async createWritable() {
        return {
          async write(v) { st.text = String(v); },
          async close() { st.lastModified++; },
        };
      },
      async queryPermission() { return opts.permission || 'granted'; },
      async requestPermission() { return opts.permission || 'granted'; },
      async isSameEntry(other) { return other === handle; },
      async remove() {
        st.removed = true;
        if (handle._parentMap) handle._parentMap.delete(handle.name);
      },
    };
    return handle;
  }
  function createDirHandle(name, entries, opts) {
    entries = entries || [];
    opts = opts || {};
    const Win = opts.win || global;
    const map = new Map(entries.map((e) => [e.name, e]));
    const dir = {
      name,
      kind: 'directory',
      _map: map,
      _parentMap: opts.parentMap || null,
      async queryPermission() { return opts.permission || 'granted'; },
      async requestPermission() { return opts.permission || 'granted'; },
      async isSameEntry(other) { return other === dir; },
      async *values() { for (const e of map.values()) yield e; },
      async getFileHandle(n, o) {
        o = o || {};
        let e = map.get(n);
        if (e && e.kind === 'file') return e;
        if (e) throw new Win.DOMException('not a file', 'TypeMismatchError');
        if (o.create) {
          const f = createFileHandle(n, '', { win: Win, parentMap: map });
          map.set(n, f);
          return f;
        }
        throw new Win.DOMException('not found', 'NotFoundError');
      },
      async getDirectoryHandle(n, o) {
        o = o || {};
        let e = map.get(n);
        if (e && e.kind === 'directory') return e;
        if (e) throw new Win.DOMException('not a directory', 'TypeMismatchError');
        if (o.create) {
          const d = createDirHandle(n, [], { win: Win, parentMap: map });
          map.set(n, d);
          return d;
        }
        throw new Win.DOMException('not found', 'NotFoundError');
      },
      async remove() { if (dir._parentMap) dir._parentMap.delete(dir.name); },
    };
    for (const e of map.values()) e._parentMap = map;
    return dir;
  }

  NS.fixtures = {
    PIXEL_PNG,
    pixelPng: PIXEL_PNG,
    markdown,
    tableMarkdown,
    imageMarkdown,
    codeBlock,
    createFileHandle,
    createDirHandle,
  };
})(typeof window !== 'undefined' ? window : globalThis);