/* PWA 启动：注入 manifest/图标元信息，注册 Service Worker，并接管安装按钮。
   只在 http(s) 下启用；file:// 单文件版与 Neutralino 桌面版跳过，避免缓存旧资源。 */
import { $, toast, warnLog } from './core.js';

const WEB=/^https?:$/.test(location.protocol);
let deferredPrompt=null;
let initialized=false;

export function isStandalone(){
  try{
    return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
  }catch(e){return false;}
}

export function canInstall(){return !!deferredPrompt;}

function ensureMeta(){
  const head=document.head;if(!head)return;
  const add=(rel,href,extra)=>{
    if(!href||head.querySelector(`link[rel="${rel}"]`))return;
    const link=document.createElement('link');link.rel=rel;link.href=href;
    if(extra)Object.assign(link,extra);head.appendChild(link);
  };
  add('manifest','./manifest.webmanifest');
  add('apple-touch-icon','./icons/apple-touch-icon.png');
  if(!head.querySelector('meta[name="theme-color"]')){
    const meta=document.createElement('meta');meta.name='theme-color';meta.content='#1f6feb';head.appendChild(meta);
  }
  if(!head.querySelector('meta[name="apple-mobile-web-app-capable"]')){
    const meta=document.createElement('meta');meta.name='apple-mobile-web-app-capable';meta.content='yes';head.appendChild(meta);
    const title=document.createElement('meta');title.name='apple-mobile-web-app-title';title.content='MarkEditor';head.appendChild(title);
  }
}

export function refreshInstallUi(){
  const btn=$('#install-native');
  if(btn){btn.hidden=!deferredPrompt;btn.textContent=deferredPrompt?'立即安装':'当前浏览器不支持自动安装';}
  const tip=$('#install-status');
  if(tip){
    if(isStandalone())tip.textContent='MarkEditor 已作为独立应用运行。';
    else if(deferredPrompt)tip.textContent='当前浏览器支持一键安装；也可以按下面的手动方式添加。';
    else tip.textContent='当前浏览器未提供自动安装入口，请按下面针对设备的方式手动添加。';
  }
}

export async function promptInstall(){
  if(!deferredPrompt){toast('当前浏览器未提供自动安装入口，请按弹窗中的手动方式添加',5000);return false;}
  const prompt=deferredPrompt;deferredPrompt=null;
  try{
    prompt.prompt();
    const choice=await prompt.userChoice;
    refreshInstallUi();
    if(choice&&choice.outcome==='accepted'){toast('正在安装 MarkEditor…',4000);return true;}
    toast('已取消安装',3000);return false;
  }catch(e){
    warnLog('安装提示失败:',e);toast('安装未完成，请使用浏览器菜单中的“安装应用”',5000);return false;
  }
}

export function bootstrapPwa(){
  if(!WEB||initialized)return;
  initialized=true;
  ensureMeta();
  window.addEventListener('beforeinstallprompt',(event)=>{
    event.preventDefault();deferredPrompt=event;refreshInstallUi();
  });
  window.addEventListener('appinstalled',()=>{deferredPrompt=null;refreshInstallUi();toast('MarkEditor 已安装',4000);});
  const btn=$('#install-native');
  if(btn)btn.addEventListener('click',()=>{void promptInstall();});
  if('serviceWorker' in navigator){
    const start=()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then((reg)=>{
      if(reg&&reg.waiting)reg.waiting.postMessage('SKIP_WAITING');
    }).catch((e)=>warnLog('Service Worker 注册失败（离线能力不可用）:',e));
    if(document.readyState==='complete')void start();
    else window.addEventListener('load',()=>{void start();},{once:true});
  }
  refreshInstallUi();
}
