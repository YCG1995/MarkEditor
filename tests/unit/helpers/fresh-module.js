/* tests/unit/helpers/fresh-module.js — 以独立 URL 重新加载模块，避免 ESM 缓存影响状态测试。 */
let seq = 0;

export function freshModuleUrl(moduleUrl, tag = 'fresh') {
  const url = new URL(moduleUrl instanceof URL ? moduleUrl.href : moduleUrl, import.meta.url);
  seq += 1;
  url.searchParams.set('fresh', `${tag}-${seq}`);
  return url.href;
}

export async function freshImport(moduleUrl, tag = 'fresh') {
  return import(freshModuleUrl(moduleUrl, tag));
}