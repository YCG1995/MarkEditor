// 最小浏览器环境 stub：让带循环依赖的编辑器模块能在 node 中完成顶层初始化。
// 仅用于单元测试，不追求完整 DOM；真实 DOM 行为由 Edge headless E2E 覆盖。
function makeEl() {
  const el = {
    children: [], childNodes: [], classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    dataset: {}, style: {},
    tagName: 'DIV', nodeType: 1,
    setAttribute() {}, getAttribute: () => null, removeAttribute() {},
    appendChild(c) { el.childNodes.push(c); el.children.push(c); return c; },
    removeChild(c) { return c; }, remove() {}, replaceWith() {}, after() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
    querySelector: () => makeEl(), querySelectorAll: () => [],
    closest: () => null, contains: () => false, focus() {}, click() {},
    insertBefore(c) { return c; }, insertAdjacentHTML() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }),
    append() {}, prepend() {},
  };
  return el;
}

const store = new Map();
if (!globalThis.document) {
  globalThis.document = {
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    createElement: () => makeEl(),
    createTextNode: (t) => ({ nodeType: 3, nodeValue: t }),
    createDocumentFragment: () => makeEl(),
    createRange: () => ({ setStart() {}, setEnd() {}, collapse() {}, selectNodeContents() {}, getBoundingClientRect: () => ({}) }),
    createTreeWalker: () => ({ nextNode: () => null }),
    body: makeEl(),
    addEventListener() {},
  };
}
if (!globalThis.navigator) globalThis.navigator = { userAgentData: { platform: 'Windows' }, platform: 'Win32' };
if (!globalThis.window) globalThis.window = globalThis;
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() { return store.size; },
  };
}
if (!globalThis.confirm) globalThis.confirm = () => true;
if (!globalThis.alert) globalThis.alert = () => {};
if (!globalThis.matchMedia) globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(0), 0);
if (!globalThis.cancelAnimationFrame) globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
if (!globalThis.getComputedStyle) globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
if (!globalThis.indexedDB) globalThis.indexedDB = undefined;
if (!globalThis.Neutralino) globalThis.Neutralino = undefined;
if (!globalThis.MutationObserver) globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
if (!globalThis.ResizeObserver) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
if (!globalThis.IntersectionObserver) globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };

export { makeEl };
