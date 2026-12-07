/* 围栏渲染器注册表：插件按语言注册，parser 据此决定是否生成可渲染的围栏块。 */
const renderers = new Map();

function normalizeLang(lang) {
  return String(lang || '').trim().toLowerCase();
}

/**
 * @param {string} lang 围栏语言，如 markmap、wavedrom
 * @param {(code:string, block:HTMLElement, ctx:object)=>void|Promise<void>} render
 * @param {{title?:string, source?:string}} [meta]
 * @returns {() => boolean} 反注册函数
 */
export function registerFenceRenderer(lang, render, meta = {}) {
  const key = normalizeLang(lang);
  if (!key || !/^[a-z0-9_+.#-]+$/.test(key)) throw new Error('围栏语言不合法：' + lang);
  if (typeof render !== 'function') throw new Error('围栏渲染器必须是函数');
  if (renderers.has(key)) throw new Error('围栏渲染器已存在：' + key);
  renderers.set(key, {
    lang: key,
    render,
    title: String(meta.title || key),
    source: String(meta.source || 'plugin'),
  });
  let active = true;
  return () => {
    if (!active) return false;
    active = false;
    return renderers.delete(key);
  };
}

export function unregisterFenceRenderer(lang) {
  return renderers.delete(normalizeLang(lang));
}

export function getFenceRenderer(lang) {
  return renderers.get(normalizeLang(lang)) || null;
}

export function hasFenceRenderer(lang) {
  return renderers.has(normalizeLang(lang));
}

export function listFenceRenderers() {
  return Array.from(renderers.values()).map(item => ({ ...item }));
}

export function resetFenceRenderersForTest() {
  renderers.clear();
}
