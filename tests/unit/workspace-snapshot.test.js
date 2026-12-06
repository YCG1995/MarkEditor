import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToBytes, bytesToBase64, createDirectoryPath, normalizeSnapshotPath,
  planWorkspaceRestore, previewWorkspaceRestore, restoreWorkspaceSnapshot, snapshotWorkspace, writeWorkspaceEntry, isBinaryName,
} from '../../src/modules/workspace-snapshot.js';

class FakeFile{
  constructor(name,data,mtime=1700000000000){
    this.name=name;
    this._bytes=typeof data==='string'?new TextEncoder().encode(data):new Uint8Array(data);
    this.size=this._bytes.byteLength;
    this.lastModified=mtime;
  }
  async text(){return new TextDecoder().decode(this._bytes);}
  async arrayBuffer(){return this._bytes.slice().buffer;}
}
class FakeFileHandle{
  constructor(name,file){this.kind='file';this.name=name;this.file=file;}
  async getFile(){return this.file;}
  async createWritable(){
    const self=this;
    return {async write(data){
      self.file=typeof data==='string'?new FakeFile(self.name,data):new FakeFile(self.name,new Uint8Array(data));
    },async close(){}};
  }
}
class FakeDir{
  constructor(name='root'){this.kind='directory';this.name=name;this.children=new Map();}
  async *values(){for(const v of this.children.values())yield v;}
  async getDirectoryHandle(name,opts={}){
    let d=this.children.get(name);
    if(!d&&opts.create){d=new FakeDir(name);this.children.set(name,d);}
    if(!d||d.kind!=='directory')throw Object.assign(new Error('NotFound'),{name:'NotFoundError'});
    return d;
  }
  async getFileHandle(name,opts={}){
    let f=this.children.get(name);
    if(!f&&opts.create){f=new FakeFileHandle(name,new FakeFile(name,''));this.children.set(name,f);}
    if(!f||f.kind!=='file')throw Object.assign(new Error('NotFound'),{name:'NotFoundError'});
    return f;
  }
  addFile(name,data){this.children.set(name,new FakeFileHandle(name,new FakeFile(name,data)));return this;}
  addDir(name){const d=new FakeDir(name);this.children.set(name,d);return d;}
}
function tree(spec){
  const root=new FakeDir('');
  for(const [name,value] of Object.entries(spec)){
    if(value&&typeof value==='object'&&value.__dir){
      const dir=root.addDir(name);
      for(const [n,v] of Object.entries(value.files))dir.addFile(n,v);
    }else root.addFile(name,value);
  }
  return root;
}
function bytesEq(a,b){assert.deepEqual(Array.from(a),Array.from(b));}

test('工作区快照：文本与图片、目录排序、跳过 .git', async () => {
  const root=tree({
    'a.md':'# hello',
    'assets':{__dir:true,files:{'pic.png':new Uint8Array([137,80,78,71,1,2,3])}},
    '.git':'should skip',
  });
  root.children.get('.git').kind='directory';
  const snap=await snapshotWorkspace(root);
  assert.deepEqual(snap.files.map(f=>f.path).sort(),['a.md','assets/pic.png']);
  const a=snap.files.find(f=>f.path==='a.md');
  const pic=snap.files.find(f=>f.path==='assets/pic.png');
  assert.equal(a.kind,'text');
  assert.equal(a.text,'# hello');
  assert.equal(pic.kind,'binary');
  bytesEq(base64ToBytes(pic.b64),new Uint8Array([137,80,78,71,1,2,3]));
  assert.equal(bytesToBase64(new Uint8Array([65,66,67])),'QUJD');
});

test('工作区快照：文件数上限会标记 truncated', async () => {
  const root=tree({'a.md':'a','b.md':'b'});
  const snap=await snapshotWorkspace(root,{maxFiles:1});
  assert.equal(snap.files.length,1);
  assert.equal(snap.truncated,true);
});

test('恢复预览：新增/冲突/相同三态', async () => {
  const root=tree({'keep.md':'same','change.md':'old'});
  const files=[
    {path:'keep.md',kind:'text',size:4,text:'same'},
    {path:'change.md',kind:'text',size:3,text:'new'},
    {path:'new.md',kind:'text',size:3,text:'new'},
  ];
  const preview=await previewWorkspaceRestore(root,files);
  assert.deepEqual(preview.counts,{new:1,conflict:1,same:1});
  const plan=planWorkspaceRestore(files,['keep.md','change.md'],['keep.md']);
  assert.equal(plan[0].status,'same');
  assert.equal(plan[1].status,'conflict');
  assert.equal(plan[2].status,'new');
  assert.equal(normalizeSnapshotPath('a/../b//c'),'a/b/c');
});

test('恢复演练：备份→清空→恢复→内容一致', async () => {
  const source=tree({'a.md':'# hello','img':{__dir:true,files:{'x.png':new Uint8Array([1,2,3,255])}}});
  const snap=await snapshotWorkspace(source);
  const target=new FakeDir('');
  const restored=await restoreWorkspaceSnapshot(target,snap.files,{mode:'overwrite'});
  assert.equal(restored.written,2);
  assert.equal(restored.failed,0);
  const copy=await snapshotWorkspace(target);
  assert.deepEqual(copy.files.map(f=>f.path).sort(),snap.files.map(f=>f.path).sort());
  assert.deepEqual(copy.files.map(f=>f.kind).sort(),snap.files.map(f=>f.kind).sort());
  const c0=copy.files.find(f=>f.path==='a.md');
  const s1=copy.files.find(f=>f.path==='img/x.png');
  assert.equal(c0.text,'# hello');
  bytesEq(base64ToBytes(s1.b64),base64ToBytes(snap.files.find(f=>f.path==='img/x.png').b64));
  const preview=await previewWorkspaceRestore(target,snap.files);
  assert.equal(preview.counts.same,2);
});

test('恢复预览：basePath 下按相对路径判断冲突，skip 不覆盖', async () => {
  const root=tree({'assets':{__dir:true,files:{'pic.png':'same'}}});
  const same=await previewWorkspaceRestore(root,[{path:'pic.png',kind:'text',size:4,text:'same'}],{basePath:'assets'});
  assert.deepEqual(same.counts,{new:0,conflict:0,same:1});
  assert.equal(same.plan[0].path,'assets/pic.png');
  const skip=await restoreWorkspaceSnapshot(root,[{path:'pic.png',kind:'text',size:3,text:'new'}],{basePath:'assets',mode:'skip'});
  assert.equal(skip.skipped,1);
  assert.equal(skip.written,0);
  assert.equal(await root.children.get('assets').children.get('pic.png').getFile().then(f=>f.text()),'same');
});

test('恢复冲突：skip 保留现有内容，overwrite 覆盖', async () => {
  const source=tree({'a.md':'source'});
  const snap=await snapshotWorkspace(source);
  const target=tree({'a.md':'local'});
  const skip=await restoreWorkspaceSnapshot(target,snap.files,{mode:'skip'});
  assert.equal(skip.written,0);assert.equal(skip.skipped,1);
  assert.equal(await target.children.get('a.md').getFile().then(f=>f.text()),'local');
  const over=await restoreWorkspaceSnapshot(target,snap.files,{mode:'overwrite'});
  assert.equal(over.written,1);
  assert.equal(await target.children.get('a.md').getFile().then(f=>f.text()),'source');
});

test('空目录恢复：createDirectoryPath 可重建', async () => {
  const root=new FakeDir('');
  await createDirectoryPath(root,'empty/sub');
  assert.equal(root.children.get('empty').children.get('sub').kind,'directory');
  await createDirectoryPath(root,'');
  assert.equal(await createDirectoryPath(root,''),root);
});

test('工作区快照：单文件句柄、空句柄、字节上限与读取失败', async () => {
  assert.deepEqual(await snapshotWorkspace(null),{files:[],truncated:false,bytes:0});
  const fh=new FakeFileHandle('one.md',new FakeFile('one.md','x'));
  const one=await snapshotWorkspace(fh);
  assert.equal(one.files.length,1);
  assert.equal(one.files[0].path,'one.md');
  const big=tree({'a.md':'12345'});
  const cut=await snapshotWorkspace(big,{maxBytes:2});
  assert.equal(cut.files.length,0);
  assert.equal(cut.truncated,true);
  const broken=new FakeDir('');
  broken.addFile('bad.md','x');
  broken.children.get('bad.md').getFile=()=>Promise.reject(new Error('denied'));
  const bad=await snapshotWorkspace(broken);
  assert.equal(bad.files.length,0);
});

test('恢复错误分支：写入失败、空路径与同文件比较异常', async () => {
  const root=tree({'a.md':'x'});
  const entry={path:'a.md',kind:'text',size:1,text:'x'};
  const badRoot=new FakeDir('');
  badRoot.addFile('a.md','old');
  const badFile=badRoot.children.get('a.md');
  badFile.createWritable=()=>Promise.reject(new Error('quota'));
  const fail=await restoreWorkspaceSnapshot(badRoot,[{...entry,text:'new'}],{mode:'overwrite'});
  assert.equal(fail.failed,1);
  await assert.rejects(()=>writeWorkspaceEntry(root,'',entry),/路径为空/);
  const broken=tree({'a.md':'x'});
  broken.children.get('a.md').getFile=()=>Promise.reject(new Error('denied'));
  const preview=await previewWorkspaceRestore(broken,[entry]);
  assert.equal(preview.counts.conflict,1);
});

test('工作区快照：工具函数空值、坏目录与二进制差异', async () => {
  assert.equal(base64ToBytes('').length,0);
  assert.equal(bytesToBase64(null),'');
  assert.equal(normalizeSnapshotPath(null),'');
  assert.deepEqual(planWorkspaceRestore(null),[]);
  assert.deepEqual(planWorkspaceRestore([{path:'x'}]),[{path:'x',status:'new'}]);
  const badDir=new FakeDir('');
  badDir.values=async function*(){throw new Error('denied');};
  assert.deepEqual(await snapshotWorkspace(badDir),{files:[],truncated:false,bytes:0});
  const weird=new FakeDir('');
  weird.children.set('x.bin',{kind:'file',name:'x.bin',getFile:async()=>({})});
  const w=await snapshotWorkspace(weird);
  assert.equal(w.truncated,true);
  const root=new FakeDir('');
  await writeWorkspaceEntry(root,'bin/x.bin',{kind:'binary',b64:'AQI=',size:2});
  const bin=await root.children.get('bin').children.get('x.bin').getFile();
  bytesEq(new Uint8Array(await bin.arrayBuffer()),new Uint8Array([1,2]));
  const textRoot=new FakeDir('');
  await writeWorkspaceEntry(textRoot,'x.txt',{kind:'text',text:null,size:0});
  assert.equal(await textRoot.children.get('x.txt').getFile().then(f=>f.text()),'');
  const diff=tree({'p.png':new Uint8Array([1,2])});
  const pv=await previewWorkspaceRestore(diff,[{path:'p.png',kind:'binary',size:2,b64:'AQM='}]);
  assert.equal(pv.counts.conflict,1);
  assert.equal((await previewWorkspaceRestore(diff,null)).total,0);
  const def=await restoreWorkspaceSnapshot(new FakeDir(''),[]);
  assert.equal(def.written,0);
});

test('工作区快照：可选参数与空路径分支', async () => {
  assert.equal(isBinaryName(null),false);
  assert.equal(isBinaryName('A.PNG'),true);
  const root=tree({'assets':{__dir:true,files:{'x.png':new Uint8Array([1])}},'a.md':'a'});
  const noAssets=await snapshotWorkspace(root,{skipDirs:new Set(['assets'])});
  assert.deepEqual(noAssets.files.map(f=>f.path),['a.md']);
  const orphan=new FakeDir('');
  await writeWorkspaceEntry(orphan,'x.bin',{kind:'binary',size:0});
  bytesEq(new Uint8Array(await orphan.children.get('x.bin').getFile().then(f=>f.arrayBuffer())),new Uint8Array(0));
  const p1=await previewWorkspaceRestore(root,[{path:'',kind:'text',size:0,text:''}],{basePath:'base'});
  assert.equal(p1.total,1);
  const p2=await previewWorkspaceRestore(root,[{path:'a.md',kind:'text',size:1,text:'a'}]);
  assert.equal(p2.counts.same,1);
  assert.deepEqual(planWorkspaceRestore([],null,null),[]);
});


