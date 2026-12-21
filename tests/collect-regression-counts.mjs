/* 回归套件实测计数采集：跑套件、从输出解析真实检查数，写入 .devin/regression-counts.json。
   报告只允许引用这里测出来的数字，禁止再手写总量。
   支持 --only id1,id2、--from report.json、--allow-ps1；--children 会按 regression-suites.json
   中声明的子套件逐一运行（run-test-cdp.mjs --suite <id>）并汇总父套件计数。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.devin/regression-counts.json');
const SUITES = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/regression-suites.json'), 'utf8'));

const argv = process.argv.slice(2);
const pick = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : null;
};
const only = (pick('--only') || '').split(',').map((s) => s.trim()).filter(Boolean);
const includePs1 = argv.includes('--allow-ps1');
const expandChildren = argv.includes('--children');
const FROM = pick('--from');

function parseCount(text, kind) {
  if (kind === 'tap') {
    const pass = text.match(/#\s*pass\s+(\d+)/);
    if (pass) return Number(pass[1]);
    return null;
  }
  const cdp = text.match(/PASS[^\n]*?(\d+)\s*\/\s*(\d+)/);
  if (cdp) return Number(cdp[2]);
  const n = (text.match(/^(?:ok\s{2,}|FAIL\s)/gm) || []).length;
  return n || null;
}

function readReportCount(reportPath) {
  if (!reportPath) return null;
  try {
    const rep = JSON.parse(fs.readFileSync(path.join(ROOT, reportPath), 'utf8').replace(/^\uFEFF/, ''));
    if (Array.isArray(rep.checks) && rep.checks.length) return rep.checks.length;
  } catch { /* 报告缺失时退回输出解析 */ }
  return null;
}

function runCommand(cmd, kind, timeoutMs = 600000, reportPath = null) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, { cwd: ROOT, shell: true, windowsHide: true });
    let out = '';
    const grab = (b) => { out += String(b); if (out.length > 200000) out = out.slice(-100000); };
    child.stdout.on('data', grab);
    child.stderr.on('data', grab);
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        cmd, status: 'failed', exitCode: null, count: null, ms: Date.now() - started,
        tail: String(err && err.message || err).slice(0, 300),
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const count = readReportCount(reportPath) ?? parseCount(out, kind);
      resolve({
        cmd,
        status: code === 0 ? 'ok' : 'failed',
        exitCode: code,
        count,
        ms: Date.now() - started,
        tail: out.trim().split('\n').slice(-3).join(' | ').slice(0, 300),
      });
    });
  });
}

function runSuite(suite) {
  const isPs1 = suite.kind === 'ps1';
  const cmd = process.platform !== 'win32' && suite.cmdPosix ? suite.cmdPosix : suite.cmd;
  if (isPs1 && process.platform !== 'win32' && !suite.cmdPosix) {
    return Promise.resolve({ id: suite.id, status: 'skipped', reason: 'PowerShell 套件需在 Windows 运行', count: null });
  }
  const timeoutMs = Number(suite.timeoutMs) || 600000;
  return runCommand(cmd, suite.kind, timeoutMs, suite.report).then((r) => ({ id: suite.id, ...r }));
}

function childCommand(suite, child) {
  const file = suite.file;
  const runner = suite.runnerName || suite.id;
  const timeout = Number(child.timeoutMs || suite.childTimeoutMs || 900000);
  return `node tests/run-test-cdp.mjs --file ${file} --name ${runner}-${child.suite} --timeout ${timeout} --suite ${child.suite}`;
}

async function runChildren(suite, results) {
  let total = 0;
  let allOk = true;
  let ms = 0;
  const children = {};
  for (const child of suite.children) {
    process.stdout.write(`  ↳ ${suite.id}/${child.suite} … `);
    const cmd = childCommand(suite, child);
    const kind = suite.kind === 'tap' ? 'cdp' : suite.kind;
    const r = await runCommand(cmd, kind, Number(child.timeoutMs || suite.childTimeoutMs || 900000));
    children[child.suite] = { id: `${suite.id}::${child.suite}`, ...r };
    if (r.count != null) total += r.count;
    if (r.status !== 'ok') allOk = false;
    ms += r.ms || 0;
    console.log(`${r.status === 'ok' ? 'ok' : 'failed'} ${r.count ?? '?'} 项  ${Math.round((r.ms || 0) / 1000)}s`);
  }
  results[suite.id] = {
    id: suite.id,
    cmd: 'children',
    status: allOk ? 'ok' : 'failed',
    exitCode: allOk ? 0 : 1,
    count: total,
    ms,
    children,
    tail: `${Object.keys(children).length} 个子套件`,
  };
}

let previous = { suites: {} };
if (fs.existsSync(OUT)) {
  try { previous = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
}
if (FROM) {
  const src = JSON.parse(fs.readFileSync(path.resolve(ROOT, FROM), 'utf8'));
  const checks = Array.isArray(src.checks) ? src.checks : [];
  console.log(`从 ${FROM} 读取 ${checks.length} 项`);
  process.exit(0);
}

const targets = SUITES.filter((s) => (only.length ? only.includes(s.id) : true));
const results = { ...(previous.suites || {}) };

for (const suite of targets) {
  if (expandChildren && Array.isArray(suite.children) && suite.children.length) {
    console.log(`▶ ${suite.name}（展开子套件）`);
    await runChildren(suite, results);
    continue;
  }
  process.stdout.write(`▶ ${suite.name} … `);
  const r = await runSuite(suite);
  results[suite.id] = r;
  const label = r.status === 'ok' ? `ok ${r.count ?? '?'} 项` : r.status === 'skipped' ? 'skipped' : `failed(exit ${r.exitCode})`;
  console.log(`${label}  ${Math.round((r.ms || 0) / 1000)}s`);
}

const payload = {
  generatedAt: new Date().toISOString(),
  gitSha: (() => {
    try {
      return fs.readFileSync(path.join(ROOT, '.git/HEAD'), 'utf8').trim().startsWith('ref')
        ? fs.readFileSync(path.join(ROOT, '.git', fs.readFileSync(path.join(ROOT, '.git/HEAD'), 'utf8').trim().replace('ref: ', '')), 'utf8').trim()
        : fs.readFileSync(path.join(ROOT, '.git/HEAD'), 'utf8').trim();
    } catch { return ''; }
  })(),
  platform: process.platform,
  suites: results,
};
fs.mkdirSync(path.join(ROOT, '.devin'), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));

const measured = Object.values(results).filter((r) => r.count != null);
const total = measured.reduce((n, r) => n + r.count, 0);
console.log(`已测 ${measured.length}/${SUITES.length} 个套件，合计 ${total} 项；未测项在报告中标记为未采集。`);