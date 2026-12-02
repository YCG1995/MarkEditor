import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const port = 9342;
const edge = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = process.argv[2] || process.cwd();
const tabCount = Math.max(2, Math.min(20, Number(process.argv[3] || 20)));
const url = 'file:///' + root.replace(/\\/g, '/').replace(/ /g, '%20') + '/offline-markdown-editor.html';
const profile = root + '/.devin/edge-cdp-memory-' + process.pid;
rmSync(profile, { recursive: true, force: true });
const child = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, url], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getPage() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const p = list.find(x => x.type === 'page');
      if (p) return p;
    } catch (e) {}
    await sleep(250);
  }
  throw new Error('no page');
}
const page = await getPage();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
function call(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, m => m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
}
await call('Runtime.enable');
await call('Performance.enable');
const expr = `(async()=>{
  const w=window;
  await new Promise(r=>setTimeout(r,800));
  if(!w.ME)return {error:'ME missing'};
  const unit='## 标题\\n\\n这是一个用于切换性能测试的段落，包含 **加粗**、\`代码\` 与 [链接](https://example.com)。\\n\\n- 列表项一\\n- 列表项二\\n\\n';
  const big=unit.repeat(Math.ceil(1024*1024/unit.length)).slice(0,1024*1024);
  w.ME.loadMarkdown(big+'\\n\\nTab 1');w.ME.markSaved();
  for(let i=2;i<=${tabCount};i++){
    w.ME.tabNew();
    w.ME.loadMarkdown(big+'\\n\\nTab '+i);w.ME.markSaved();
    const d=w.ME_TEST.DocStore.docs.find(x=>x.id===w.ME_TEST.DocStore.activeId);
    if(d)d.lastDraftMd=d.md;
  }
  const cacheBefore=w.ME_TEST.DocStore.docs.map(d=>d.editorRoot?1:0).join('');
  const tm0=performance.now();const mdNow=w.ME.serialize();const tm1=performance.now();const draftOk=w.ME_TEST.saveDraftNow();const tm2=performance.now();
  const pre={serializeMs:+(tm1-tm0).toFixed(1),draftMs:+(tm2-tm1).toFixed(1),draftOk,serDirty:w.ME.State._serDirty,mdLen:mdNow.length};
  const times=[];
  for(let i=1;i<=${tabCount};i++){
    const t0=performance.now();
    const ok=w.ME.switchToDoc('doc-'+i);
    times.push(performance.now()-t0);
  }
  const max=Math.max(...times),avg=times.reduce((a,b)=>a+b,0)/times.length;
  const hot=times.slice(1),hotAvg=hot.reduce((a,b)=>a+b,0)/hot.length,hotMax=Math.max(...hot);
  const roots=w.ME_TEST.DocStore.docs.map(d=>d.editorRoot).filter(Boolean);
  const rootNodes=roots.reduce((n,r)=>n+r.getElementsByTagName('*').length,0);
  const activeNodes=w.ME.editor.getElementsByTagName('*').length;
  const heap=performance.memory?performance.memory.usedJSHeapSize:0;
  const cv=w.ME.topBlocks()[0]?getComputedStyle(w.ME.topBlocks()[0]).contentVisibility:'';
  return {cv,pre,tabs:w.ME.listTabs().length,cacheBefore,times:times.map(x=>+x.toFixed(1)),avg:+avg.toFixed(1),max:+max.toFixed(1),hotAvg:+hotAvg.toFixed(1),hotMax:+hotMax.toFixed(1),rootNodes,activeNodes,jsHeapMB:+(heap/1048576).toFixed(1)};
})()`;
const res = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 300000 });
if (res.exceptionDetails) console.error('EX', JSON.stringify(res.exceptionDetails).slice(0, 1200));
const metrics = await call('Performance.getMetrics');
const wanted = new Set(['JSHeapUsedSize', 'Nodes', 'Documents', 'LayoutCount', 'RecalcStyleCount']);
const perf = Object.fromEntries(metrics.metrics.filter(m => wanted.has(m.name)).map(m => [m.name, m.value]));
console.log(JSON.stringify({ ...res.result.value, cdp: perf }));
ws.close();
child.kill();
