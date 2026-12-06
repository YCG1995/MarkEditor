import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_SCHEMA, BACKUP_SCHEMA_VERSION, MAX_BACKUP_TABS, MAX_BACKUP_DRAFTS, MAX_BACKUP_VERSIONS, MAX_BACKUP_CHARS, MAX_BACKUP_FILES,
  backupFilename, buildBackupPayload, collectDrafts, parseBackupText, sanitizeDraftEntry,
  sanitizeSession, sanitizeVersionEntry, sanitizeWorkspace, validateBackup
} from '../../src/modules/backup-format.js';

function memoryStorage(entries){
  const map=new Map(Object.entries(entries));
  return {
    get length(){return map.size;},
    key(i){return [...map.keys()][i]??null;},
    getItem(k){return map.has(k)?map.get(k):null;},
    setItem(k,v){map.set(k,v);},
  };
}

function session(tabs=1){
  return {version:2,activeId:'doc-1',tabs:Array.from({length:tabs},(_,i)=>({
    id:i===0?'doc-1':'doc-'+(i+1),filename:`d${i}.md`,currentPath:`/w/d${i}.md`,draftKey:i===0?'me-draft':'me-draft:doc-'+(i+1),mode:i%2?'source':'render',
  }))};
}

test('备份格式：只收集草稿键，不收集欢迎页备份键', () => {
  const storage=memoryStorage({
    'me-draft':JSON.stringify({md:'# d1',dirty:true}),
    'me-draft:doc-2':JSON.stringify({md:'# d2',dirty:false}),
    'me-draft-backup-welcome':JSON.stringify({md:'old'}),
    'me-settings':JSON.stringify({theme:'x'}),
  });
  const drafts=collectDrafts(storage);
  assert.deepEqual(drafts.map(d=>d.key),['me-draft','me-draft:doc-2']);
  assert.equal(drafts[0].record.md,'# d1');
});

test('备份格式：构造成稳定负载并清洗字段', () => {
  const payload=buildBackupPayload({
    appVersion:'2.2.0',now:Date.UTC(2026,11,6,8,0,0),session:session(2),
    drafts:[{key:'me-draft',record:{md:'x',filename:'a.md',dirty:1,ts:'123',evil:'drop'}}],
    versions:[{docKey:'a.md',docName:'a.md',ts:10,label:'手动保存',appVersion:'2.1.0',md:'old',extra:'drop'}],
  });
  assert.equal(payload.schema,BACKUP_SCHEMA);
  assert.equal(payload.schemaVersion,BACKUP_SCHEMA_VERSION);
  assert.equal(payload.exportedAt,'2026-12-06T08:00:00.000Z');
  assert.equal(payload.drafts[0].record.md,'x');
  assert.equal(payload.drafts[0].record.dirty,true);
  assert.equal(payload.drafts[0].record.evil,undefined);
  assert.equal(payload.versions[0].extra,undefined);
  assert.equal(validateBackup(payload).ok,true);
});

test('备份格式：拒绝错误 schema、超量标签和损坏草稿', () => {
  assert.equal(validateBackup({schema:'other',schemaVersion:1}).ok,false);
  assert.equal(validateBackup({schema:BACKUP_SCHEMA,schemaVersion:999}).ok,false);
  const tooMany={schema:BACKUP_SCHEMA,schemaVersion:1,session:session(MAX_BACKUP_TABS+1),drafts:[],versions:[]};
  assert.equal(validateBackup(tooMany).ok,false);
  const badDraft={schema:BACKUP_SCHEMA,schemaVersion:1,session:null,drafts:[{key:'me-draft',record:{md:1}}],versions:[]};
  assert.equal(validateBackup(badDraft).ok,false);
});

test('备份格式：解析合法/非法文本并返回统计', () => {
  const payload=buildBackupPayload({session:session(2),drafts:[],versions:[]});
  const parsed=parseBackupText(JSON.stringify(payload));
  assert.equal(parsed.ok,true);
  assert.equal(parsed.stats.tabs,2);
  assert.equal(parseBackupText('').ok,false);
  assert.equal(parseBackupText('{bad').ok,false);
  assert.equal(parseBackupText(JSON.stringify({schema:'x',schemaVersion:1})).ok,false);
});

test('备份格式：默认字段、空输入与可选字段分支', () => {
  const empty=sanitizeDraftEntry(null);
  assert.equal(empty.key,'');
  assert.equal(empty.record.md,'');
  assert.equal(empty.record.filename,'untitled.md');
  assert.equal(empty.record.currentPath,'');
  assert.equal(empty.record.dirty,false);
  assert.equal(typeof empty.record.ts,'number');
  const fallback=sanitizeDraftEntry({record:{filename:'',hn:{enabled:false,startLevel:0}}});
  assert.equal(fallback.record.filename,'untitled.md');
  assert.deepEqual(fallback.record.hn,{enabled:false,startLevel:1});
  const full=sanitizeDraftEntry({key:'me-draft',record:{
    md:'x',filename:123,currentPath:null,dirty:'yes',ts:'bad',theme:'night',zoom:'1.25',pageWidth:'wide',hn:{enabled:1,startLevel:'3'}
  }});
  assert.equal(full.record.filename,'123');
  assert.equal(full.record.mode,undefined);
  assert.equal(full.record.theme,'night');
  assert.equal(full.record.zoom,1.25);
  assert.equal(full.record.pageWidth,'wide');
  assert.deepEqual(full.record.hn,{enabled:true,startLevel:3});
  assert.equal(sanitizeSession(null),null);
  const sess=sanitizeSession({activeId:123,tabs:[
    {id:'',filename:'bad'}, null, {id:'a',filename:'',currentPath:null,draftKey:null,mode:'source'},
  ]});
  assert.equal(sess.activeId,'123');
  assert.deepEqual(sess.tabs,[{id:'a',filename:'untitled.md',currentPath:'',draftKey:'',mode:'source'}]);
  assert.equal(sanitizeVersionEntry(null).docKey,'untitled.md');
  assert.equal(sanitizeVersionEntry({docKey:'k',ts:'bad'}).ts,0);
  const fullVersion=sanitizeVersionEntry({docKey:'k',docName:'d',ts:1,label:'l',appVersion:'a',md:'m'});
  assert.equal(fullVersion.docName,'d');
  assert.equal(fullVersion.label,'l');
  assert.equal(fullVersion.appVersion,'a');
  const emptyVersion=sanitizeVersionEntry({});
  assert.equal(emptyVersion.docKey,'untitled.md');
  assert.equal(emptyVersion.ts,0);
  assert.equal(emptyVersion.label,'快照');
  assert.equal(sanitizeVersionEntry({docKey:''}).docKey,'untitled.md');
});

test('备份格式：校验器的空值、非数组与超量分支', () => {
  const base={schema:BACKUP_SCHEMA,schemaVersion:BACKUP_SCHEMA_VERSION};
  assert.equal(validateBackup(null).ok,false);
  assert.equal(validateBackup({...base,session:{tabs:'nope'}}).ok,false);
  assert.equal(validateBackup({...base,session:{tabs:[{}]}}).ok,false);
  assert.equal(validateBackup({...base,drafts:'nope'}).ok,false);
  assert.equal(validateBackup({...base,drafts:new Array(MAX_BACKUP_DRAFTS+1).fill({key:'me-draft',record:{md:''}})}).ok,false);
  assert.equal(validateBackup({...base,drafts:[{key:'me-draft',record:{md:1}}]}).ok,false);
  assert.equal(validateBackup({...base,versions:'nope'}).ok,false);
  assert.equal(validateBackup({...base,versions:new Array(MAX_BACKUP_VERSIONS+1).fill({docKey:'k',md:''})}).ok,false);
  assert.equal(validateBackup({...base,versions:[{docKey:1,md:''}]}).ok,false);
  const cyclic={...base,session:null,drafts:[],versions:[]};cyclic.self=cyclic;
  const checked=validateBackup(cyclic);
  assert.equal(checked.ok,false);
  assert.ok(checked.errors.some(e=>e.includes('无法序列化')));
});

test('备份格式：collectDrafts 的坏存储与坏记录分支', () => {
  assert.deepEqual(collectDrafts(null),[]);
  assert.deepEqual(collectDrafts({length:1,key(){throw new Error('denied');}}),[]);
  assert.deepEqual(collectDrafts({length:1,key:()=> 'me-draft',getItem:()=>'{bad'}),[]);
  assert.deepEqual(collectDrafts({length:1,key:()=> 'me-draft',getItem:()=>JSON.stringify({md:1})}),[]);
  assert.deepEqual(collectDrafts({length:1,key:()=> null,getItem:()=>null}),[]);
  assert.deepEqual(collectDrafts({length:1,key:()=> 'me-draft',getItem:()=>null}),[]);
  const many={length:MAX_BACKUP_DRAFTS+5,key:i=>'me-draft:'+i,getItem:()=>JSON.stringify({md:'x'})};
  assert.equal(collectDrafts(many).length,MAX_BACKUP_DRAFTS);
});

test('备份格式：构造负载默认值与解析空值分支', () => {
  const payload=buildBackupPayload();
  assert.equal(payload.session,null);
  assert.deepEqual(payload.drafts,[]);
  assert.deepEqual(payload.versions,[]);
  const nonArray=buildBackupPayload({drafts:null,versions:null});
  assert.deepEqual(nonArray.drafts,[]);
  assert.deepEqual(nonArray.versions,[]);
  assert.equal(parseBackupText(null).ok,false);
  assert.equal(parseBackupText('   ').ok,false);
  assert.equal(parseBackupText(123).ok,false);
  assert.match(backupFilename(),/^MarkEditor-备份-\d{8}-\d{4}\.json$/);
});

test('备份格式：超大文件在解析前被拒绝', () => {
  const bigPayload={
    schema:BACKUP_SCHEMA,schemaVersion:BACKUP_SCHEMA_VERSION,session:null,drafts:[],versions:[],
    pad:'x'.repeat(MAX_BACKUP_CHARS),
  };
  const checked=validateBackup(bigPayload);
  assert.equal(checked.ok,false);
  assert.ok(checked.errors.some(e=>e.includes('过大')));
  const parsed=parseBackupText('x'.repeat(MAX_BACKUP_CHARS+1));
  assert.equal(parsed.ok,false);
  assert.ok(parsed.errors[0].includes('过大'));
});

test('备份格式：文件名使用本地日期', () => {
  assert.equal(backupFilename(new Date(2026,11,6,9,5)),'MarkEditor-备份-20261206-0905.json');
});

test('备份格式 v2：工作区文件清洗、v1 兼容与损坏校验', () => {
  const workspace={
    files:[
      {path:'/notes/a.md',kind:'text',text:'# a',size:3,evil:'drop'},
      {path:'assets\\p.png',kind:'binary',b64:'QUJD',size:3},
      {path:'',kind:'text',text:'skip'},
    ],
    truncated:true,bytes:6,
  };
  const clean=sanitizeWorkspace(workspace);
  assert.equal(clean.files.length,2);
  assert.equal(clean.files[0].path,'notes/a.md');
  assert.equal(clean.files[0].evil,undefined);
  assert.equal(clean.files[1].path,'assets/p.png');
  assert.equal(clean.truncated,true);
  const payload=buildBackupPayload({session:null,drafts:[],versions:[],workspace});
  assert.equal(payload.schemaVersion,2);
  assert.equal(payload.workspace.files.length,2);
  assert.equal(validateBackup(payload).ok,true);
  assert.equal(validateBackup(payload).stats.files,2);
  const v1={schema:BACKUP_SCHEMA,schemaVersion:1,session:null,drafts:[],versions:[]};
  assert.equal(validateBackup(v1).ok,true);
  const bad={...payload,workspace:{files:[{path:'a.md',kind:'text',text:1}]}};
  assert.equal(validateBackup(bad).ok,false);
  const tooMany={...payload,workspace:{files:new Array(MAX_BACKUP_FILES+1).fill({path:'a.md',kind:'text',text:''})}};
  assert.equal(validateBackup(tooMany).ok,false);
  assert.equal(sanitizeWorkspace(null),null);
  assert.equal(buildBackupPayload().workspace,null);
});
