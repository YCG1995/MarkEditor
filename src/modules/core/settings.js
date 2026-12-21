/* core/settings.js — 设置读取/保存、外观应用与 localStorage 安全封装。 */
import { State } from './state.js';
import { DEFAULT_SETTINGS, warnLog } from './constants.js';

export function loadSettings(){try{const saved=JSON.parse(lsGet('me-settings')||'null')||{};State.settings={
  image:Object.assign({},DEFAULT_SETTINGS.image,saved.image),
  markdown:Object.assign({},DEFAULT_SETTINGS.markdown,saved.markdown),
  sidebar:Object.assign({},DEFAULT_SETTINGS.sidebar,saved.sidebar),
  appearance:Object.assign({},DEFAULT_SETTINGS.appearance,saved.appearance),
  export:Object.assign({},DEFAULT_SETTINGS.export,saved.export),
  plugins:Object.assign({},DEFAULT_SETTINGS.plugins,saved.plugins)};}catch(e){State.settings=JSON.parse(JSON.stringify(DEFAULT_SETTINGS));}}
// 外观设置：字号与缩放相乘，保持 Ctrl+/- 的缩放语义；行高/字体直接覆盖 CSS 变量
export function applyAppearance(){
  const a=(State.settings&&State.settings.appearance)||{};
  const root=document.documentElement;
  const fs=Number(a.fontSize)||16,lh=Number(a.lineHeight)||1.7;
  root.style.setProperty('--editor-fs',(fs*(State.zoom||1)).toFixed(1)+'px');
  root.style.setProperty('--editor-lh',String(lh));
  if(a.fontFamily)root.style.setProperty('--editor-font',a.fontFamily);else root.style.removeProperty('--editor-font');
}
export function lsSet(k,v){try{localStorage.setItem(k,v);}catch(e){warnLog('localStorage write failed:',k,e);}}
export function lsGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
export function lsRemove(k){try{localStorage.removeItem(k);}catch(e){}}
export function saveSettings(){lsSet('me-settings',JSON.stringify(State.settings));}