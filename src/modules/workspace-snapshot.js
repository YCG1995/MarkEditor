/* 工作区快照：把目录树读成可放进 JSON 的文件列表，并在恢复前做冲突预览。
   这里只依赖 File System Access API 的 handle 形状，便于 Node 测试用假 handle 覆盖。
   图片等二进制文件用 base64 保存；文本文件保持原文，方便冲突比较与人工检查。 */
export const SNAPSHOT_MAX_FILES=2000;
export const SNAPSHOT_MAX_BYTES=32*1024*1024;
export const SNAPSHOT_SKIP_DIRS=new Set(['.git','node_modules','.markeditor-trash']);
const BINARY_EXT=new Set(['png','jpg','jpeg','gif','webp','bmp','ico','svg','avif','tif','tiff','pdf','zip','docx','xlsx','pptx','mp3','mp4','wav']);

export function normalizeSnapshotPath(path){
  return String(path||'').replace(/\\/g,'/').split('/').filter(p=>p&&p!=='.'&&p!=='..').join('/');
}
export function isBinaryName(name){
  const m=String(name||'').match(/\.([^.]+)$/);
  return !!(m&&BINARY_EXT.has(m[1].toLowerCase()));
}
export function bytesToBase64(bytes){
  const arr=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
  let out='';
  const chunk=0x8000;
  for(let i=0;i<arr.length;i+=chunk)out+=String.fromCharCode.apply(null,arr.subarray(i,i+chunk));
  return btoa(out);
}
export function base64ToBytes(text){
  const raw=atob(String(text||''));
  const out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
export function planWorkspaceRestore(files,existingPaths=[],samePaths=[]){
  const existing=new Set((existingPaths||[]).map(normalizeSnapshotPath));
  const same=new Set((samePaths||[]).map(normalizeSnapshotPath));
  return (Array.isArray(files)?files:[]).map(f=>{
    const path=normalizeSnapshotPath(f&&f.path);
    return {path,status:same.has(path)?'same':existing.has(path)?'conflict':'new'};
  });
}

function entryMeta(entry){
  return {
    path:normalizeSnapshotPath(entry.path),
    kind:entry.kind==='binary'?'binary':'text',
    size:Number(entry.size)||0,
    mtime:Number(entry.mtime)||0,
    ...(entry.kind==='binary'?{b64:String(entry.b64||'')}:{text:String(entry.text||'')}),
  };
}

export async function snapshotHandle(handle,opts={}){  const out={files:[],truncated:false,bytes:0};
  const maxFiles=opts.maxFiles||SNAPSHOT_MAX_FILES;
  const maxBytes=opts.maxBytes||SNAPSHOT_MAX_BYTES;
  const skipDirs=opts.skipDirs instanceof Set?opts.skipDirs:SNAPSHOT_SKIP_DIRS;
  if(!handle)return out;
  if(handle.kind==='file'){
    await addFile(handle,handle.name,out,maxFiles,maxBytes);
    return out;
  }
  async function walk(dir,base){
    let entries=[];
    try{for await(const e of dir.values())entries.push(e);}catch(e){return;}
    entries.sort((a,b)=>a.kind===b.kind?a.name.localeCompare(b.name,'zh-CN'):(a.kind==='directory'?-1:1));
    for(const entry of entries){
      const path=base?base+'/'+entry.name:entry.name;
      if(entry.kind==='directory'){
        if(skipDirs.has(entry.name))continue;
        await walk(entry,path);
      }else{
        await addFile(entry,path,out,maxFiles,maxBytes);
      }
    }
  }
  await walk(handle,'');
  return out;
}

export async function snapshotWorkspace(root,opts={}){
  return snapshotHandle(root,opts);
}

async function addFile(entry,path,out,maxFiles,maxBytes){  if(out.files.length>=maxFiles){out.truncated=true;return;}
  let file=null;
  try{file=await entry.getFile();}catch(e){return;}
  const size=Number(file&&file.size)||0;
  if(out.bytes+size>maxBytes){out.truncated=true;return;}
  try{
    const binary=isBinaryName(entry.name);
    const rec={
      path:normalizeSnapshotPath(path),kind:binary?'binary':'text',size,
      mtime:Number(file.lastModified)||0,
    };
    if(binary)rec.b64=bytesToBase64(new Uint8Array(await file.arrayBuffer()));
    else rec.text=await file.text();
    out.files.push(rec);out.bytes+=size;
  }catch(e){out.truncated=true;}
}

async function dirAt(root,parts,create=false){
  let dir=root;
  for(const p of parts){dir=await dir.getDirectoryHandle(p,{create});}
  return dir;
}
async function fileAt(root,path){
  const parts=normalizeSnapshotPath(path).split('/').filter(Boolean);
  if(!parts.length)return null;
  const name=parts.pop();
  try{const dir=await dirAt(root,parts,false);return await dir.getFileHandle(name);}
  catch(e){return null;}
}
async function writeAt(root,path,entry){
  const parts=normalizeSnapshotPath(path).split('/').filter(Boolean);
  if(!parts.length)throw new Error('路径为空');
  const name=parts.pop();
  const dir=await dirAt(root,parts,true);
  const fh=await dir.getFileHandle(name,{create:true});
  const w=await fh.createWritable();
  const data=entry.kind==='binary'?base64ToBytes(entry.b64):String(entry.text||'');
  await w.write(data);await w.close();
}
export async function createDirectoryPath(root,path){
  const parts=normalizeSnapshotPath(path).split('/').filter(Boolean);
  if(!parts.length)return root;
  return dirAt(root,parts,true);
}
export async function writeWorkspaceEntry(root,path,entry){
  await writeAt(root,path,entryMeta(entry));
}
async function sameFile(fh,entry){
  try{
    const f=await fh.getFile();
    if(Number(f.size)!==Number(entry.size))return false;
    if(entry.kind==='binary')return bytesToBase64(new Uint8Array(await f.arrayBuffer()))===String(entry.b64||'');
    return await f.text()===String(entry.text||'');
  }catch(e){return false;}
}

export async function previewWorkspaceRestore(root,files,opts={}){
  const base=normalizeSnapshotPath(opts.basePath||'');
  const list=Array.isArray(files)?files:[];
  const existing=[],same=[];
  for(const entry of list){
    const rel=normalizeSnapshotPath(entry.path);
    const path=normalizeSnapshotPath(base?base+'/'+rel:rel);
    const fh=await fileAt(root,path);
    if(fh){
      existing.push(rel);
      if(await sameFile(fh,entry))same.push(rel);
    }
  }
  const plan=planWorkspaceRestore(list,existing,same).map((p,i)=>({
    ...p,path:normalizeSnapshotPath(base?base+'/'+list[i].path:list[i].path),
  }));
  const counts={new:0,conflict:0,same:0};
  for(const p of plan)counts[p.status]++;
  return {plan,counts,total:plan.length};
}

export async function restoreWorkspaceSnapshot(root,files,opts={}){
  const preview=await previewWorkspaceRestore(root,files,opts);
  const mode=opts.mode==='overwrite'?'overwrite':'skip';
  const base=normalizeSnapshotPath(opts.basePath||'');
  const result={written:0,skipped:0,conflict:0,failed:0};
  for(let i=0;i<preview.plan.length;i++){
    const status=preview.plan[i].status;
    if(status==='conflict')result.conflict++;
    if(status==='conflict'&&mode!=='overwrite'){result.skipped++;continue;}
    try{
      await writeAt(root,preview.plan[i].path,entryMeta(files[i]));
      result.written++;
    }catch(e){result.failed++;}
  }
  return {...result,preview};
}
