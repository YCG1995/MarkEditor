/* 相对图片路径解析：只依赖 core，避免 serialize/parser/history 反向依赖 io.js。 */
import { State, $, $$, EMPTY_IMAGE_SRC } from '../core.js';
import { on } from '../events.js';
import { buildAssetParts } from '../p1d-utils.js';

export function releaseImageUrls(){State.imageUrls.forEach(url=>URL.revokeObjectURL(url));State.imageUrls.clear();State.imageUrlCache.clear();}
/* Typora 兼容：front matter 的 typora-root-url / asset-root 作为图片/附件的资源根。
   只影响带 assetRoot 选项的解析；普通 Markdown 内部链接保持原有相对路径语义。 */
export function documentAssetRoot(){
  if(typeof document==='undefined')return '';
  const fm=document.querySelector('#editor .frontmatter');
  const src=fm&&fm.dataset.src||'';
  const m=src.match(/^(?:typora-root-url|asset-root|asset_root):\s*(.+)$/mi);
  return m?m[1]:'';
}
export function relativePathParts(url,opts={}){
  const useRoot=opts.assetRoot===true?documentAssetRoot():(typeof opts.assetRoot==='string'?opts.assetRoot:'');
  return buildAssetParts(url,{currentPath:State.currentPath||'',workspace:!!State.workspaceRoot,assetRoot:useRoot});
}
export async function resolveRelativeFile(url,opts={}){
  const parts=relativePathParts(url,opts);if(!parts.length)throw new Error('空路径');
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
      const fh=await resolveRelativeFile(url,{assetRoot:true}),file=await fh.getFile(),obj=URL.createObjectURL(file);
      const existing=State.imageUrlCache.get(url);
      if(existing){URL.revokeObjectURL(obj);if(img){img.src=existing;img.classList.remove('broken');}return;}
      State.imageUrlCache.set(url,obj);State.imageUrls.add(obj);
      if(img){img.src=obj;img.classList.remove('broken');wrap.classList.remove('img-missing');delete wrap.dataset.missingPath;}
    }catch(e){if(img){img.classList.add('broken');wrap.classList.add('img-missing');wrap.dataset.missingPath=url;}}
  }));
}
on('load:after-images',()=>{if(State.dirHandle||State.workspaceRoot)resolveRelativeImages();});
