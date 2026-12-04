// 合并 Unit（c8）与 Browser（Istanbul）覆盖，输出统一 summary + lcov。
//
// 注意：c8 的 V8 覆盖和 Istanbul 的语句覆盖不是同一张 statementMap，
// 直接把两份原始数据丢进 istanbul-lib-coverage 会把同一行重复计数，
// 因此合并口径按源码行做并集：unit 或 browser 任一边执行过就算覆盖。
// 这样得到的 merged 行覆盖是可信的；函数/分支按源码位置做近似并集，
// 仅用于展示，真正门禁优先使用行覆盖。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import coverageLib from 'istanbul-lib-coverage';

const { createCoverageMap } = coverageLib;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const UNIT_FILE = path.join(ROOT, 'coverage', 'unit', 'coverage-final.json');
const BROWSER_DIR = path.join(ROOT, '.devin', 'coverage');
const OUT_DIR = path.join(ROOT, 'coverage', 'merged');
const THRESHOLDS_FILE = path.join(ROOT, 'coverage-thresholds.json');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function normalizeKey(key) {
  let p = String(key).replace(/\\/g, '/');
  if (p.startsWith('file:///')) {
    try {
      p = fileURLToPath(p);
    } catch {
      // keep original
    }
  }
  if (path.isAbsolute(p)) p = path.relative(ROOT, p);
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function cloneData(data, filePath) {
  return { ...data, path: filePath };
}

function loadUnitFiles() {
  if (!fs.existsSync(UNIT_FILE)) {
    throw new Error('缺少 coverage/unit/coverage-final.json，请先运行 npm run test:coverage:unit');
  }
  const raw = JSON.parse(fs.readFileSync(UNIT_FILE, 'utf8'));
  const files = new Map();
  for (const [key, data] of Object.entries(raw)) {
    const filePath = normalizeKey(key);
    files.set(filePath, cloneData(data, filePath));
  }
  return files;
}

function loadBrowserFiles() {
  if (!fs.existsSync(BROWSER_DIR)) {
    throw new Error('缺少 .devin/coverage，请先运行 npm run test:coverage:browser');
  }
  const entries = fs.readdirSync(BROWSER_DIR)
    .filter((name) => /^browser-.+\.json$/.test(name) && name !== 'browser-summary.json')
    .sort();
  if (entries.length === 0) {
    throw new Error('.devin/coverage 中没有 browser-*.json，请先运行浏览器覆盖采集');
  }
  const map = createCoverageMap({});
  for (const name of entries) {
    const payload = JSON.parse(fs.readFileSync(path.join(BROWSER_DIR, name), 'utf8'));
    for (const [key, data] of Object.entries(payload.coverage || {})) {
      const filePath = normalizeKey(key);
      // 所有浏览器套件使用同一份 instrumented bundle，statementMap 一致，可以安全 merge。
      map.merge({ [filePath]: cloneData(data, filePath) });
    }
  }
  const files = new Map();
  for (const filePath of map.files()) {
    files.set(filePath, map.fileCoverageFor(filePath).data);
  }
  return files;
}

function coverageFor(data) {
  return createCoverageMap({ [data.path]: data }).fileCoverageFor(data.path);
}

function lineStats(data) {
  const lines = coverageFor(data).getLineCoverage();
  let total = 0;
  let covered = 0;
  for (const count of Object.values(lines)) {
    total += 1;
    if (count > 0) covered += 1;
  }
  return { total, covered, pct: total ? (covered / total) * 100 : 100 };
}

function functionStats(data) {
  const fc = coverageFor(data);
  const fnMap = fc.fnMap;
  const counts = fc.f;
  const byLine = new Map();
  for (const [id, meta] of Object.entries(fnMap)) {
    const line = meta.decl?.start?.line ?? meta.loc?.start?.line ?? meta.line ?? 0;
    byLine.set(line, (byLine.get(line) || 0) + (counts[id] || 0));
  }
  let total = 0;
  let covered = 0;
  for (const count of byLine.values()) {
    total += 1;
    if (count > 0) covered += 1;
  }
  return { total, covered, pct: total ? (covered / total) * 100 : 100 };
}

function branchStats(data) {
  const fc = coverageFor(data);
  const branchMap = fc.branchMap;
  const counts = fc.b;
  const byPosition = new Map();
  for (const [id, meta] of Object.entries(branchMap)) {
    const line = meta.loc?.start?.line ?? meta.line ?? 0;
    const type = meta.type || 'branch';
    const locations = meta.locations?.length || 1;
    for (let index = 0; index < locations; index++) {
      const key = `${line}:${type}:${index}`;
      byPosition.set(key, (byPosition.get(key) || 0) + (counts[id]?.[index] || 0));
    }
  }
  let total = 0;
  let covered = 0;
  for (const count of byPosition.values()) {
    total += 1;
    if (count > 0) covered += 1;
  }
  return { total, covered, pct: total ? (covered / total) * 100 : 100 };
}

function summarizeFiles(files) {
  const summary = {
    lines: { total: 0, covered: 0 },
    functions: { total: 0, covered: 0 },
    branches: { total: 0, covered: 0 },
    files: {},
  };
  for (const [filePath, data] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const lines = lineStats(data);
    const functions = functionStats(data);
    const branches = branchStats(data);
    summary.lines.total += lines.total;
    summary.lines.covered += lines.covered;
    summary.functions.total += functions.total;
    summary.functions.covered += functions.covered;
    summary.branches.total += branches.total;
    summary.branches.covered += branches.covered;
    summary.files[filePath] = { lines, functions, branches };
  }
  for (const metric of ['lines', 'functions', 'branches']) {
    const item = summary[metric];
    item.pct = item.total ? (item.covered / item.total) * 100 : 100;
  }
  return summary;
}

function mergeLineMaps(unitData, browserData) {
  const merged = new Map();
  for (const data of [unitData, browserData].filter(Boolean)) {
    for (const [line, count] of Object.entries(coverageFor(data).getLineCoverage())) {
      merged.set(Number(line), Math.max(merged.get(Number(line)) || 0, count));
    }
  }
  return merged;
}

function mergeFunctions(unitData, browserData) {
  const byLine = new Map();
  for (const data of [unitData, browserData].filter(Boolean)) {
    const fc = coverageFor(data);
    for (const [id, meta] of Object.entries(fc.fnMap)) {
      const line = meta.decl?.start?.line ?? meta.loc?.start?.line ?? meta.line ?? 0;
      byLine.set(line, Math.max(byLine.get(line) || 0, fc.f[id] || 0));
    }
  }
  return byLine;
}

function mergeBranches(unitData, browserData) {
  const byPosition = new Map();
  for (const data of [unitData, browserData].filter(Boolean)) {
    const fc = coverageFor(data);
    for (const [id, meta] of Object.entries(fc.branchMap)) {
      const line = meta.loc?.start?.line ?? meta.line ?? 0;
      const type = meta.type || 'branch';
      const locations = meta.locations?.length || 1;
      for (let index = 0; index < locations; index++) {
        const key = `${line}:${type}:${index}`;
        byPosition.set(key, Math.max(byPosition.get(key) || 0, fc.b?.[id]?.[index] || 0));
      }
    }
  }
  return byPosition;
}

function makeMetric(covered, total) {
  return { total, covered, pct: total ? (covered / total) * 100 : 100 };
}

function mergeFiles(unitFiles, browserFiles) {
  const allPaths = [...new Set([...unitFiles.keys(), ...browserFiles.keys()])].sort();
  const files = {};
  const total = { lines: [0, 0], functions: [0, 0], branches: [0, 0] };
  for (const filePath of allPaths) {
    const unitData = unitFiles.get(filePath);
    const browserData = browserFiles.get(filePath);
    const lines = mergeLineMaps(unitData, browserData);
    const functions = mergeFunctions(unitData, browserData);
    const branches = mergeBranches(unitData, browserData);
    const lineCovered = [...lines.values()].filter((count) => count > 0).length;
    const fnCovered = [...functions.values()].filter((count) => count > 0).length;
    const brCovered = [...branches.values()].filter((count) => count > 0).length;
    files[filePath] = {
      lines: makeMetric(lineCovered, lines.size),
      functions: makeMetric(fnCovered, functions.size),
      branches: makeMetric(brCovered, branches.size),
    };
    total.lines[0] += lineCovered;
    total.lines[1] += lines.size;
    total.functions[0] += fnCovered;
    total.functions[1] += functions.size;
    total.branches[0] += brCovered;
    total.branches[1] += branches.size;
  }
  return {
    lines: makeMetric(total.lines[0], total.lines[1]),
    functions: makeMetric(total.functions[0], total.functions[1]),
    branches: makeMetric(total.branches[0], total.branches[1]),
    files,
  };
}

function formatPct(value) {
  return `${Number(value).toFixed(2)}%`;
}

function writeLcov(mergedFiles) {
  const lines = [];
  for (const [filePath, data] of Object.entries(mergedFiles.files)) {
    lines.push('TN:');
    lines.push(`SF:${filePath}`);
    // mergedFiles 只保留统计值；为了输出 DA，重新从源数据生成。
    const unitData = mergedFiles._unitFiles?.get(filePath);
    const browserData = mergedFiles._browserFiles?.get(filePath);
    const sourceLines = mergeLineMaps(unitData, browserData);
    for (const [line, count] of [...sourceLines.entries()].sort(([a], [b]) => a - b)) {
      lines.push(`DA:${line},${count > 0 ? 1 : 0}`);
    }
    lines.push(`LF:${data.lines.total}`);
    lines.push(`LH:${data.lines.covered}`);
    lines.push('end_of_record');
  }
  fs.writeFileSync(path.join(OUT_DIR, 'lcov.info'), `${lines.join('\n')}\n`);
}

function readThresholds() {
  const arg = process.argv.find((item) => item.startsWith('--thresholds='));
  const file = arg ? path.resolve(ROOT, arg.slice('--thresholds='.length)) : THRESHOLDS_FILE;
  if (!fs.existsSync(file)) {
    return { enforce: false };
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function checkThresholds(thresholds, unitSummary, browserSummary, merged) {
  const enforce = process.argv.includes('--enforce') || thresholds.enforce === true;
  if (!enforce) {
    console.log('[threshold] baseline 模式，未启用阻塞；使用 --enforce 或把 enforce 改为 true 启用。');
    return [];
  }
  const failures = [];
  const checks = [
    ['unit.lines', thresholds.unit?.lines, unitSummary.lines.pct],
    ['unit.branches', thresholds.unit?.branches, unitSummary.branches.pct],
    ['unit.functions', thresholds.unit?.functions, unitSummary.functions.pct],
    ['browser.lines', thresholds.browser?.lines, browserSummary.lines.pct],
    ['browser.functions', thresholds.browser?.functions, browserSummary.functions.pct],
    ['merged.lines', thresholds.merged?.lines, merged.lines.pct],
    ['merged.functions', thresholds.merged?.functions, merged.functions.pct],
    ['merged.branches', thresholds.merged?.branches, merged.branches.pct],
  ];
  for (const [name, minimum, actual] of checks) {
    if (typeof minimum === 'number' && actual < minimum) {
      failures.push(`${name}: ${formatPct(actual)} < ${minimum}%`);
    }
  }
  for (const [filePath, minimum] of Object.entries(thresholds.modules || {})) {
    const actual = merged.files[filePath]?.lines?.pct;
    if (typeof actual !== 'number') {
      failures.push(`${filePath}: 未出现在 merged 覆盖报告中`);
    } else if (typeof minimum === 'number' && actual < minimum) {
      failures.push(`${filePath}: ${formatPct(actual)} < ${minimum}%`);
    }
  }
  return failures;
}

function main() {
  ensureDir(OUT_DIR);
  const unitFiles = loadUnitFiles();
  const browserFiles = loadBrowserFiles();
  const unitSummary = summarizeFiles(unitFiles);
  const browserSummary = summarizeFiles(browserFiles);
  const merged = mergeFiles(unitFiles, browserFiles);
  merged._unitFiles = unitFiles;
  merged._browserFiles = browserFiles;

  const summary = {
    generatedAt: new Date().toISOString(),
    unit: unitSummary,
    browser: browserSummary,
    merged: {
      lines: merged.lines,
      functions: merged.functions,
      branches: merged.branches,
      files: merged.files,
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, 'coverage-summary.json'), JSON.stringify(summary, null, 2));
  writeLcov(merged);

  console.log('覆盖率汇总');
  console.log(`  Unit    lines ${formatPct(unitSummary.lines.pct)}  functions ${formatPct(unitSummary.functions.pct)}  branches ${formatPct(unitSummary.branches.pct)}`);
  console.log(`  Browser lines ${formatPct(browserSummary.lines.pct)}  functions ${formatPct(browserSummary.functions.pct)}  branches ${formatPct(browserSummary.branches.pct)}`);
  console.log(`  Merged  lines ${formatPct(merged.lines.pct)}  functions ${formatPct(merged.functions.pct)}  branches ${formatPct(merged.branches.pct)}`);
  console.log(`  files: unit=${unitSummary.files ? Object.keys(unitSummary.files).length : 0} browser=${browserSummary.files ? Object.keys(browserSummary.files).length : 0} merged=${Object.keys(merged.files).length}`);

  const thresholds = readThresholds();
  const failures = checkThresholds(thresholds, unitSummary, browserSummary, merged);
  if (failures.length > 0) {
    console.error('[threshold] 失败:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('[threshold] 通过');
  }
}

main();
