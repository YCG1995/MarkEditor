/* 相对图片路径解析：只依赖 core，避免 serialize/parser/history 反向依赖 io.js。 */
import { State, $, $$, EMPTY_IMAGE_SRC } from '../core.js';
import { on } from '../events.js';

export function releaseImageUrls(){State.imageUrls.forEach(url=>URL.revokeObjectURL(url));State.imageUrls.clear();State.imageUrlCache.clear();}
export function relativePathParts(url){
  let clean=String(url||'').split(/[?#]/)[0].replace(/\\/g,'/');
  try{clean=decodeURIComponent(clean);}catch(e){}
  const base=State.workspaceRoot&&!clean.startsWith('/')?(State.currentPath||'').split('/').filter(Boolean).slice(0,-1):[];clean=clean.replace(/^\/+/, '');
  for(const part of clean.split('/')){if(!part||part==='.')continue;if(part==='..'){if(base.length)base.pop();}else base.push(part);}
  return base;
}
export async function resolveRelativeFile(url){
  const parts=relativePathParts(url);if(!parts.length)throw new Error('空路径');
  let h=State.workspaceRoot||State.dirHandle;if(!h)throw new Error('未打开目录');
  for(let i=0;i<parts.length-1;i++)h=await h.getDirectoryHandle(parts[i]);
  return h.getFileHandle(parts[parts.length-1]);
}
export async function resolveRelativeImages(){
  if(!State.dirHandle&&!State.workspaceRoot)return;
  await Promise.all($$('.md-img').map(async wrap=>{
    const img=$('img',wrap),current=img&&img.getAttribute('src')||'';
    if(img&&(/^blob:/.test(current)||(/^data:/.test(current)&&current!==EMPTY_IMAGE_SRC)))return;
    const md=wrap.dataset.md||'',m=md.match(/!\[[^\]]*\]\(([^)]+)\)/);if(!m)return;
    const url=m[1];if(/^(https?:|data:|file:|#)/.test(url)||(/^\//.test(url)&&!State.workspaceRoot))return;
    const cached=State.imageUrlCache.get(url);
    if(cached){if(img){img.src=cached;img.classList.remove('broken');}return;}
    try{
      const fh=await resolveRelativeFile(url),file=await fh.getFile(),obj=URL.createObjectURL(file);
      const existing=State.imageUrlCache.get(url);
      if(existing){URL.revokeObjectURL(obj);if(img){img.src=existing;img.classList.remove('broken');}return;}
      State.imageUrlCache.set(url,obj);State.imageUrls.add(obj);
      if(img){img.src=obj;img.classList.remove('broken');wrap.classList.remove('img-missing');delete wrap.dataset.missingPath;}
    }catch(e){if(img){img.classList.add('broken');wrap.classList.add('img-missing');wrap.dataset.missingPath=url;}}
  }));
}
on('load:after-images',()=>{if(State.dirHandle||State.workspaceRoot)resolveRelativeImages();});
