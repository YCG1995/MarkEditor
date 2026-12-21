/* tests/unit/helpers/indexeddb.js — 每个测试独立数据库名与清理工具。 */
let seq = 0;

export function uniqueDbName(prefix = 'test') {
  seq += 1;
  return `me-unit-${prefix}-${process.pid}-${Date.now()}-${seq}`;
}

export function openTestDb(name, version = 1, onUpgrade) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => { if (onUpgrade) onUpgrade(req.result, req); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function deleteTestDb(name) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch (e) { resolve(); }
  });
}

/* 将模块内部硬编码的 indexedDB.open(name) 物理映射到本次测试独享的前缀库名，
   结束后关闭数据库并删除，保证各测试的 IndexedDB 状态完全隔离。 */
export function scopeIndexedDB(prefix = 'test') {
  const real = globalThis.indexedDB;
  if (!real) throw new Error('fake-indexeddb/auto 未加载');
  const mapping = new Map();
  const physical = (name) => {
    if (!mapping.has(name)) mapping.set(name, uniqueDbName(prefix));
    return mapping.get(name);
  };
  const scoped = {
    open(name, version) {
      const realName = physical(name);
      if (version == null) return real.open(realName);
      return real.open(realName, version);
    },
    deleteDatabase(name) { return real.deleteDatabase(physical(name)); },
    databases() {
      return typeof real.databases === 'function' ? real.databases() : Promise.resolve([]);
    },
    cmp(a, b) { return real.cmp(a, b); },
  };
  scoped[Symbol.toStringTag] = 'IDBFactory';
  globalThis.indexedDB = scoped;
  if (globalThis.window) globalThis.window.indexedDB = scoped;
  return {
    real,
    nameFor: physical,
    async cleanup() {
      try {
        const del = (dbName) => new Promise((resolve) => {
          try {
            const req = real.deleteDatabase(dbName);
            req.onsuccess = req.onerror = req.onblocked = () => resolve();
          } catch (e) { resolve(); }
        });
        const list = typeof real.databases === 'function' ? await real.databases() : [];
        const names = (list || []).map((item) => item.name)
          .filter((n) => String(n || '').startsWith(`me-unit-${prefix}-`));
        for (const n of new Set([...names, ...mapping.values()])) await del(n);
      } finally {
        globalThis.indexedDB = real;
        if (globalThis.window) globalThis.window.indexedDB = real;
      }
    },
  };
}