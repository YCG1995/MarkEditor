/* 命令注册表：与 UI/搜索解耦，避免 commands.js 继续膨胀。 */
import { isMac } from '../core.js';
export const Cmds=[];
export function cmd(id,title,hot,run){const c={id,title,hot,run,_hot:null};Cmds.push(c);return c;}
export function unregisterCmd(idOrCommand){
  const index=Cmds.findIndex(c=>c===idOrCommand||c.id===String(idOrCommand));
  if(index<0)return false;
  const [removed]=Cmds.splice(index,1);
  try{delete CmdMap[removed.id];}catch(e){}
  return true;
}
export function hotLabel(h){return isMac?h.replace('Ctrl','⌘').replace('Alt','⌥').replace('Shift','⇧'):h;}
export let CmdMap={};
export function setCmdMap(v){CmdMap=v;}
