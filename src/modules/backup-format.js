/* 备份文件格式：纯函数，不依赖 DOM，便于 Node 单测。
   备份只含会话元数据、草稿与版本历史正文；不包含文件句柄、工作区权限或偏好设置。 */
export const BACKUP_SCHEMA='markeditor-backup';
export const BACKUP_SCHEMA_VERSION=2;
export const SUPPORTED_BACKUP_SCHEMA_VERSIONS=[1,2];
export const MAX_BACKUP_TABS=20;
export const MAX_BACKUP_DRAFTS=50;
export const MAX_BACKUP_VERSIONS=2000;
export const MAX_BACKUP_FILES=2000;
export const MAX_BACKUP_CHARS=64*1024*1024;

function str(v,fallback=''){return typeof v==='string'?v:(v==null?fallback:String(v));}

function normalizeDraft(record){
  const rec=record&&typeof record==='object'?record:{};
  const out={
    md:str(rec.md),
    filename:str(rec.filename,'untitled.md')||'untitled.md',
    currentPath:str(rec.currentPath),
    dirty:!!rec.dirty,
    ts:Number.isFinite(Number(rec.ts))?Number(rec.ts):Date.now(),
  };
  if(typeof rec.theme==='string')out.theme=rec.theme;
  if(Number.isFinite(Number(rec.zoom)))out.zoom=Number(rec.zoom);
  if(typeof rec.pageWidth==='string')out.pageWidth=rec.pageWidth;
  if(rec.hn&&typeof rec.hn==='object')out.hn={enabled:!!rec.hn.enabled,startLevel:Number(rec.hn.startLevel)||1};
  return out;
}

export function sanitizeDraftEntry(entry){
  const e=entry&&typeof entry==='object'?entry:{};
  return {key:str(e.key),record:normalizeDraft(e.record)};
}

export function sanitizeSession(session){
  if(!session||typeof session!=='object'||!Array.isArray(session.tabs))return null;
  const tabs=session.tabs.slice(0,MAX_BACKUP_TABS).map(t=>({
    id:str(t&&t.id),
    filename:str(t&&t.filename,'untitled.md')||'untitled.md',
    currentPath:str(t&&t.currentPath),
    draftKey:str(t&&t.draftKey),
    mode:t&&t.mode==='source'?'source':'render',
  })).filter(t=>t.id);
  return {version:2,activeId:str(session.activeId),tabs};
}

export function sanitizeVersionEntry(entry){
  const v=entry&&typeof entry==='object'?entry:{};
  return {
    docKey:str(v.docKey,'untitled.md')||'untitled.md',
    docName:str(v.docName),
    ts:Number.isFinite(Number(v.ts))?Number(v.ts):0,
    label:str(v.label,'快照'),
    appVersion:str(v.appVersion),
    md:str(v.md),
  };
}

export function sanitizeWorkspaceFile(entry){
  const f=entry&&typeof entry==='object'?entry:{};
  const kind=f.kind==='binary'?'binary':'text';
  const out={
    path:str(f.path).replace(/\\/g,'/').replace(/^\/+/,''),
    kind,
    size:Number.isFinite(Number(f.size))?Number(f.size):0,
    mtime:Number.isFinite(Number(f.mtime))?Number(f.mtime):0,
  };
  if(kind==='binary')out.b64=str(f.b64);else out.text=str(f.text);
  return out;
}

export function sanitizeWorkspace(snapshot){
  if(!snapshot||typeof snapshot!=='object'||!Array.isArray(snapshot.files))return null;
  return {
    files:snapshot.files.slice(0,MAX_BACKUP_FILES).map(sanitizeWorkspaceFile).filter(f=>f.path),
    truncated:!!snapshot.truncated,
    bytes:Number.isFinite(Number(snapshot.bytes))?Number(snapshot.bytes):0,
  };
}

export function buildBackupPayload({appVersion='',exportedAt,now=Date.now(),session=null,drafts=[],versions=[],workspace=null}={}){
  return {
    schema:BACKUP_SCHEMA,
    schemaVersion:BACKUP_SCHEMA_VERSION,
    appVersion:str(appVersion),
    exportedAt:exportedAt||new Date(now).toISOString(),
    session:sanitizeSession(session),
    drafts:(Array.isArray(drafts)?drafts:[]).slice(0,MAX_BACKUP_DRAFTS).map(sanitizeDraftEntry),
    versions:(Array.isArray(versions)?versions:[]).slice(0,MAX_BACKUP_VERSIONS).map(sanitizeVersionEntry),
    workspace:sanitizeWorkspace(workspace),
  };
}

export function collectDrafts(storage=globalThis.localStorage){
  const out=[];
  if(!storage||typeof storage.length!=='number')return out;
  for(let i=0;i<storage.length;i++){
    let key='';
    try{key=storage.key(i)||'';}catch(e){continue;}
    if(!/^me-draft(?::[^:]+)?$/.test(key))continue;
    try{
      const rec=JSON.parse(storage.getItem(key)||'null');
      if(rec&&typeof rec.md==='string')out.push({key,record:rec});
    }catch(e){}
  }
  return out.slice(0,MAX_BACKUP_DRAFTS);
}

function validTab(t){
  return t&&typeof t==='object'&&typeof t.id==='string'&&t.id.length>0&&typeof t.filename==='string';
}

export function validateBackup(payload){
  const errors=[];
  if(!payload||typeof payload!=='object'||Array.isArray(payload))errors.push('备份根节点必须是对象');
  if(payload&&payload.schema!==BACKUP_SCHEMA)errors.push('不是 MarkEditor 备份文件（schema 不匹配）');
  if(payload&&!SUPPORTED_BACKUP_SCHEMA_VERSIONS.includes(payload.schemaVersion))errors.push('备份格式版本不支持');
  const session=payload&&payload.session;
  if(session!=null){
    if(typeof session!=='object'||!Array.isArray(session.tabs))errors.push('会话数据损坏');
    else{
      if(session.tabs.length>MAX_BACKUP_TABS)errors.push(`标签数量超过 ${MAX_BACKUP_TABS}`);
      if(!session.tabs.every(validTab))errors.push('标签元数据损坏');
    }
  }
  const drafts=payload&&payload.drafts;
  if(drafts!=null){
    if(!Array.isArray(drafts))errors.push('草稿列表损坏');
    else{
      if(drafts.length>MAX_BACKUP_DRAFTS)errors.push(`草稿数量超过 ${MAX_BACKUP_DRAFTS}`);
      for(const d of drafts){
        if(!d||typeof d.key!=='string'||!d.record||typeof d.record.md!=='string'){errors.push('草稿记录损坏');break;}
      }
    }
  }
  const versions=payload&&payload.versions;
  if(versions!=null){
    if(!Array.isArray(versions))errors.push('版本列表损坏');
    else{
      if(versions.length>MAX_BACKUP_VERSIONS)errors.push(`版本数量超过 ${MAX_BACKUP_VERSIONS}`);
      for(const v of versions){
        if(!v||typeof v.docKey!=='string'||typeof v.md!=='string'){errors.push('版本记录损坏');break;}
      }
    }
  }
  const workspace=payload&&payload.workspace;
  if(workspace!=null){
    if(typeof workspace!=='object'||!Array.isArray(workspace.files))errors.push('工作区文件列表损坏');
    else{
      if(workspace.files.length>MAX_BACKUP_FILES)errors.push(`工作区文件超过 ${MAX_BACKUP_FILES}`);
      for(const f of workspace.files){
        if(!f||typeof f.path!=='string'||!f.path||typeof f.kind!=='string'||(f.kind!=='text'&&f.kind!=='binary')){
          errors.push('工作区文件记录损坏');break;
        }
        if(f.kind==='text'&&typeof f.text!=='string'){errors.push('工作区文本文件损坏');break;}
        if(f.kind==='binary'&&typeof f.b64!=='string'){errors.push('工作区二进制文件损坏');break;}
      }
    }
  }
  const stats={
    tabs:session&&Array.isArray(session.tabs)?session.tabs.length:0,
    drafts:Array.isArray(drafts)?drafts.length:0,
    versions:Array.isArray(versions)?versions.length:0,
    files:workspace&&Array.isArray(workspace.files)?workspace.files.length:0,
    chars:0,
  };
  try{stats.chars=JSON.stringify(payload).length;}catch(e){errors.push('备份无法序列化');}
  if(stats.chars>MAX_BACKUP_CHARS)errors.push('备份文件过大（上限 64 MB）');
  return {ok:errors.length===0,errors,stats};
}

export function parseBackupText(text){
  if(typeof text!=='string'||!text.trim())return {ok:false,errors:['备份文件为空'],stats:null,data:null};
  if(text.length>MAX_BACKUP_CHARS)return {ok:false,errors:['备份文件过大（上限 64 MB）'],stats:null,data:null};
  let data=null;
  try{data=JSON.parse(text);}catch(e){return {ok:false,errors:['JSON 解析失败，文件可能已损坏'],stats:null,data:null};}
  const checked=validateBackup(data);
  return {...checked,data:checked.ok?data:null};
}

export function backupFilename(date=new Date()){
  const pad=n=>String(n).padStart(2,'0');
  return `MarkEditor-备份-${date.getFullYear()}${pad(date.getMonth()+1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}
