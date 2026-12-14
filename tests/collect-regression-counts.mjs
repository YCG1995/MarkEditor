/* 回归套件实测计数采集：跑套件、从输出解析真实检查数，写入 .devin/regression-counts.json。
   报告只允许引用这里测出来的数字，禁止再手写总量。 */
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

function runSuite(suite) {
  return new Promise((resolve) => {
    const started = Date.now();
    const isPs1 = suite.kind === 'ps1';
    const cmd = process.platform !== 'win32' && suite.cmdPosix ? suite.cmdPosix : suite.cmd;
    if (isPs1 && process.platform !== 'win32' && !suite.cmdPosix) {
      resolve({ id: suite.id, status: 'skipped', reason: 'PowerShell 套件需在 Windows 运行', count: null });
      return;
    }
    const child = spawn(cmd, { cwd: ROOT, shell: true, windowsHide: true });
    let out = '';
    const grab = (b) => { out += String(b); if (out.length > 200000) out = out.slice(-100000); };
    child.stdout.on('data', grab);
    child.stderr.on('data', grab);
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, 600000);
    child.on('close', (code) => {
      clearTimeout(timer);
      let count = parseCount(out, suite.kind);
      if (suite.report) {
        try {
          const rep = JSON.parse(fs.readFileSync(path.join(ROOT, suite.report), 'utf8').replace(/^\uFEFF/, ''));
          if (Array.isArray(rep.checks) && rep.checks.length) count = rep.checks.length;
        } catch { /* 报告缺失时退回输出解析 */ }
      }
      resolve({
        id: suite.id,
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