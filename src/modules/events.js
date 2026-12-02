/* 无依赖的同步事件总线：用于低层模块通知高层模块，避免低层反向 import 高层。 */
const handlers=new Map();
export function on(name,fn){
  if(!handlers.has(name))handlers.set(name,new Set());
  handlers.get(name).add(fn);
}
export function emit(name,...args){
  const list=handlers.get(name);
  if(list)for(const fn of list)fn(...args);
}
