/* tests/unit/helpers/dom-stub.js — 单元测试用最小 DOM 工厂，避免全局状态串扰。 */
export function createStyleStub(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    setProperty(name, value) { map.set(name, String(value)); },
    removeProperty(name) { map.delete(name); },
    getPropertyValue(name) { return map.get(name) || ''; },
  };
}

export function createElementStub(tagName = 'DIV', options = {}) {
  const classes = new Set(options.classes || []);
  const attrs = new Map(Object.entries(options.attrs || {}));
  const el = {
    tagName: String(tagName).toUpperCase(),
    nodeType: 1,
    dataset: Object.assign({}, options.dataset || {}),
    style: options.style || createStyleStub(),
    children: [],
    childNodes: [],
    className: '',
    textContent: options.textContent || '',
    value: options.value || '',
    selectionStart: 0,
    selectionEnd: 0,
    classList: {
      contains: (c) => classes.has(c),
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      toggle: (c, force) => {
        const next = force == null ? !classes.has(c) : !!force;
        if (next) classes.add(c); else classes.delete(c);
        return next;
      },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(c) { el.childNodes.push(c); el.children.push(c); return c; },
    removeChild(c) { return c; },
    remove() {}, replaceWith() {}, after() {}, before() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
    querySelector: () => null, querySelectorAll: () => [],
    closest: () => null, contains: () => false,
    focus() {}, blur() {}, click() {}, scrollIntoView() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }),
    get innerHTML() { return options.innerHTML || ''; },
    set innerHTML(v) { options.innerHTML = String(v); },
  };
  return el;
}

export function createDocumentStub() {
  const root = createElementStub('html');
  return {
    documentElement: root,
    body: createElementStub('body'),
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: (tag) => createElementStub(tag),
    createTextNode: (t) => ({ nodeType: 3, nodeValue: String(t) }),
    createRange: () => ({
      setStart() {}, setEnd() {}, collapse() {}, selectNodeContents() {},
      getBoundingClientRect: () => ({}), cloneRange() { return this; },
    }),
  };
}