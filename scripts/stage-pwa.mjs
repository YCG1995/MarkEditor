/* 把单文件构建产物与 PWA 资产组装成可部署目录（GitHub Pages / 本地 PWA 验证）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'..');
const args=new Map();
for(let i=2;i<process.argv.length;i+=2)args.set(process.argv[i],process.argv[i+1]);
const out=path.resolve(ROOT,args.get('--out')||'_site');
const html=path.resolve(ROOT,args.get('--html')||'offline-markdown-editor.html');
const pwa=path.join(ROOT,'pwa');

if(out===ROOT||out===path.dirname(ROOT))throw new Error('拒绝把输出目录设为仓库根目录或其父目录');
if(!fs.existsSync(html))throw new Error(`找不到构建产物：${html}`);
if(!fs.existsSync(pwa))throw new Error(`找不到 PWA 资产目录：${pwa}`);

function copyTree(src,dest){
  const stat=fs.statSync(src);
  if(stat.isDirectory()){
    fs.mkdirSync(dest,{recursive:true});
    for(const entry of fs.readdirSync(src))copyTree(path.join(src,entry),path.join(dest,entry));
  }else{
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(src,dest);
  }
}

fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out,{recursive:true});
fs.copyFileSync(html,path.join(out,'index.html'));
for(const entry of fs.readdirSync(pwa)){
  copyTree(path.join(pwa,entry),path.join(out,entry));
}
fs.writeFileSync(path.join(out,'.nojekyll'),'',{encoding:'utf8'});
fs.writeFileSync(path.join(out,'.noindex'),'',{encoding:'utf8'});

const files=fs.readdirSync(out).sort();
console.log(`[stage-pwa] ${path.relative(ROOT,out) || out}: ${files.join(', ')}`);
