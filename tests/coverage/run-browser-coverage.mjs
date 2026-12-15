// 浏览器覆盖率采集：用 Edge headless + CDP 运行核心 HTML 测试，
// 从测试页及其 iframe 读取 window.__coverage__，写入 .devin/coverage/browser-*.json。
//
// 与功能测试 runner 的区别：
// - 加载的是离线覆盖率构建 offline-markdown-editor.coverage.html；
// - 用独立 profile，不污染用户浏览器；
// - 通过 CDP 读取覆盖对象，而不是 --dump-dom 只取 HTML。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SITE = path.join(ROOT, '.devin', 'coverage-site');
const OUT_DIR = path.join(ROOT, '.devin', 'coverage');
const COVERAGE_HTML = path.join(ROOT, 'offline-markdown-editor.coverage.html');
const SUITES_FILE = path.join(HERE, 'suites.json');

const EDGE_CANDIDATES = [
  process.env.ME_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/local/bin/chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
].filter(Boolean);

const defaultSuites = [
  { name: 'mode-matrix', file: 'tests/mode-edit-matrix.test.html', selector: '#summary', timeoutMs: 300000 },
  { name: 'history', file: 'tests/history.test.html', selector: '#result', timeoutMs: 120000 },
  { name: 'user-journey', file: 'tests/user-journey.test.html', selector: '#summary', timeoutMs: 600000 },
  { name: 'ui-smoke', file: 'tests/ui-smoke.test.html', selector: '#result', timeoutMs: 60000 },
  { name: 'mobile', file: 'tests/mobile.test.html', selector: '#result', timeoutMs: 60000 },
  { name: 'docx', file: 'tests/docx.test.html', selector: '#result', timeoutMs: 90000 },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findEdge() {
  return EDGE_CANDIDATES.find((candidate) => fs.existsSync(candidate));
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

function prepareSite() {
  if (!fs.existsSync(COVERAGE_HTML)) {
    throw new Error('缺少 offline-markdown-editor.coverage.html，请先运行 npm run build:coverage');
  }
  fs.rmSync(SITE, { recursive: true, force: true });
  ensureDir(SITE);
  // 不用 fs.cpSync：当前 Node 在中文路径下递归复制会触发 STATUS_STACK_BUFFER_OVERRUN。
  copyDir(path.join(ROOT, 'tests'), path.join(SITE, 'tests'));
  // 测试页统一以 ../offline-markdown-editor.html 引用被测应用；在覆盖率站点里换成仪器化产物。
  fs.copyFileSync(COVERAGE_HTML, path.join(SITE, 'offline-markdown-editor.html'));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForTarget(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const pages = targets.filter((target) => target.type === 'page' && target.webSocketDebuggerUrl);
        const page = pages.find((target) => target.url === 'about:blank')
          || pages.find((target) => !String(target.url || '').startsWith('edge://'))
          || pages[0];
        if (page) return page;
      }
    } catch (error) {
      lastError = error;
    }
    await sleep(200);
  }
  throw new Error(`Edge 调试端口未就绪: ${lastError?.message || 'timeout'}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.id) {
        const entry = this.pending.get(message.id);
        if (!entry) return;
        this.pending.delete(message.id);
        if (message.error) entry.reject(new Error(`${message.error.code}: ${message.error.message}`));
        else entry.resolve(message.result);
        return;
      }
      for (const listener of this.listeners.get(message.method) || []) {
        try {
          listener(message.params);
        } catch {
          // 事件监听器的错误不能影响 CDP 主流程。
        }
      }
    });
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP WebSocket 连接超时')), 10000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('CDP WebSocket 连接失败'));
      }, { once: true });
    });
    return new CdpClient(ws);
  }

  on(method, listener) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(listener);
  }

  send(method, params = {}, timeoutMs = 30000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} 超时`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description
      || result.exceptionDetails.text
      || 'unknown';
    throw new Error(`页面求值失败: ${detail}`);
  }
  return result.result?.value;
}

async function waitForSummary(client, selector, timeoutMs) {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeoutMs) {
    try {
      last = await evaluate(client, `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        return el ? el.textContent.trim() : '';
      })()`);
    } catch (error) {
      last = `[evaluate] ${error.message}`;
    }
    if (/^(PASS|FAIL)\b/.test(last)) return last;
    await sleep(250);
  }
  throw new Error(`等待 ${selector} 超时，最后内容: ${last || '(empty)'}`);
}

async function collectCoverage(client) {
  const expression = `(() => {
    const out = {};
    const add = (win) => {
      try {
        const coverage = win && win.__coverage__;
        if (!coverage) return;
        for (const key of Object.keys(coverage)) {
          if (!out[key]) out[key] = coverage[key];
        }
      } catch {
        // 跨域 iframe 或已销毁窗口直接跳过。
      }
    };
    add(window);
    for (const frame of Array.from(document.querySelectorAll('iframe'))) {
      try {
        add(frame.contentWindow);
      } catch {
        // ignore
      }
    }
    return JSON.stringify(out);
  })()`;
  const text = await evaluate(client, expression);
  if (!text) return {};
  return JSON.parse(text);
}

function coverageModuleCount(coverage) {
  return Object.keys(coverage || {}).length;
}

async function collectFailures(client) {
  return evaluate(client, `(() => Array.from(document.querySelectorAll('li.fail')).map((el) => el.textContent.trim()))()`);
}

async function runSuite(suite, edge) {
  const profile = path.join(ROOT, '.devin', `coverage-profile-${suite.name}-${Date.now().toString(36)}`);
  const port = await getFreePort();
  const url = pathToFileURL(path.join(SITE, suite.file)).href;
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-sync',
    '--no-first-run',
    '--no-default-browser-check',
    '--allow-file-access-from-files',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--remote-allow-origins=*',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    '--window-size=1440,1000',
    '--force-device-scale-factor=1',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ];

  const child = spawn(edge, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
    if (stderr.length > 20000) stderr = stderr.slice(-20000);
  });

  let client;
  try {
    const target = await waitForTarget(port);
    client = await CdpClient.connect(target.webSocketDebuggerUrl);
    client.on('Page.javascriptDialogOpening', () => {
      // 与 --dump-dom 默认行为保持一致：不自动接受确认框，避免改变 dirty 分支语义。
      client.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    });
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Page.navigate', { url });
    const summary = await waitForSummary(client, suite.selector, suite.timeoutMs || 120000);
    const failures = await collectFailures(client);
    const allowedFailures = suite.allowedFailures || [];
    const unexpectedFailures = failures.filter((item) => !allowedFailures.some((allowed) => item.includes(allowed)));
    const functionalPass = summary.startsWith('PASS');
    const pass = functionalPass || (failures.length > 0 && unexpectedFailures.length === 0);
    const coverage = await collectCoverage(client);
    const moduleCount = coverageModuleCount(coverage);
    if (moduleCount === 0) {
      throw new Error('未采集到 window.__coverage__，检查是否加载了覆盖率构建');
    }
    const result = {
      suite: suite.name,
      file: suite.file,
      summary,
      functionalPass,
      pass,
      failures,
      unexpectedFailures,
      moduleCount,
      coverage,
      collectedAt: new Date().toISOString(),
    };
    ensureDir(OUT_DIR);
    fs.writeFileSync(path.join(OUT_DIR, `browser-${suite.name}.json`), JSON.stringify(result, null, 2));
    return result;
  } catch (error) {
    const result = {
      suite: suite.name,
      file: suite.file,
      summary: '',
      pass: false,
      moduleCount: 0,
      error: error.message,
      stderr: stderr.slice(-4000),
      collectedAt: new Date().toISOString(),
    };
    ensureDir(OUT_DIR);
    fs.writeFileSync(path.join(OUT_DIR, `browser-${suite.name}.json`), JSON.stringify(result, null, 2));
    return result;
  } finally {
    if (client) {
      try {
        await client.send('Browser.close', {}, 3000);
      } catch {
        // ignore
      }
      client.close();
    }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        resolve();
      }, 3000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {
      // Edge 可能仍持有 profile 文件；下次运行使用新的时间戳目录。
    }
  }
}

function parseArgs(argv) {
  const suites = [];
  let list = false;
  let keepSite = false;
  let shard = 0;
  let shards = 0;
  for (const arg of argv) {
    if (arg === '--list') list = true;
    else if (arg === '--keep-site') keepSite = true;
    else if (arg.startsWith('--suite=')) suites.push(arg.slice('--suite='.length));
    else if (arg.startsWith('--shard=')) {
      const [i, n] = arg.slice('--shard='.length).split('/').map(Number);
      shard = i; shards = n;
    }
  }
  return { suites, list, keepSite, shard, shards };
}

async function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log('用法: node tests/coverage/run-browser-coverage.mjs [--suite=名字] [--list] [--keep-site]');
    return;
  }
  const options = parseArgs(process.argv.slice(2));
  const suites = fs.existsSync(SUITES_FILE)
    ? JSON.parse(fs.readFileSync(SUITES_FILE, 'utf8'))
    : defaultSuites;
  if (options.list) {
    for (const suite of suites) console.log(`${suite.name}\t${suite.file}`);
    return;
  }
  let selected = options.suites.length
    ? suites.filter((suite) => options.suites.includes(suite.name))
    : suites;
  if (options.shards) {
    if (!(options.shard >= 1 && options.shard <= options.shards)) {
      console.error(`--shard 参数非法：${options.shard}/${options.shards}`);
      process.exit(2);
    }
    selected = selected.filter((suite) => {
      const assigned = suite.shard || ((suites.indexOf(suite) % options.shards) + 1);
      return assigned === options.shard;
    });
    console.log(`分片 ${options.shard}/${options.shards}：${selected.map((s) => s.name).join(', ') || '(空)'}`);
    if (!selected.length) {
      console.error('该分片没有分配任何套件，检查 tests/coverage/suites.json 的 shard 字段');
      process.exit(2);
    }
  }
  if (selected.length === 0) {
    console.error('没有匹配的套件；可用套件:', suites.map((suite) => suite.name).join(', '));
    process.exitCode = 2;
    return;
  }
  const edge = findEdge();
  if (!edge) {
    console.error('未找到可用浏览器（msedge/chromium）');
    process.exitCode = 2;
    return;
  }
  ensureDir(OUT_DIR);
  prepareSite();
  for (const suite of selected) {
    fs.rmSync(path.join(OUT_DIR, `browser-${suite.name}.json`), { force: true });
  }
  const results = [];
  for (const suite of selected) {
    process.stdout.write(`[coverage] ${suite.name} ... `);
    const result = await runSuite(suite, edge);
    results.push(result);
    if (result.pass) {
      const tolerated = result.failures?.length && !result.functionalPass
        ? ` (容忍仪器化性能项: ${result.failures.length})`
        : '';
      console.log(`PASS (${result.moduleCount} modules)${tolerated}`);
    } else {
      console.log(`FAIL ${result.summary || result.error || ''}`);
      for (const failure of result.unexpectedFailures || []) console.log(`  - ${failure}`);
    }
  }
  const failed = results.filter((result) => !result.pass);
  fs.writeFileSync(path.join(OUT_DIR, 'browser-summary.json'), JSON.stringify(results, null, 2));
  if (!options.keepSite) fs.rmSync(SITE, { recursive: true, force: true });
  if (failed.length > 0) {
    console.error(`[coverage] ${failed.length}/${results.length} 个套件失败`);
    process.exitCode = 1;
  } else {
    console.log(`[coverage] ${results.length} 个套件全部通过`);
  }
}

main().catch((error) => {
  console.error(`[coverage] fatal: ${error.stack || error.message}`);
  process.exitCode = 1;
});
