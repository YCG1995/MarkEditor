/* 版本号统一升降：8 处版本号一次改完，并提供 --check 供 CI 做漂移检查。
   用法：
     node scripts/bump-version.mjs 2.9.40   # 从 package.json 当前版本改到目标版本
     node scripts/bump-version.mjs --check  # 校验所有副本与 package.json 一致
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = path.join(ROOT, 'package.json');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const write = (rel, text) => fs.writeFileSync(path.join(ROOT, rel), text);

const TEXT_FILES = ['README.md', 'index.html', 'resources/index.html', 'src/modules/core/constants.js'];
const current = JSON.parse(read('package.json')).version;
const arg = process.argv[2];

function versionRe(v) {
  return new RegExp(v.replace(/\./g, '\\.') + '(?!\\d)', 'g');
}

if (!arg) {
  console.error('用法: node scripts/bump-version.mjs <新版本号> | --check');
  process.exit(2);
}

if (arg === '--check') {
  const problems = [];
  const lock = JSON.parse(read('package-lock.json'));
  if (lock.version !== current) problems.push(`package-lock.json version=${lock.version} ≠ ${current}`);
  if (lock.packages?.['']?.version !== current) problems.push(`package-lock.json packages[""].version=${lock.packages?.['']?.version} ≠ ${current}`);
  const core = read('src/modules/core/constants.js').match(/APP_VERSION\s*=\s*'([^']+)'/);
  if (core?.[1] !== current) problems.push(`src/modules/core/constants.js APP_VERSION=${core?.[1]} ≠ ${current}`);
  for (const rel of ['index.html', 'resources/index.html']) {
    const m = read(rel).match(/APP_VERSION\s*=\s*"([^"]+)"/);
    if (m?.[1] !== current) problems.push(`${rel} APP_VERSION=${m?.[1]} ≠ ${current}（缺少 build:web？）`);
  }
  if (!read('README.md').includes(current)) problems.push('README.md 未包含当前版本号');
  const notes = path.join(ROOT, 'docs/release-notes', `v${current}.md`);
  if (!fs.existsSync(notes)) problems.push(`缺少发布说明 docs/release-notes/v${current}.md`);
  if (problems.length) {
    for (const p of problems) console.error(`ERROR ${p}`);
    process.exit(1);
  }
  console.log(`版本一致：${current}（package.json / package-lock / core/constants.js / README / index.html / resources / 发布说明）`);
  process.exit(0);
}

const next = arg.replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(next)) {
  console.error(`版本号格式不合法：${arg}`);
  process.exit(2);
}
if (next === current) {
  console.log(`已是 ${current}，无需修改`);
  process.exit(0);
}

const re = versionRe(current);
const touched = [];
for (const rel of ['package.json', 'package-lock.json', ...TEXT_FILES]) {
  const before = read(rel);
  const after = before.replace(re, next);
  if (after !== before) {
    const hits = (before.match(re) || []).length;
    write(rel, after);
    touched.push(`${rel}(${hits})`);
  }
}

const notes = path.join(ROOT, 'docs/release-notes', `v${next}.md`);
console.log(`版本 ${current} → ${next}`);
console.log(touched.length ? `已更新：${touched.join(', ')}` : '没有文件需要更新');
console.log(fs.existsSync(notes) ? `发布说明存在：docs/release-notes/v${next}.md` : `提醒：请补 docs/release-notes/v${next}.md，否则 version:check 会失败`);