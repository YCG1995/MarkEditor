import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const jsonPath = path.join(root, '.devin', 'user-journey-report.json');
const outDir = path.join(root, 'reports');
const outPath = path.join(outDir, 'user-journey-test-report.html');
const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8').replace(/^\uFEFF/, ''));
const buildPath = path.join(root, 'offline-markdown-editor.html');
let buildBytes = 0, buildSha = '—';
try {
  const buf = fs.readFileSync(buildPath);
  buildBytes = buf.length;
  buildSha = crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
} catch {}

const ESC = s => String(s == null ? '' : s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const checks = data.checks || [];
const categories = [];
for (const c of checks) {
  let g = categories.find(x => x.name === c.category);
  if (!g) { g = { name: c.category, checks: [] }; categories.push(g); }
  g.checks.push(c);
}
const pass = checks.filter(c => c.ok).length;
const fail = checks.length - pass;
const testCount = new Set(checks.map(c => c.testName || (c.category + '/' + c.name))).size;
const boolChecks = checks.filter(c => c.expected === '条件成立').length;
const boolNoDetail = checks.filter(c => c.expected === '条件成立' && !c.detail).length;
const boolAuto = checks.filter(c => c.autoEvidence).length;
const boolRatio = checks.length ? (boolChecks / checks.length * 100).toFixed(1) : '0.0';
const catInfo = {
  '启动与导航': '文件→新建、帮助→关于、视图→显示大纲、状态栏侧栏切换',
  '编辑与格式': '正文输入、Enter 换行、Ctrl+Z/Y、选区浮动工具栏、格式菜单、链接弹窗、源码模式往返',
  '剪贴板': '纯文本替换粘贴、富文本 HTML 粘贴、表格内部 Ctrl+V 多单元格粘贴',
  '表格': '插入表格弹窗 3×3、尺寸提示、表格工具栏加行/删列/删表',
  '图片': '向正文粘贴 PNG 文件、图片节点与 data URL 嵌入',
  '公式': '插入块公式、编辑器输入、Shift+Enter 提交',
  '查找与替换': '查找栏、匹配计数、下一条、全部替换',
  '设置与主题': '设置字号、GitHub Dark / GitHub Light 主题切换',
  '文件操作': '文件→保存（替换系统文件选择器，验证内容与文件名）',
  '导出': '文件→导出为 HTML；拦截下载并验证文件名、MIME 与正文内容',
  '命令面板': '打开面板、输入“加粗”过滤、点击/方向键执行',
  '多标签流程': '标签右键关闭右侧/其他/全部、Ctrl+T 新建、Ctrl+W 关闭、Ctrl+S 保存',
  '文件与保存': '打开文件选择器、另存为、自动保存到原句柄',
  '工作区': '打开工作区、文件树渲染、点击文件树加载文档',
  '文件工作区': '刷新文件树同步外部新增/删除；右键删除文件与文件夹进回收站、恢复、彻底删除、清空；导入本地备份追加标签与恢复工作区、冲突预览覆盖、损坏备份拒绝；取消选择/无工作区/跨工作区/损坏记录等失败保护',
  '版本与备份': '创建快照、版本列表、预览、恢复、本地备份结构、导出后再次导入闭环',
  '书签与折叠': '块书签、书签列表、下一个、清空、标题折叠与全部展开',
  '插入入口': '日期时间、分割线、目录 [TOC] 及标题列表、Mermaid 菜单插入、减少列表缩进',
  '系统入口': 'F11 全屏请求、无边框窗口 window.open、安装引导与不支持时降级',
  '视图与大纲': '专注、打字机、只读、窄/标准/宽/全屏页宽、放大缩小、右侧大纲、拼写检查、标题自动编号与起始级别',
  '检查与组件': 'Markdown 检查与全部修复、表格右键增强、Mermaid 编辑提交',
  '模板与打印': '模板面板应用、文件菜单打印、打印设置注入与 window.print 调用',
  '异常操作': '取消关闭脏标签、取消另存为、外部修改覆盖取消、损坏/超量备份拒绝、Mermaid 语法错误降级恢复、只读保护、未闭合围栏、列数不齐表格、取消模板应用',
  '操作顺序': '加粗/删除/粘贴/源码 24 种全排列、删除/粘贴/撤销/源码 24 种全排列、源码编辑撤销重做、跨源码表格复制粘贴、多标签历史隔离',
  '格式光标': '光标置于段落、H1-H6、粗体、斜体、删除线、高亮、行内代码、链接、引用、无序/有序/任务/嵌套列表、代码块、表格单元格/表头、标题内粗体、列表内斜体、引用内行内代码、表格内粗体，各执行三种顺序',
  '代码块变体': '无语言、Python、Bash、JSON、HTML、CSS、SQL、YAML、TypeScript、波浪线、缩进、引用内、列表内、含空行、含反引号、含制表符共 16 种代码块，各执行三种顺序',
  '特殊围栏': 'markmap、wavedrom、chart、function_plot 的编辑框提交、源码往返、撤销恢复；Mermaid 在“检查与组件”域覆盖',
  '表格变体': '基本表格、列对齐、无外侧竖线、转义竖线、单元格行内格式、空单元格、单列、18 列宽表、CJK 长内容、单元格内换行共 10 种语法，各自渲染、行列、特征与源码往返，并各执行三种粘贴/撤销/重做/源码顺序',
  '表格操作': '整列对齐、resize 4×2、行下移/列右移及撤销、区域粘贴自动扩行列、TSV 引号换行、HTML colspan、CSV 引号逗号换行导入（API 与表格工具栏文件选择）、18 列宽表内部滚动、引用内表格加行',
  '标签切换': '点击标签切换内容/活动态、编辑器与源码区 Ctrl+Tab/Ctrl+Shift+Tab、方向键/Home/End/Enter/Space/Delete 键盘模型、关闭活动/末标签邻接、中键关闭非活动、各标签模式/光标/脏标记隔离、溢出滚动、新建按钮与连续切换',
  '搜索入口': 'Ctrl+P 快速打开文件名、Ctrl+Shift+F 内容搜索、AND 多关键词、预览高亮、scope/大小写切换、ArrowUp/Down 选择、Enter 打开结果、无工作区提示与 Escape 关闭',
  '导出与复制': '文件→导出 .docx / .doc / 可编辑 HTML；编辑→复制为富文本（整篇/选区/Ctrl+Alt+C）；文件→复制 Markdown 源码（渲染态/源码态）；导出文件重新打开正文恢复且不继承主应用标签会话',
  'P0 数据安全': '异常退出恢复摘要/版本历史/保留；工作区右键重命名（含嵌套目录与活动文件路径/handle 同步）、新建、副本、属性、复制路径、新窗口、上下移；最近工作区/文件菜单打开、丢弃确认、权限拒绝、清除与失效清理',
  'P1 全入口': '设置面板图片策略/目录/路径、打印纸张/方向/字号/图片宽度/页边距/Front Matter/页眉页脚、自动草稿/自动保存、编辑器字号/行高/字体与恢复默认；资源管理器扫描引用/未引用/缺失、删除到回收站、刷新、只读保护、无工作区与 Ctrl+Alt+R；快捷键搜索、改键、冲突提示、持久化、单项/全部恢复默认与实际执行',
  'P2 长尾': '特殊围栏四个插入菜单生成/渲染/源码/编辑框；动作栏、隐藏图片、非当前块模糊、侧栏、右纲四种数据源与灯箱；多标签会话保存/污染后恢复；自动保存无感写盘、开关生效、外部修改暂停与手动恢复',
  'P3 菜单长尾': '文件打开/另存为/版本历史/模板/刷新文件树/欢迎文档；光标历史、8 种文本转换、7 种文字样式、换行符与行内格式；H1-H6、任务列表、缩进、解包、表格增强；文件树/大纲、静态标记、图片表格与列表折叠、书签、缩放、编号起始',
  'P3 稳定性': '3000 段大文档加载/末块编辑/撤销；22 标签与 editorRoot LRU；localStorage 配额转 IndexedDB、按 docId 会话恢复、外部拖入 Markdown、文件与目录选择器降级',
  'P3 视觉排版': '代码块默认横向滚动与固定行号 gutter、切到自动换行后长链接折行与折行起点对齐、行号数量；中文加粗标签 strong 渲染与默认隐藏标记',
};
const suiteDefs = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'regression-suites.json'), 'utf8'));
let countData = { suites: {}, generatedAt: '', gitSha: '', platform: '' };
try {
  countData = JSON.parse(fs.readFileSync(path.join(root, '.devin', 'regression-counts.json'), 'utf8').replace(/^\uFEFF/, ''));
} catch { /* 未采集时全部标记为未采集 */ }
const regression = suiteDefs.map(s => {
  const m = (countData.suites || {})[s.id];
  return {
    id: s.id, name: s.name, cmd: s.cmd, desc: s.desc,
    count: m && m.count != null ? m.count : null,
    status: m ? (m.status || 'unknown') : 'unmeasured',
  };
});
const measuredSuites = regression.filter(r => r.count != null);
const regressionTotal = measuredSuites.reduce((n, r) => n + r.count, 0);
const unmeasured = regression.filter(r => r.count == null);
const collectedAt = countData.generatedAt
  ? new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(countData.generatedAt))
  : '未采集';
const totalChecks = regressionTotal + checks.length;

function caseHtml(c, i) {
  const exp = c.expected === '' || c.expected == null ? '（空）' : c.expected;
  const act = c.actual === '' || c.actual == null ? '（空）' : c.actual;
  return `<article class="case ${c.ok ? 'is-pass' : 'is-fail'}" data-text="${ESC([c.category, c.testName, c.name, c.steps, exp, act].join(' '))}">
    <div class="case-head"><span class="pill ${c.ok ? 'pass' : 'fail'}">${c.ok ? 'PASS' : 'FAIL'}</span>${c.expected === '条件成立' ? `<span class="pill bool" title="${c.autoEvidence ? '布尔判定，附自动运行态快照' : '布尔判定，附显式证据'}">布尔</span>` : ''}<span class="case-name">${ESC(c.name)}</span><span class="case-no">#${String(i + 1).padStart(2, '0')}</span></div>
    <div class="case-flow">流程：${ESC(c.testName || '—')}</div>
    <div class="case-grid">
      <div><label>用户操作</label><p>${ESC(c.steps || '—')}</p></div>
      <div><label>预期</label><p>${ESC(exp)}</p></div>
      <div><label>实际</label><p>${ESC(act)}</p></div>
    </div>
  </article>`;
}

const categoryHtml = categories.map((g, gi) => {
  const cpass = g.checks.filter(c => c.ok).length;
  return `<details class="cat" open>
    <summary><span class="cat-index">${String(gi + 1).padStart(2, '0')}</span><span class="cat-name">${ESC(g.name)}</span><span class="cat-meta">${cpass}/${g.checks.length} PASS</span></summary>
    <div class="cat-body">${g.checks.map(caseHtml).join('')}</div>
  </details>`;
}).join('');

const coverageRows = categories.map(g => {
  const cpass = g.checks.filter(c => c.ok).length;
  return `<tr><td><strong>${ESC(g.name)}</strong></td><td>${ESC(catInfo[g.name] || '')}</td><td class="num">${g.checks.length}</td><td class="num ok">${cpass}</td><td class="num ${g.checks.length - cpass ? 'bad' : ''}">${g.checks.length - cpass}</td></tr>`;
}).join('');

const menuRows = [
  ['文件', '新建、打开/刷新工作区、回收站、保存、另存为、导入/导出本地备份、导出 HTML/.docx/.doc/可编辑 HTML、复制 Markdown', '—', '真实系统文件选择器、下载落盘、打印对话框'],
  ['编辑', '撤销/重做、查找、全部替换、命令面板、拼写检查、Ctrl+P 快速打开、Ctrl+Shift+F 工作区搜索、复制为富文本 / Ctrl+Alt+C', '—', '—'],
  ['视图', '侧栏、显示大纲、源码、主题、专注、打字机、只读、窄/宽/全屏页宽、放大缩小、右侧大纲、书签折叠、标题自动编号与起始级别、F11 全屏请求、无边框窗口', '标题编号/列表折叠已纳入用户旅程', '真实浏览器全屏与窗口管理需人工验收'],
  ['标签', '点击切换、Ctrl+Tab/Shift+Tab、方向键/Home/End/Enter/Space/Delete、中键关闭、关闭邻接、模式/光标/脏标记隔离、Ctrl+T/W/S', '标签矩阵 44 项提供底层基线', '—'],
  ['插入/组件', '表格、公式块、Mermaid 菜单插入与编辑、表格右键增强、日期时间、分割线、目录、减少缩进、CSV 文件导入', '围栏增强、表格矩阵提供底层基线', '图片选择器、真实系统文件选择器'],
  ['模板与打印', '模板面板应用、打印设置注入', '设置/主题由 UI 基线覆盖', '原生打印对话框'],
].map(([menu, direct, indirect, native]) => `<tr><td><strong>${ESC(menu)}</strong></td><td>${ESC(direct)}</td><td>${ESC(indirect)}</td><td>${ESC(native)}</td></tr>`).join('');

const regressionRows = regression.map(r => {
  const n = r.count == null ? '—' : r.count;
  const verdict = r.count == null
    ? (r.status === 'skipped' ? '<span class="muted">未执行</span>' : '<span class="muted">未采集</span>')
    : (r.status === 'failed' ? '<span class="bad">运行失败</span>' : '<span class="ok">实测通过</span>');
  return `<tr><td><strong>${ESC(r.name)}</strong></td><td><code>${ESC(r.cmd)}</code></td><td class="num">${n}</td><td class="num">${verdict}</td><td>${ESC(r.desc)}</td></tr>`;
}).join('');

const checkedAt = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}).format(new Date());

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MarkEditor 用户操作测试报告</title>
<style>
:root{--ink:#14213d;--muted:#5b6b84;--line:#dbe3ef;--bg:#f3f6fb;--card:#fff;--blue:#2563eb;--green:#0f9d58;--red:#d93025;--amber:#b7791f;--navy:#0b1b3a}
*{box-sizing:border-box}
body{margin:0;background:linear-gradient(180deg,#eef3fb 0,#f7f9fd 420px,#f7f9fd 100%);color:var(--ink);font:14px/1.65 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.hero{background:radial-gradient(1200px 500px at 80% -20%,#2b5db8 0,transparent 60%),linear-gradient(135deg,#0b1b3a,#12326b 60%,#17478f);color:#fff;padding:44px 28px 38px;border-bottom:4px solid #5b8def}
.hero-inner{max-width:1180px;margin:0 auto}
.eyebrow{font-size:12px;letter-spacing:.18em;color:#a9c4ff;font-weight:700;text-transform:uppercase}
h1{font-size:40px;line-height:1.2;margin:8px 0 12px;letter-spacing:-.02em}
.hero p{max-width:820px;color:#d9e7ff;font-size:15px;margin:0}
.meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px;color:#dbeafe;font-size:12px}
.meta span{border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:5px 11px;background:rgba(255,255,255,.08)}
main{max-width:1180px;margin:0 auto;padding:24px 28px 60px}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:-24px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 16px;box-shadow:0 10px 28px rgba(15,35,80,.07)}
.kpi .num{font-size:31px;font-weight:800;letter-spacing:-.04em}
.kpi .label{color:var(--muted);font-size:12px;margin-top:2px}
.kpi .num.green{color:var(--green)}.kpi .num.blue{color:var(--blue)}.kpi .num.amber{color:var(--amber)}
.verdict{display:grid;grid-template-columns:1fr auto;gap:20px;align-items:center;background:#ecfdf3;border:1px solid #b7ebc6;border-radius:14px;padding:18px 20px;margin:18px 0 6px}
.verdict h2{margin:0 0 4px;font-size:18px;color:#0b5d2a}
.verdict p{margin:0;color:#25603b;font-size:13px}
.seal{border:2px solid #0f9d58;color:#0f9d58;border-radius:10px;padding:8px 12px;font-weight:800;transform:rotate(-4deg);white-space:nowrap;font-size:13px}
section{margin-top:28px}
.sec-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:10px}
h2{font-size:22px;margin:0;letter-spacing:-.02em}
.note{color:var(--muted);font-size:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:0 6px 20px rgba(15,35,80,.045);padding:18px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:9px 10px;border-bottom:1px solid #edf1f7;vertical-align:top;text-align:left}
th{color:#42516b;font-weight:700;background:#f8fafd;font-size:12px;letter-spacing:.03em}
tr:last-child td{border-bottom:0}
.num{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.pill.bool{background:#eef2f7;color:#5a6b86;font-weight:600}
.num.ok{color:var(--green);font-weight:700}.num.bad{color:var(--red);font-weight:700}
code{background:#f1f5fb;color:#164e9b;padding:1px 5px;border-radius:5px;font:12px/1.4 Consolas,"Cascadia Code",monospace}
.kv{display:grid;grid-template-columns:190px 1fr;gap:8px 20px;font-size:13px}
.kv dt{color:var(--muted)}.kv dd{margin:0;word-break:break-all}
.hash{font:11px/1.5 Consolas,"Cascadia Code",monospace;color:#4d5f7c}
.finding{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.finding .box{border-radius:12px;padding:15px;border:1px solid var(--line);background:#fff}
.finding .box h3{margin:0 0 7px;font-size:15px}
.finding .bug{background:#fff8f1;border-color:#f3d1a8}
.finding .fix{background:#effcf4;border-color:#b9e8c9}
.finding .box p{margin:0;color:#3e5068;font-size:13px}
.finding .box .small{font-size:12px;color:var(--muted);margin-top:8px}
.toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0 14px}
input[type=search]{flex:1 1 240px;min-width:200px;padding:10px 13px;border:1px solid #cdd8e8;border-radius:10px;font:13px inherit;outline:none;background:#fff}
input[type=search]:focus{border-color:#5b8def;box-shadow:0 0 0 3px #dbe7ff}
.hint{color:var(--muted);font-size:12px}
.subhead{margin:22px 0 7px;font-size:14px;font-weight:700;color:#31425f}
.subhead .hint{font-weight:400;margin-left:7px}
details.cat{background:#fff;border:1px solid var(--line);border-radius:12px;margin:9px 0;overflow:hidden}
details.cat summary{display:flex;align-items:center;gap:10px;padding:13px 16px;cursor:pointer;background:#f8fafd;list-style:none}
details.cat summary::-webkit-details-marker{display:none}
.cat-index{font:11px/1 Consolas,monospace;color:#7a8ba8;background:#eaf1fb;border-radius:5px;padding:6px}
.cat-name{font-weight:700}.cat-meta{margin-left:auto;color:var(--green);font-weight:700;font-size:12px}
.cat-body{padding:4px 10px 10px}
.case{border-left:3px solid #10b981;background:#fff;border-radius:8px;margin:8px 0;padding:10px 12px}
.case.is-fail{border-left-color:#ef4444;background:#fff7f7}
.case-head{display:flex;align-items:center;gap:9px}
.pill{font:10px/1.1 Consolas,monospace;font-weight:800;letter-spacing:.05em;padding:5px 7px;border-radius:5px;color:#fff;background:#0f9d58}
.pill.fail{background:#d93025}
.case-name{font-weight:700;font-size:13px}
.case-flow{color:#6b7c96;font-size:11.5px;margin:3px 0 0 2px}
.case-no{margin-left:auto;color:#9aa8bd;font:11px/1 Consolas,monospace}
.case-grid{display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:12px;margin-top:8px}
.case-grid label{display:block;color:#7a8ba8;font-size:11px;font-weight:700;letter-spacing:.05em;margin-bottom:2px}
.case-grid p{margin:0;color:#33445f;font-size:12.5px;white-space:pre-wrap;word-break:break-word;max-height:110px;overflow:auto}
.limit-table td:first-child{width:25%;font-weight:700}
.footer{margin-top:40px;color:#8b99ae;font-size:12px;border-top:1px solid var(--line);padding-top:16px}
@media(max-width:800px){h1{font-size:30px}.kpis{grid-template-columns:repeat(2,1fr)}.verdict{grid-template-columns:1fr}.seal{display:none}.case-grid{grid-template-columns:1fr}.finding{grid-template-columns:1fr}.kv{grid-template-columns:1fr}.hero{padding:32px 18px}main{padding:18px}}
@media print{body{background:#fff}.hero{background:#0b1b3a !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}details.cat{break-inside:avoid}.case{break-inside:avoid}main{padding:10px}.kpis{margin-top:10px}input{display:none}}
</style>
</head>
<body>
<header class="hero"><div class="hero-inner">
  <div class="eyebrow">MarkEditor · User Operation Test</div>
  <h1>用户视角端到端测试报告</h1>
  <p>从用户路径出发：点菜单、选文本、按快捷键、粘贴内容、插表格、插公式、查找替换、切源码、改设置、导出文件。断言以 DOM、序列化文本和可见样式为准；系统文件选择器、剪贴板、打印、全屏等通过受控替代验证，不等同于原生落盘/系统对话框验收。</p>
  <div class="meta"><span>版本 v${ESC(data.version)}</span><span>自包含构建 ${buildBytes.toLocaleString()} B</span><span>Chromium headless</span><span>${ESC(checkedAt)}</span><span>测试页 iframe</span></div>
</div></header>
<main>
  <section class="kpis" aria-label="关键指标">
    <div class="kpi"><div class="num green">${pass}/${checks.length}</div><div class="label">用户旅程检查通过</div></div>
    <div class="kpi"><div class="num blue">${categories.length}</div><div class="label">用户操作域</div></div>
    <div class="kpi"><div class="num ${fail ? 'amber' : 'green'}">${fail}</div><div class="label">失败项</div></div>
    <div class="kpi"><div class="num blue">${ESC(data.duration)}s</div><div class="label">用户旅程执行耗时</div></div>
    <div class="kpi"><div class="num ${unmeasured.length ? 'amber' : 'green'}">${regressionTotal.toLocaleString()}</div><div class="label">既有回归实测项（${measuredSuites.length}/${regression.length} 套件）</div></div>
    <div class="kpi"><div class="num blue">${boolRatio}%</div><div class="label">布尔断言占比（${boolChecks} 项：显式证据 ${boolChecks - boolAuto}、自动快照 ${boolAuto}、无证据 ${boolNoDetail}）</div></div>
  </section>

  <div class="verdict">
    <div><h2>结论：${fail ? '存在失败项，需修复后复测' : '用户旅程断言全部通过'}</h2><p>本次实际执行 ${checks.length} 项用户旅程检查，${pass} 项通过${fail ? `，${fail} 项待修复` : ''}；覆盖 ${categories.length} 个操作域；其中 ${boolChecks} 项为布尔判定（占 ${boolRatio}%）：${boolChecks - boolAuto} 项带显式数值证据，${boolAuto} 项在断言时自动抓取运行态快照（可见弹窗与按钮数、菜单/大纲/侧栏可见性、块数、字符数、标签数、焦点），无证据 ${boolNoDetail} 项。既有回归另行采集：${measuredSuites.length}/${regression.length} 个套件实测合计 ${regressionTotal.toLocaleString()} 项${unmeasured.length ? `，${unmeasured.map(r => ESC(r.name)).join('、')} 在本环境未执行，报告不给数字` : ''}（采集时间 ${collectedAt}）；这些计数来自套件实际运行输出，不并入本轮用户旅程通过数。新增补测聚焦多标签、文件/工作区、版本/备份、书签/折叠、视图/大纲、检查/组件、模板/打印、取消/拒绝/损坏数据等异常路径，以及复制、粘贴、撤销、重做、源码切换的操作顺序矩阵；进一步把同一组操作放进 25 种块级/行内格式与嵌套格式的光标上下文中复测，补齐 16 种代码块变体与 4 类特殊围栏，新增 10 种表格语法变体与 10 类表格增强操作，并对每种语法执行三种粘贴/撤销/重做/源码顺序。</p></div>
    <div class="seal">${pass} / ${checks.length} PASS</div>
  </div>

  <section id="coverage">
    <div class="sec-head"><h2>01 · 用户操作覆盖矩阵</h2><span class="note">按用户入口拆分，不是按源码模块拆分</span></div>
    <div class="card">
      <table>
        <thead><tr><th>操作域</th><th>本轮直接覆盖的用户入口</th><th class="num">检查</th><th class="num">通过</th><th class="num">失败</th></tr></thead>
        <tbody>${coverageRows}</tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">说明：菜单长尾命令（如分栏缩放、最近文件）、真实系统文件选择器、真实剪贴板、拖拽/IME 不强行伪装成自动化通过；它们由专项回归或下方“不可自动化边界”单独说明。</p>
      <div class="subhead">菜单一级入口覆盖 <span class="hint">直接覆盖 / 专项回归 / 原生限制分开标注</span></div>
      <table>
        <thead><tr><th>菜单</th><th>本轮直接覆盖</th><th>专项或间接覆盖</th><th>原生/长尾限制</th></tr></thead>
        <tbody>${menuRows}</tbody>
      </table>
    </div>
  </section>

  <section id="findings">
    <div class="sec-head"><h2>02 · 本轮补测范围</h2><span class="note">${testCount} 条操作流程 · ${checks.length} 项断言，全部来自本轮运行</span></div>
    <div class="finding">
      <div class="box fix"><h3>本轮覆盖 ${testCount} 条操作流程</h3><p>多标签右键与快捷键、打开/另存为/自动保存、工作区文件树、版本快照/预览/恢复、本地备份、书签、标题折叠、视图模式、右侧大纲、Markdown 检查、表格右键、Mermaid 编辑、模板与打印；并补入取消关闭/另存为、外部修改覆盖取消、损坏备份拒绝、只读保护、异常 Markdown 等失败路径，以及 48 组四操作全排列、跨模式/跨标签顺序边界，和 25 种格式光标 × 3 种顺序的 75 组格式内组合；另补 16 种代码块 × 3 种顺序的 48 组，markmap/wavedrom/chart/function_plot 特殊围栏的编辑、源码往返与撤销，10 种表格语法 × 3 种操作顺序、10 类表格增强操作（对齐、resize、行列移动、区域/TSV/HTML/CSV 粘贴、宽表滚动、引用内加行），12 条标签切换流程（点击、Ctrl+Tab、键盘模型、关闭邻接、模式/光标/脏标记隔离、溢出滚动），以及 4 条搜索入口流程（Ctrl+P/Ctrl+Shift+F、AND 多关键词、scope/大小写、结果打开）。</p><div class="small">本轮实际执行 ${checks.length} 项断言、${testCount} 条流程、${categories.length} 个操作域；数字取自测试页返回的逐项记录，不使用历史基数推算。</div></div>
      <div class="box bug"><h3>补上的测试盲区</h3><p>旧版用户旅程未触达多标签生命周期、真实文件句柄、工作区、版本恢复、备份结构、视图模式与组件编辑。本次用 fake handle、fake directory 和固定 fixture 补齐，全部可在一次运行中回归。</p><div class="small">实现复用 p1n/p1d/p1f 的 fake handle 与 fixture 模式。</div></div>
    </div>
  </section>

  <section id="details">
    <div class="sec-head"><h2>03 · 逐项用户旅程结果</h2><span class="note">可按关键词过滤；每条都保留操作、预期与实际</span></div>
    <div class="toolbar"><input id="filter" type="search" placeholder="筛选：表格、粘贴、查找、主题、命令面板…" aria-label="筛选测试项"><span class="hint" id="count">${checks.length} 项</span></div>
    <div id="cases">${categoryHtml}</div>
  </section>

  <section id="regression">
    <div class="sec-head"><h2>04 · 既有回归实测计数</h2><span class="note">采集于 ${collectedAt}；未采集的套件不显示数字</span></div>
    <div class="card">
      <table>
        <thead><tr><th>套件</th><th>入口</th><th class="num">检查</th><th class="num">通过</th><th>覆盖</th></tr></thead>
        <tbody>${regressionRows}
          <tr style="background:#f8fafd"><td><strong>合计</strong></td><td><code>npm test</code></td><td class="num"><strong>${regressionTotal.toLocaleString()}</strong></td><td class="num">${measuredSuites.length}/${regression.length}</td><td>仅合计已实测套件；未采集项不计入</td></tr>
        </tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">本次用户旅程执行 <strong>${checks.length}</strong> 项；上表计数由 <code>npm run collect:regression</code> 逐个运行套件并从输出解析，${unmeasured.length ? `未采集：${unmeasured.map(r => ESC(r.name)).join('、')}（PowerShell 套件需在 Windows 执行）` : '全部套件均已实测'}。用户旅程不并入 <code>npm test</code>，避免改变既有回归口径。</p>
    </div>
  </section>

  <section id="limits">
    <div class="sec-head"><h2>05 · 不可自动化边界</h2><span class="note">这些不是“没测”，而是需要真实桌面/系统权限</span></div>
    <div class="card">
      <table class="limit-table">
        <thead><tr><th>边界</th><th>本轮处理方式</th></tr></thead>
        <tbody>
          <tr><td>系统文件/文件夹选择器</td><td>用 fake handle / fake directory 验证打开文件、另存为、自动保存、工作区文件树的应用逻辑；真实系统 picker 与权限弹窗仍需人工验收。</td></tr>
          <tr><td>系统剪贴板</td><td>通过合成 <code>ClipboardEvent</code> + <code>DataTransfer</code> 验证应用逻辑；操作系统级复制/粘贴与权限弹窗未执行。</td></tr>
          <tr><td>打印 / 全屏 / 无边框窗口</td><td>已通过文件菜单 spy <code>window.print</code> 并验证 <code>#temp-print-settings</code>，F11 验证 <code>requestFullscreen</code> 请求，无边框窗口验证 <code>window.open</code> 参数；原生打印对话框、真实全屏与窗口管理仍需人工验收。</td></tr>
          <tr><td>安装为应用 / PWA</td><td>验证安装引导弹窗、无安装事件时的隐藏按钮与手动安装提示；真实 <code>beforeinstallprompt</code>、浏览器安装确认与离线启动仍需 HTTPS 环境人工验收。</td></tr>
          <tr><td>下载落盘</td><td>导出 HTML 与本地备份验证到生成 Blob/提示，下载锚点被拦截；真实文件落盘仍需人工验收。</td></tr>
          <tr><td>拖拽 / 输入法 / 触摸手势</td><td>未自动模拟；移动端布局与触摸目标已由 <code>test:mobile</code> 覆盖。</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="reproduce">
    <div class="sec-head"><h2>06 · 测试环境与复现</h2><span class="note">报告由测试页 JSON 自动生成</span></div>
    <div class="card">
      <dl class="kv">
        <dt>应用版本</dt><dd>v${ESC(data.version)}（随本次补测更新）</dt>
        <dt>测试产物</dt><dd>自包含构建 ${buildBytes.toLocaleString()} B；SHA256 <span class="hash">${buildSha}</span></dd>
        <dt>运行环境</dt><dd>${ESC(data.environment?.userAgent || 'Chromium headless')}</dd>
        <dt>测试容器</dt><dd>桌面宽度 iframe，加载 <code>offline-markdown-editor.html</code>；用户事件由测试页合成</dd>
        <dt>用户旅程</dt><dd><code>npm run test:user-journey</code>（Windows PowerShell）或 <code>node tests/run-test-cdp.mjs --file user-journey.test.html --name user-journey</code></dd>
        <dt>回归基线</dt><dd>实测 ${measuredSuites.length}/${regression.length} 套件，合计 ${regressionTotal.toLocaleString()} 项（${collectedAt}）</dd>
        <dt>报告文件</dt><dd><code>reports/user-journey-test-report.html</code></dd>
      </dl>
    </div>
  </section>

  <div class="footer">MarkEditor 用户操作测试 · 自动化测试报告 · 生成于 ${ESC(checkedAt)}（Asia/Shanghai）<br>测试结论仅代表本轮自动化覆盖；原生系统交互请按“不可自动化边界”进行人工验收。</div>
</main>
<script>
const input=document.getElementById('filter');
const cases=[...document.querySelectorAll('.case')];
const cats=[...document.querySelectorAll('details.cat')];
const count=document.getElementById('count');
function applyFilter(){
  const q=(input.value||'').trim().toLowerCase();
  let shown=0;
  cases.forEach(el=>{
    const hit=!q||el.dataset.text.toLowerCase().includes(q);
    el.style.display=hit?'':'none'; if(hit)shown++;
  });
  cats.forEach(d=>{
    const visible=[...d.querySelectorAll('.case')].some(x=>x.style.display!=='none');
    d.style.display=visible?'':'none';
    if(q&&visible)d.open=true;
  });
  count.textContent=shown+' / '+cases.length+' 项';
}
input.addEventListener('input',applyFilter);
</script>
</body>
</html>`;
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(JSON.stringify({ outPath, bytes: Buffer.byteLength(html), checks: checks.length, pass, fail }, null, 2));
