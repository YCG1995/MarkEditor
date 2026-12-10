/* PWA 端到端验证：静态 HTTP + Edge CDP。
   覆盖：manifest 可访问、Service Worker 激活并控制页面、应用外壳进入 CacheStorage、
   断网后整页重载仍能启动 MarkEditor。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'..');
const SITE=path.join(ROOT,'_site');
const EDGE=[process.env.ME_BROWSER,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe','/usr/local/bin/chromium','/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p&&fs.existsSync(p));
if(!EDGE){console.error('未找到可用浏览器（msedge/chromium）');process.exit(2);}
if(!fs.existsSync(path.join(SITE,'index.html'))){console.error('缺少 _site/index.html，请先运行 npm run build:pwa');process.exit(2);}

const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const results=[];
const ok=(name,cond,extra='')=>{results.push({name,ok:!!cond,extra});console.log(`${cond?'ok  ':'FAIL'} ${name}${extra?'  | '+extra:''}`);};

function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});}

function serve(root){
  return new Promise(resolve=>{
    const server=http.createServer((req,res)=>{
      const pathname=decodeURIComponent((req.url||'/').split('?')[0]);
      let file=path.join(root,pathname==='/'?'index.html':pathname);
      if(!file.startsWith(root)){res.writeHead(403);res.end();return;}
      if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,'index.html');
      if(!fs.existsSync(file)){res.writeHead(404);res.end('not found');return;}
      res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0,'127.0.0.1',()=>resolve({server,port:server.address().port}));
  });
}

class Cdp{
  constructor(ws){this.ws=ws;this.next=1;this.pending=new Map();this.listeners=new Map();
    ws.addEventListener('message',event=>{let m;try{m=JSON.parse(event.data);}catch{return;}if(m.id){const p=this.pending.get(m.id);if(!p)return;this.pending.delete(m.id);m.error?p.reject(new Error(`${m.error.code}: ${m.error.message}`)):p.resolve(m.result);return;}for(const fn of this.listeners.get(m.method)||[]){try{fn(m.params);}catch{}}});}
  static async connect(url){const ws=new WebSocket(url);await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error('CDP 连接超时')),10000);ws.addEventListener('open',()=>{clearTimeout(t);resolve();},{once:true});ws.addEventListener('error',()=>{clearTimeout(t);reject(new Error('CDP 连接失败'));},{once:true});});return new Cdp(ws);}
  on(method,fn){if(!this.listeners.has(method))this.listeners.set(method,[]);this.listeners.get(method).push(fn);}
  send(method,params={},timeout=30000){const id=this.next++;return new Promise((resolve,reject)=>{const t=setTimeout(()=>{this.pending.delete(id);reject(new Error(`CDP ${method} 超时`));},timeout);this.pending.set(id,{resolve:v=>{clearTimeout(t);resolve(v);},reject:e=>{clearTimeout(t);reject(e);}});this.ws.send(JSON.stringify({id,method,params}));});}
  close(){try{this.ws.close();}catch{}}
}

async function waitTarget(port){
  const deadline=Date.now()+20000;
  while(Date.now()<deadline){
    try{const r=await fetch(`http://127.0.0.1:${port}/json/list`);if(r.ok){const pages=(await r.json()).filter(t=>t.type==='page'&&t.webSocketDebuggerUrl);const page=pages.find(t=>t.url==='about:blank')||pages[0];if(page)return page;}}catch{}
    await sleep(200);
  }
  throw new Error('Edge 调试端口未就绪');
}

async function evaluate(cdp,expression,timeout=15000){
  const r=await cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeout);
  if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'evaluate failed');
  return r.result?.value;
}

async function waitFor(cdp,expression,timeout=20000){
  const deadline=Date.now()+timeout;let last;
  while(Date.now()<deadline){
    try{last=await evaluate(cdp,expression,5000);if(last)return last;}catch{}
    await sleep(250);
  }
  return last;
}

async function main(){
  const {server,port}=await serve(SITE);
  const debugPort=await freePort();
  const profile=path.join(ROOT,'.devin','pwa-test-profile');
  fs.rmSync(profile,{recursive:true,force:true});fs.mkdirSync(profile,{recursive:true});
  const proc=spawn(EDGE,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',...(process.platform==='linux'?['--no-sandbox']:[]),`--remote-debugging-port=${debugPort}`,`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  const stderr=[];proc.stderr.on('data',b=>stderr.push(String(b)));
  let cdp;
  try{
    const target=await waitTarget(debugPort);
    cdp=await Cdp.connect(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');await cdp.send('Runtime.enable');await cdp.send('Network.enable');
    const url=`http://127.0.0.1:${port}/`;
    await cdp.send('Page.navigate',{url});
    const booted=await waitFor(cdp,`window.ME&&window.ME.APP_VERSION||null`,30000);
    ok('应用启动',!!booted,booted||'ME 未出现');
    const manifest=await evaluate(cdp,`(async()=>{const l=document.querySelector('link[rel="manifest"]');if(!l)return null;const r=await fetch(l.href);const j=await r.json();return {href:l.href,status:r.status,name:j.name,icons:j.icons.length,start:j.start_url};})()`);
    ok('manifest 可访问且含图标',manifest&&manifest.status===200&&manifest.icons>=2,JSON.stringify(manifest));
    const sw=await waitFor(cdp,`(async()=>{if(!('serviceWorker' in navigator))return 'no-sw';const r=await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(res=>setTimeout(res,500));return {scope:r.scope,controller:!!navigator.serviceWorker.controller};})()`,30000);
    ok('Service Worker 激活并控制页面',sw&&sw.controller===true,JSON.stringify(sw));
    const cache=await evaluate(cdp,`(async()=>{const keys=await caches.keys();const out={keys,hasIndex:false,hasIcon:false};for(const k of keys){const c=await caches.open(k);out.hasIndex=out.hasIndex||!!(await c.match('./index.html'));out.hasIcon=out.hasIcon||!!(await c.match('./icons/icon-192.png'));}return out;})()`);
    ok('应用外壳进入 CacheStorage',cache&&cache.hasIndex&&cache.hasIcon,JSON.stringify(cache));
    await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    ok('已切换到离线',true);
    try{await cdp.send('Page.reload',{ignoreCache:false});}catch{}
    const offline=await waitFor(cdp,`(()=>{const t=document.title;const v=window.ME&&window.ME.APP_VERSION;const logo=document.querySelector('.logo-text');return t&&v?{title:t,version:v,logo:logo&&logo.textContent}:null;})()`,30000);
    ok('断网后整页重载仍能启动',offline&&offline.version===booted,JSON.stringify(offline));
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  }catch(e){
    ok('PWA 测试执行',false,e.stack||e.message);
    if(stderr.length)console.error(stderr.join('').slice(-2000));
  }finally{
    try{cdp?.close();}catch{}
    try{proc.kill();}catch{}
    server.close();
  }
  const failed=results.filter(r=>!r.ok);
  console.log(`\n${failed.length?'FAIL':'PASS'} PWA: ${results.length-failed.length}/${results.length}`);
  process.exitCode=failed.length?1:0;
}
main();
