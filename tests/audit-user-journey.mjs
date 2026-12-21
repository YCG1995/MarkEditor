/* 用户旅程断言质量审计：拦截硬编码通过、空流程和不可区分的重复标签。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'tests/user-journey.test.html');
const SPLIT_DIR = path.join(ROOT, 'tests/e2e/user-journey');
const REPORT = path.join(ROOT, '.devin/user-journey-report.json');
const splitFiles = fs.existsSync(SPLIT_DIR)
  ? fs.readdirSync(SPLIT_DIR).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(SPLIT_DIR, f))
  : [];
const src = [SRC, ...splitFiles].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const errors = [];
const warnings = [];

// 1) 不允许把 true 直接写成断言条件：ok(..., true)
src.split('\n').forEach((line, i) => {
  if (/\bok\([^;]*,\s*true\s*\)/.test(line)) errors.push(`第 ${i + 1} 行存在 ok(..., true) 硬编码通过`);
});

// 1b) 顺序矩阵不允许再用“最终内容非空”兜底，必须对照确定性期望表
src.split('\n').forEach((line, i) => {
  if (/最终内容非空/.test(line)) errors.push(`第 ${i + 1} 行顺序矩阵仍在用“最终内容非空”弱断言`);
});
const expectKeys = (src.match(/^ {6}"[^"]+→[^"]+":/gm) || []).length;
if (expectKeys < 48) errors.push(`确定性期望表仅 ${expectKeys} 组，48 组全排列未覆盖完整`);

// 2) 表格特征检查不允许用 () => true 占位
src.split('\n').forEach((line, i) => {
  if (/\[[^\]]*,\s*\(\)\s*=>\s*true\s*\]/.test(line)) errors.push(`第 ${i + 1} 行存在 () => true 空特征检查`);
});

let data = null;
if (fs.existsSync(REPORT)) {
  data = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
  const checks = Array.isArray(data.checks) ? data.checks : [];
  if (!checks.length) errors.push('报告没有任何检查项');
  if (checks.length < 1500) errors.push(`检查项仅 ${checks.length} 项，低于 1500 的回归下限`);
  if (!/^PASS\b/.test(String(data.summary || ''))) errors.push(`报告摘要不是 PASS：${data.summary}`);
  const seen = new Set();
  for (const c of checks) {
    for (const key of ['category', 'name', 'testName', 'steps', 'expected', 'actual']) {
      if (!(key in c) || c[key] == null) errors.push(`检查项缺字段 ${key}：${c.category || '?'} / ${c.name || '?'}`);
    }
    const id = `${c.category}\u0000${c.testName}\u0000${c.name}`;
    if (seen.has(id)) errors.push(`同一流程内重复检查：${c.testName} / ${c.name}`);
    seen.add(id);
  }
  const dupLabel = new Map();
  for (const c of checks) {
    const id = `${c.category}\u0000${c.name}`;
    dupLabel.set(id, (dupLabel.get(id) || 0) + 1);
  }
  const repeated = [...dupLabel.values()].filter((n) => n > 1).length;
  const flows = new Set(checks.map((c) => c.testName)).size;
  const booleanChecks = checks.filter((c) => c.actual === '条件成立').length;
  const emptyDetail = checks.filter((c) => !c.detail).length;
  console.log(`检查项 ${checks.length}，流程 ${flows}，操作域 ${new Set(checks.map((c) => c.category)).size}`);
  const booleanNoDetail = checks.filter((c) => c.actual === '条件成立' && !c.detail).length;
  const booleanAuto = checks.filter((c) => c.autoEvidence).length;
  const boolRatio = checks.length ? booleanChecks / checks.length : 0;
  console.log(`布尔断言 ${booleanChecks}（占 ${(boolRatio * 100).toFixed(1)}%，显式证据 ${booleanChecks - booleanAuto}、自动快照 ${booleanAuto}、无证据 ${booleanNoDetail}），无 detail ${emptyDetail}，跨流程同名标签 ${repeated} 组`);
  if (boolRatio > 0.45) errors.push(`布尔断言占比 ${(boolRatio * 100).toFixed(1)}% 超过 45% 上限，新增断言需带可区分数值证据`);
  if (booleanNoDetail > 0) errors.push(`仍有 ${booleanNoDetail} 项布尔断言既无显式 detail 也无自动快照`);
  if (booleanAuto > 128) errors.push(`依赖自动快照的布尔断言增至 ${booleanAuto} 项（上限 128），新增断言应写显式证据`);
  if (repeated) errors.push(`${repeated} 组标签在多个流程中同名，同一操作域内断言名必须唯一`);
} else {
  warnings.push('未找到报告，仅执行静态检查');
}

for (const w of warnings) console.warn(`WARN ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`ERROR ${e}`);
  process.exit(1);
}
console.log('断言质量审计通过');
