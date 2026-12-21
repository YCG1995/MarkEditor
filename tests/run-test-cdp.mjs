/* 通用 CDP HTML 测试运行器：等待测试页 #result 出现 PASS/FAIL。
   相比 --dump-dom，可在失败/超时时读取实时阶段，并自动处理意外的原生对话框。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const EDGE = [process.env.ME_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']
  .find((p) => p && fs.existsSync(p));
const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);
const testFile = args.get('--file');
const name = args.get('--name') || 'test';
const timeoutMs = Number(args.get('--timeout') || 60000);
const suite = args.get('--suite') || '';
const caseName = args.get('--case') || '';
if (!EDGE) { console.error('未找到可用浏览器（msedge/chromium）'); process.exit(2); }
if (!testFile) { console.error('用法: node tests/run-test-cdp.mjs --file xx.test.html --name xx'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ensureDir = (d) => fs.mkdirSync(d, { recursive: true });
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}
async function waitTarget(port) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const pages = (await response.json()).filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        const page = pages.find((t) => t.url === 'about:blank') || pages[0];
        if (page) return page;
      }
    } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error('Edge 调试端口未就绪');
}
class Cdp {
  constructor(ws) {
    this.ws = ws; this.next = 1; this.pending = new Map(); this.listeners = new Map();
    ws.addEventListener('message', (event) => {
      let m; try { m = JSON.parse(event.data); } catch { return; }
      if (m.id) {
        const p = this.pending.get(m.id); if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(`${m.error.code}: ${m.error.message}`)); else p.resolve(m.result);
        return;
      }
      for (const fn of this.listeners.get(m.method) || []) { try { fn(m.params); } catch {} }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('CDP WebSocket 超时')), 10000);
      ws.addEventListener('open', () => { clearTimeout(t); resolve(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(t); reject(new Error('CDP WebSocket 连接失败')); }, { once: true });
    });
    return new Cdp(ws);
  }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  send(method, params = {}, timeout = 30000) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP ${method} 超时`)); }, timeout);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); resolve(v); },
        reject: (e) => { clearTimeout(t); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}
async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'evaluate failed');
  return r.result?.value;
}
async function main() {
  const port = await freePort();
  const profile = path.join(ROOT, '.devin', `cdp-${name}-profile`);
  fs.rmSync(profile, { recursive: true, force: true }); ensureDir(profile);
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    '--allow-file-access-from-files', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const stderr = []; proc.stderr.on('data', (b) => stderr.push(String(b)));
  let cdp;
  try {
    const target = await waitTarget(port);
    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    cdp.on('Page.javascriptDialogOpening', (p) => {
      console.log(`[dialog] ${p.type}: ${p.message || ''}`);
      cdp.send('Page.handleJavaScriptDialog', { accept: true, promptText: p.type === 'prompt' ? '' : undefined }).catch(() => {});
    });
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    let url = pathToFileURL(path.join(ROOT, 'tests', testFile)).href;
    const query = new URLSearchParams();
    if (suite) query.set('suite', suite);
    if (caseName) query.set('case', caseName);
    if (query.toString()) url += '?' + query.toString();
    await cdp.send('Page.navigate', { url });
    const deadline = Date.now() + timeoutMs;
    let last = '';
    while (Date.now() < deadline) {
      await sleep(300);
      try {
        last = await evaluate(cdp, `(() => { const e=document.querySelector('#result, #summary'); const t=e?e.textContent.trim():document.body.innerText.slice(0,200); return t||document.title; })()`);
      } catch (e) { last = `[evaluate] ${e.message}`; }
      if (/^(PASS|FAIL)\b/.test(last)) break;
    }
    console.log(last);
    const reportPath = args.get('--report');
    if (reportPath) {
      try {
        const raw = await evaluate(cdp, `(document.querySelector('#report-data')||{}).textContent||''`);
        if (raw) fs.writeFileSync(reportPath, raw, 'utf8');
      } catch (e) { console.error(`报告导出失败：${e.message}`); }
    }
    if (!/^(PASS|FAIL)\b/.test(last)) {
      console.error(`测试超时（${timeoutMs}ms），最后阶段：${last || '(empty)'}`);
      process.exitCode = 1;
    } else if (!/^PASS\b/.test(last)) process.exitCode = 1;
  } catch (e) {
    console.error(e.stack || e.message || e);
    if (stderr.length) console.error(stderr.join('').slice(-2000));
    process.exitCode = 1;
  } finally {
    try { cdp?.close(); } catch {}
    try { proc.kill(); } catch {}
  }
}
main();
