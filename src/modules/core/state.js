/* core/state.js — 全局可变状态与 persistedMd 绑定。 */

export const State={
  composing:false, pending:null, activeBlock:null, lastCaret:null, handledEnterInBeforeInput:false, editingMath:null, editingImg:null,
  theme:'github-light', zoom:1, filename:'untitled.md',
  tabSize:4, lineNumbers:true,
  sourceMode:false, focusMode:false, typewriter:false,
  // P0 阅读视图：只读、隐藏图片、非当前块模糊、右侧大纲、页面宽度像素值
  view:{readOnly:false,noImage:false,blur:false,rightOutline:false,rightTab:'headings'},
  pageWidthPx:null,
  savedTimer:null, pageWidth:'standard',
  hn:{enabled:false,startLevel:1},
  dirty:false, rev:0, lastSavedMd:null, draftErrorShown:false, imageUrls:new Set(), imageUrlCache:new Map(),
  // P2 保存序号：并发保存时，只有最新完成的写盘可以更新 lastSavedMd/dirty
  saveSeq:0, saveCompletedSeq:0,
  referenceDefinitions:[],
  workspaceRoot:null, dirHandle:null, fileHandle:null, currentPath:'', expandedDirs:new Set(), workspaceWritable:false, workspaceFiles:[], workspaceIndexTruncated:false,
  imageClipboard:'',cellClipboard:null,spellcheck:false,outlineMaxLevel:6,outlineCollapsed:new Set(),outlineDefaultCollapsed:null,
  _serCache:null, _serDirty:true,
  _astSource:null, _astExport:false, _astEngine:false,
  // 数据安全：磁盘自动保存与外部修改检测
  autoSaveTimer:null, autosavePaused:false, lastSavedMtime:0, lastAutoSaveAt:0,
  // 文件编码/换行：打开时记录，保存时原样还原
  eol:'lf', encoding:'utf-8',
};

let _persistedMd=()=>'';
export function bindPersistedMd(fn){_persistedMd=fn;}
export function persistedMd(){return _persistedMd();}

/* P2 保存乱序：每次真正开始写盘前取号；写盘完成时只有序号不小于已提交序号才允许更新状态。
   旧保存晚完成时不会覆盖新保存的 lastSavedMd，也不会把新输入误标为已保存。 */
export function nextSaveSeq(){State.saveSeq=(State.saveSeq||0)+1;return State.saveSeq;}
export function saveSeqStillCurrent(seq){return seq==null||seq>=(State.saveCompletedSeq||0);}
export function commitSaveSeq(seq){
  if(seq==null)return true;
  if(seq<=(State.saveCompletedSeq||0))return seq===(State.saveCompletedSeq||0);
  State.saveCompletedSeq=seq;return true;
}