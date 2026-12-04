/* 变更行覆盖率：git diff 新增/修改行 × lcov 行命中。
   用法：
     node tests/coverage/changed-coverage.mjs --base origin/main
     node tests/coverage/changed-coverage.mjs --base origin/main --enforce
   默认只告警（退出码 0）；--enforce 时低于阈值退出 1。
*/
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === '--enforce') args.set('--enforce', '1');
  else if (arg.startsWith('--')) args.set(arg, process.argv[++i]);
}
const base = args.get('--base') || 'origin/main';
const lcovFile = path.resolve(ROOT, args.get('--lcov') || 'coverage/merged/lcov.info');
const threshold = Number(args.get('--threshold') || 70);
const warnThreshold = Number(args.get('--warn-threshold') || 60);
const enforce = args.get('--enforce') === '1';

if (!fs.existsSync(lcovFile)) {
  console.error(`缺少 ${path.relative(ROOT, lcovFile)}，请先运行 npm run test:coverage`);
  process.exit(2);
}

function git(argsList) {
  return spawnSync('git', argsList, { cwd: ROOT, encoding: 'utf8', windowsHide: true });
}
let diff = git(['diff', '--unified=0', `${base}...HEAD`, '--', 'src']);
if (diff.status !== 0) {
  const mergeBase = git(['merge-base', base, 'HEAD']);
  if (mergeBase.status === 0) {
    diff = git(['diff', '--unified=0', mergeBase.stdout.trim(), 'HEAD', '--', 'src']);
  }
}
if (diff.status !== 0) {
  console.error(`git diff 失败：${(diff.stderr || '').trim()}`);
  process.exit(2);
}

const changed = new Map(); // file -> Set(line)
let current = null;
for (const line of (diff.stdout || '').split(/\r?\n/)) {
  if (line.startsWith('+++ ')) {
    const name = line.slice(4).replace(/^b\//, '').trim();
    current = name === '/dev/null' ? null : name;
    if (current && !changed.has(current)) changed.set(current, new Set());
    continue;
  }
  if (!current) continue;
  const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
  if (!match) continue;
  const start = Number(match[1]);
  const count = match[2] === undefined ? 1 : Number(match[2]);
  for (let i = 0; i < count; i++) changed.get(current).add(start + i);
}

const lcov = new Map(); // file -> line -> hits
let lcovFileCurrent = null;
for (const line of fs.readFileSync(lcovFile, 'utf8').split(/\r?\n/)) {
  if (line.startsWith('SF:')) {
    lcovFileCurrent = line.slice(3).replace(/\\/g, '/').replace(/^\.?\//, '');
    if (!lcov.has(lcovFileCurrent)) lcov.set(lcovFileCurrent, new Map());
  } else if (line.startsWith('DA:') && lcovFileCurrent) {
    const [lineNo, hits] = line.slice(3).split(',');
    lcov.get(lcovFileCurrent).set(Number(lineNo), Number(hits) || 0);
  } else if (line === 'end_of_record') {
    lcovFileCurrent = null;
  }
}

let total = 0;
let covered = 0;
const missing = [];
for (const [file, lines] of [...changed.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const hits = lcov.get(file);
  if (!hits) {
    missing.push(`${file}: 未出现在 lcov 中（${lines.size} 行变更）`);
    continue;
  }
  for (const line of [...lines].sort((a, b) => a - b)) {
    if (!hits.has(line)) continue; // 注释/空行等不可覆盖行不计入分母
    total += 1;
    if (hits.get(line) > 0) covered += 1;
    else missing.push(`${file}:${line}`);
  }
}
const pct = total ? (covered / total) * 100 : 100;
console.log(`[changed] base=${base} 变更可覆盖行 ${covered}/${total} = ${pct.toFixed(2)}%`);
if (missing.length) {
  console.log('[changed] 未覆盖：');
  for (const item of missing.slice(0, 80)) console.log(`  - ${item}`);
  if (missing.length > 80) console.log(`  ... 共 ${missing.length} 项`);
}
if (total === 0) {
  console.log('[changed] 没有可计量的变更行');
} else if (pct < warnThreshold) {
  console.warn(`[changed] 低于告警线 ${warnThreshold}%`);
} else if (pct < threshold) {
  console.warn(`[changed] 低于目标 ${threshold}%${enforce ? '（阻塞）' : '（仅告警）'}`);
  if (enforce) process.exitCode = 1;
} else {
  console.log(`[changed] 达到目标 ${threshold}%`);
}
if (enforce && total > 0 && pct < threshold) process.exitCode = 1;
