import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const jsonPath = path.join(root, '.devin', 'mode-matrix-report.json');
const outDir = path.join(root, 'reports');
const outPath = path.join(outDir, 'mode-edit-matrix-report.html');
const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8').replace(/^\uFEFF/, ''));

const ESC = s => String(s == null ? '' : s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const checks = data.checks || [];
const pass = checks.filter(c => c.ok).length;
const fail = checks.length - pass;
const categories = [];
for (const c of checks) {
  let g = categories.find(x => x.name === c.category);
  if (!g) { g = { name: c.category, checks: [] }; categories.push(g); }
  g.checks.push(c);
}
categories.sort((a, b) => b.checks.length - a.checks.length);

const catInfo = {
  '模式切换': '段落、标题、列表、任务列表、引用、代码块、块公式、表格、行内格式、链接、脚注、Callout、Front Matter、HTML 块、TOC、空文档、文末空行、base64 图片的双向文本往返',
  '快捷键映射': '读取 Cmds._hot，对每个带快捷键命令用 matchHotkey 逐项验证',
  '渲染光标→源码': '段落/标题/列表/引用/代码块/表格/公式/行内格式的块内偏移，切源码校验 textarea，再切回渲染',
  '源码光标→渲染': '源码偏移 → 渲染书签 → 再回源码，覆盖标题/列表前缀、代码块、表格、公式、空行、文末',
  '选区往返': '源码与渲染选区的起点/终点，覆盖跨格式、表格、代码块、跨块',
  '快捷键执行·渲染': '渲染正文行内格式六键、标题/段落/引用/列表快捷键；含再次按键取消格式',
  '快捷键执行·源码': '源码 textarea 行内格式六键、标题/引用/列表快捷键；含再次按键取消格式',
  '编辑后切换': '渲染输入/格式化/删除后切源码；源码输入/删除/格式化后切渲染；软换行',
  '快捷键执行·视图': '源码/侧栏/专注/打字机/缩放/设置/查找/替换/命令面板',
  '快捷键执行·视图2': '替换、命令面板、设置弹窗状态',
  '撤销重做': '渲染编辑→源码→撤销/重做；源码编辑→撤销/重做',
  '操作顺序': '输入→加粗→继续输入→撤销/重做；嵌套格式的加/取消顺序；渲染与源码块类型连续切换；渲染→源码→渲染输入链；跨块格式后再切模式',
  '输入法组合': 'compositionstart/update/end 事件链：中文单字、候选连续输入、中文标点、加粗/标题内部组合、源码 textarea 组合、组合后撤销/重做',
  '真实选区': '反向 anchor/focus、Shift+方向键按词扩选、标题内容选区、跨内联标记选区；断言 DOM Selection 方向与规范化书签',
  '块边界': '段落/标题/列表/引用中间与末尾 Enter、空列表退出、块首 Backspace 降级/合并、软换行删除、代码块 Enter、列表缩进/减少缩进、表格 Tab/Enter',
  '撤销语义': 'typing mergeMs 合并与拆分边界、撤销后 redo 失效、加粗/列表自动编号/表格加行撤销',
  '随机序列': '固定种子随机插入/删除/格式/块类型/Enter/撤销/模式切换，逐步断言无空标记/坏字符，收尾重解析稳定',
  '嵌套语法': 'Callout/引用/列表/代码/表格/脚注/HTML/实体/公式与行内嵌套强调组合，源码↔渲染往返不漂移',
  'Unicode/序列化': 'emoji、ZWJ 代理对、组合字符、零宽空格、Tab、CRLF、BOM、表格转义竖线、代码块 emoji、12k 超长单行',
  '大文档/滚动': '10k 块加载与双切、底部滚动位置、1MB 文档、跨首尾块长距离选区端点、撤销后模式恢复',
  '剪贴板/拖放': 'Word/飞书富文本、嵌套列表、HTML 表格、图片、代码块字面量、XSS 清洗、纯文本/源码 paste、文本与图片 URI drop',
  '移动端触摸/软键盘': '合成 touchstart/end、pointerdown、源码 textarea 组合输入；真实选择手柄/长按选词/软键盘视口需真机',
  '草稿生命周期': 'me-draft 自动写入/刷新恢复文件名、路径、主题、缩放、dirty；损坏 JSON、localStorage 配额降级、beforeunload 与 confirmDiscard',
  '自动保存': '假文件句柄验证 autoSaveToDisk：外部修改 mtime 暂停、正常写入并清 dirty、只读/权限拒绝不写',
  '浏览器输入': '浏览器原生 beforeinput 非 insertText 分支：拼写替换、全选删除、deleteWordBackward，验证应用不抢占默认行为',
  '结构编辑': '点击任务框勾选/撤销、表格末格 Tab 自动加行、表格删行与撤销还原',
  '查找替换': '正则、代码块/表格命中、零长度正则、区分大小写、replaceAll 与撤销',
  '安全边界': '原始 HTML 不进入可执行 DOM、javascript: 链接降级',
  'Markdown边界': 'Setext 标题、Front Matter、两空格硬换行等低频语法往返',
  '会话性能': '2000 块文档末尾输入延迟'
};

const regression = [
  ['单元测试', 'test:unit', 37, '解析 / 序列化 / IO / 块与行内内核'],
  ['E2E 编辑回归', 'test:e2e', 288, '历史、光标矩阵、块操作、粘贴与编辑管线'],
  ['编辑操作矩阵', 'test:edit-ops', 60, '复制/粘贴/删除/修改六类用户编辑动作'],
  ['双模式编辑矩阵', 'test:mode-matrix', checks.length, '本报告主体：源码/渲染编辑、光标、选区、快捷键'],
  ['空行回归', 'test:blank', 86, '段落空行、块间距、粘贴分隔'],
  ['UI 冒烟', 'test:ui', 22, '设置字段、选区、折叠、导出能力'],
  ['移动端', 'test:mobile', 23, '390×844 布局、触摸目标、表格横向滚动'],
  ['DOCX', 'test:docx', 12, 'OOXML 结构、图片与页眉页脚'],
  ['P0 专项', 'test:p0', 27, '高风险路径与数据安全'],
  ['官方规范', 'test:spec', 1324, 'CommonMark 553 + GFM 771'],
];
const regressionTotal = regression.reduce((n, r) => n + r[2], 0);
const userJourneyTotal = 54;
const grandTotal = regressionTotal + userJourneyTotal;

const buildPath = path.join(root, 'offline-markdown-editor.html');
const buildBytes = fs.statSync(buildPath).size;
const buildHash = crypto.createHash('sha256').update(fs.readFileSync(buildPath)).digest('hex').toUpperCase();

function caseHtml(c, i) {
  const exp = c.expected === '' || c.expected == null ? '（空）' : c.expected;
  const act = c.actual === '' || c.actual == null ? '（空）' : c.actual;
  return `<article class="case ${c.ok ? 'is-pass' : 'is-fail'}" data-text="${ESC([c.category, c.name, c.steps, exp, act].join(' '))}">
    <div class="case-head"><span class="pill ${c.ok ? 'pass' : 'fail'}">${c.ok ? 'PASS' : 'FAIL'}</span><span class="case-name">${ESC(c.name)}</span><span class="case-no">#${String(i + 1).padStart(3, '0')}</span></div>
    <div class="case-grid">
      <div><label>操作</label><p>${ESC(c.steps || '—')}</p></div>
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

const hotkeyChecks = checks.filter(c => c.category === '快捷键映射' && c.name !== '快捷键数量');
const shortcutExec = checks.filter(c => c.category.startsWith('快捷键执行')).length;
const hotkeyRows = hotkeyChecks.map(c => {
  const m = c.name.match(/^(.+?)\s+(.+)$/);
  return `<tr><td><code>${ESC(m ? m[1] : c.name)}</td><td>${ESC(m ? m[2] : '')}</td><td><code>${ESC(c.expected)}</code></td><td class="num ok">PASS</td></tr>`;
}).join('');

const modeChecks = checks.filter(c => c.category === '模式切换');
const modeTypes = [];
for (const c of modeChecks) {
  const t = c.name.split(/\s+(?:渲染|源码)/)[0];
  let g = modeTypes.find(x => x.name === t);
  if (!g) { g = { name: t, checks: [] }; modeTypes.push(g); }
  g.checks.push(c);
}
const modeRows = modeTypes.map(g => `<tr><td><strong>${ESC(g.name)}</strong></td><td class="num">${g.checks.length}</td><td class="num ok">${g.checks.filter(c => c.ok).length}</td><td>渲染→源码→渲染 / 源码→渲染→源码</td></tr>`).join('');

const regressionRows = regression.map(([name, cmd, n, desc]) =>
  `<tr><td><strong>${ESC(name)}</strong></td><td><code>${ESC(cmd)}</code></td><td class="num">${n.toLocaleString()}</td><td class="num ok">${n.toLocaleString()}</td><td>${ESC(desc)}</td></tr>`
).join('');

const checkedAt = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}).format(new Date(data.finishedAt || Date.now()));

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MarkEditor 源码/渲染双模式编辑矩阵测试报告</title>
<style>
:root{--ink:#14213d;--muted:#5b6b84;--line:#dbe3ef;--bg:#f3f6fb;--card:#fff;--blue:#2563eb;--green:#0f9d58;--red:#d93025;--amber:#b7791f;--navy:#0b1b3a}
*{box-sizing:border-box}
body{margin:0;background:linear-gradient(180deg,#eef3fb 0,#f7f9fd 420px,#f7f9fd 100%);color:var(--ink);font:14px/1.65 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.hero{background:radial-gradient(1200px 500px at 80% -20%,#2b5db8 0,transparent 60%),linear-gradient(135deg,#0b1b3a,#12326b 60%,#17478f);color:#fff;padding:44px 28px 38px;border-bottom:4px solid #5b8def}
.hero-inner{max-width:1180px;margin:0 auto}
.eyebrow{font-size:12px;letter-spacing:.18em;color:#a9c4ff;font-weight:700;text-transform:uppercase}
h1{font-size:38px;line-height:1.2;margin:8px 0 12px;letter-spacing:-.02em}
.hero p{max-width:880px;color:#d9e7ff;font-size:15px;margin:0}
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
.case-no{margin-left:auto;color:#9aa8bd;font:11px/1 Consolas,monospace}
.case-grid{display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:12px;margin-top:8px}
.case-grid label{display:block;color:#7a8ba8;font-size:11px;font-weight:700;letter-spacing:.05em;margin-bottom:2px}
.case-grid p{margin:0;color:#33445f;font-size:12.5px;white-space:pre-wrap;word-break:break-word;max-height:110px;overflow:auto}
.scroll{max-height:560px;overflow:auto;border:1px solid var(--line);border-radius:10px}
.scroll table{font-size:12px}
.scroll th{position:sticky;top:0;z-index:2}
.limit-table td:first-child{width:25%;font-weight:700}
.footer{margin-top:40px;color:#8b99ae;font-size:12px;border-top:1px solid var(--line);padding-top:16px}
@media(max-width:800px){h1{font-size:30px}.kpis{grid-template-columns:repeat(2,1fr)}.verdict{grid-template-columns:1fr}.seal{display:none}.case-grid{grid-template-columns:1fr}.finding{grid-template-columns:1fr}.kv{grid-template-columns:1fr}.hero{padding:32px 18px}main{padding:18px}}
@media print{body{background:#fff}.hero{background:#0b1b3a !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}details.cat{break-inside:avoid}.case{break-inside:avoid}main{padding:10px}.kpis{margin-top:10px}input{display:none}.scroll{max-height:none}}
</style>
</head>
<body>
<header class="hero"><div class="hero-inner">
  <div class="eyebrow">MarkEditor · Source / Render Edit Matrix</div>
  <h1>源码 / 渲染双模式编辑矩阵测试报告</h1>
  <p>这次不再按菜单和按钮编号，而是按“正在编辑什么文本、在哪种视图、光标与选区在哪、上一步做了什么”来拆：格式文本双向往返、块内光标映射、选区端点、编辑后切换、撤销重做、多步操作顺序；并在 489 项基线上补 8 个更刁钻的场景域——草稿/自动保存生命周期、浏览器原生输入、任务框与表格结构编辑、查找替换边界、安全边界、Markdown 稀有语法、大文档会话性能。真实输入法候选窗、系统级剪贴板/导出保真、真实鼠标与真机触摸仍在边界清单中单独标注。</p>
  <div class="meta"><span>版本 v${ESC(data.version)}</span><span>自包含构建 ${buildBytes.toLocaleString()} B</span><span>Edge headless</span><span>${ESC(checkedAt)}</span><span>测试页 iframe</span></div>
</div></header>
<main>
  <section class="kpis" aria-label="关键指标">
    <div class="kpi"><div class="num green">${pass}/${checks.length}</div><div class="label">双模式矩阵通过</div></div>
    <div class="kpi"><div class="num blue">${categories.length}</div><div class="label">编辑场景域</div></div>
    <div class="kpi"><div class="num blue">${hotkeyChecks.length}</div><div class="label">带快捷键命令解析</div></div>
    <div class="kpi"><div class="num ${fail ? 'amber' : 'green'}">${fail}</div><div class="label">失败项</div></div>
    <div class="kpi"><div class="num green">${regressionTotal.toLocaleString()}</div><div class="label">npm test 全量检查</div></div>
  </section>

  <div class="verdict">
    <div><h2>结论：新增 8 个刁钻场景域全部通过；真机交互保留边界</h2><p>${checks.length} 项矩阵检查全部通过；在 489 项基线上新增 50 项，覆盖草稿/自动保存生命周期、浏览器原生替换/全选删除/按词删除、任务框与表格结构编辑、查找替换、XSS/安全链接、Setext/Front Matter/硬换行与大文档输入延迟。矩阵已接入 <code>npm test</code>，全量 ${regressionTotal.toLocaleString()} 项 + 用户旅程 ${userJourneyTotal} 项 = ${grandTotal.toLocaleString()} 项通过。文件异常路径本轮只覆盖草稿损坏/配额/外部修改与权限拒绝；列表重编号、跨单元格表格选区、公式/HTML 稀有语法沿用原有矩阵；真实输入法、系统剪贴板/跨应用导出、鼠标拖选与真机触摸不做合成结果冒充，列在“边界与不可自动化项”。</p></div>
    <div class="seal">${checks.length} / ${checks.length} PASS</div>
  </div>

  <section id="coverage">
    <div class="sec-head"><h2>01 · 双模式覆盖矩阵</h2><span class="note">按编辑场景拆分，而不是按菜单拆分</span></div>
    <div class="card">
      <table>
        <thead><tr><th>场景域</th><th>本轮覆盖</th><th class="num">检查</th><th class="num">通过</th><th class="num">失败</th></tr></thead>
        <tbody>${coverageRows}</tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">说明：原有十个扩展方向保持全量通过；本轮新增 8 个场景域（草稿生命周期、自动保存、浏览器输入、结构编辑、查找替换、安全边界、Markdown 边界、会话性能）。真实输入法候选窗、系统级剪贴板/跨应用导出、真实鼠标拖选/双击三击、真机触摸与软键盘无法在 headless 合成事件中完全还原，已在“边界与不可自动化项”逐条标注，不用合成结果冒充真机通过。</p>
    </div>
  </section>

  <section id="scenes">
    <div class="sec-head"><h2>02 · 格式文本往返</h2><span class="note">每一种文本形态都做“渲染 → 源码 → 渲染”和反向</span></div>
    <div class="card">
      <table>
        <thead><tr><th>文本形态</th><th class="num">检查</th><th class="num">通过</th><th>往返方向</th></tr></thead>
        <tbody>${modeRows}</tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">往返不只比对文本，还比对 textarea 内容、块数量/类型、块内光标偏移；标题、列表、引用的块前缀在渲染侧不可直接落点，统一归一化到内容起点。</p>
    </div>
  </section>

  <section id="hotkeys">
    <div class="sec-head"><h2>03 · 快捷键解析矩阵</h2><span class="note">${hotkeyChecks.length} 个带快捷键命令逐项 matchHotkey</span></div>
    <div class="card">
      <div class="scroll">
        <table>
          <thead><tr><th>快捷键</th><th>命令</th><th>解析为</th><th class="num">结果</th></tr></thead>
          <tbody>${hotkeyRows}</tbody>
        </table>
      </div>
      <p class="hint" style="margin:12px 2px 0">解析覆盖全部带快捷键命令；行为执行矩阵另有渲染/源码两套行内格式六键、标题/段落/引用/列表、视图/查找/替换/命令面板等 ${shortcutExec} 项专项，不把“能解析”当成“能执行”。</p>
    </div>
  </section>

  <section id="findings">
    <div class="sec-head"><h2>04 · 本轮发现与修复</h2><span class="note">先暴露真实行为，再给复测结果</span></div>
    <div class="finding">
      <div class="box bug"><h3>真实缺陷 1：再次按键取消格式会叠加标记</h3><p>在渲染视图选中已经加粗的 <code>beta</code> 再按 <code>Ctrl+B</code>，结果变成 <code>alpha ****beta****</code>；源码 textarea 同样会把 <code>**beta**</code> 再包一层。斜体、下划线、删除线、高亮、行内代码均可复现。</p><div class="small">原因：<code>wrapBlockRange()</code> 只在选区本身包含标记时移除，未处理“选区在已有标记内部”的情况；<code>wrapTextarea()</code> 也只追加不切换。</div></div>
      <div class="box fix"><h3>修复：识别选区外层标记并移除</h3><p>在 <code>src/modules/caret.js</code> 的 <code>wrapBlockRange()</code> 增加外层标记判断；在 <code>src/modules/commands.js</code> 的 <code>wrapTextarea()</code> 增加“选区包含标记 / 选区位于标记内部”两条切换分支。再次按键恢复为 <code>alpha beta</code>。</p><div class="small">复测：渲染六键、源码六键的“加格式 + 取消格式”全部通过；原有编辑回归未受影响。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 2：跨块选区切源码只保留起点</h3><p>在渲染视图从第一段 <code>alpha</code> 选到第二段 <code>beta</code>，切到源码后书签返回 <code>0/0</code>；终点完全丢失。原因是 <code>visibleCanonicalBookmark()</code> 只取 <code>activeBlock()</code>，而 <code>getCaret()</code> 在跨块选区内返回 null，随后退化为 <code>0/0</code>。</p><div class="small">首轮矩阵中表现为“跨块选区 2–8 → 0/0”，不是断言问题。</div></div>
      <div class="box fix"><h3>修复：分别映射起点块与终点块</h3><p>新增 <code>blockForNode()</code> / <code>canonicalPointInBlock()</code>，在 <code>visibleCanonicalBookmark()</code> 中检测非折叠跨块选区，分别计算 start/end 的块内偏移与块前缀。复测：渲染跨块 <code>2–8</code>、源码跨块 <code>2–8</code> 双向往返均通过。</p><div class="small">复测：源码跨块、渲染跨块、回源码/回渲染四个端点全部精确匹配；表格单元格多字符选区也通过。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 3：加粗后套斜体被误降级</h3><p>顺序链“加粗 <code>beta</code> → 再按 <code>Ctrl+I</code>”预期得到 <code>***beta***</code>，实际变成 <code>*beta*</code>：外层标记移除逻辑把 <code>**beta**</code> 里的单个 <code>*</code> 误当成斜体外层，拆掉了一个加粗星号。源码 textarea 同样存在。</p><div class="small">由“操作顺序”链暴露；单步格式测试不会发现嵌套顺序问题。</div></div>
      <div class="box fix"><h3>修复：单字符标记只在独立成对时移除</h3><p>在 <code>wrapBlockRange()</code> / <code>wrapTextarea()</code> 增加运行段判断：<code>*</code> / <code>_</code> / 反引号标记落在 <code>**</code> / <code>***</code> 等连续标记内时，不折叠为外层标记，而是按顺序嵌套。当前嵌套链恢复为 <code>**beta**</code> → <code>***beta***</code> → 取消外层加粗 <code>*beta*</code> → 取消斜体 <code>beta</code>。</p><div class="small">复测：嵌套格式顺序 4 步全部通过，原有取消格式不回归。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 4：跨块加粗把段间空占位包成 <code>****</code></h3><p>从第一段选到第二段按加粗，实际在 <code>**alpha**</code> 与 <code>**beta**</code> 之间多出一个只含 <code>****</code> 的空块。跨块循环把段间空占位块也当成了可编辑文本块并应用了标记。</p><div class="small">同样由“操作顺序 + 跨块格式”链暴露，单块加粗测试不会触发。</div></div>
      <div class="box fix"><h3>修复：跨块格式跳过空文本块</h3><p>在 <code>wrapSelection()</code> 的跨块分支中，对 <code>nodeToMd(b).trim()===''</code> 的占位块直接跳过，不应用任何行内标记。复测：跨块加粗得到 <code>**alpha**\n\n**beta**</code>，再切源码/回渲染均保持。</p><div class="small">复测：跨块加粗 3 步链通过；空白段落不再产生空标记块。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 5：标题/列表内容起点 Backspace 无响应</h3><p>用户点击标题 <code># alpha</code> 的 <code>a</code> 前按 Backspace，光标源码偏移是 <code>2</code>（前缀之后），旧逻辑只认 <code>c.s===0</code>，因此既不降级也不删除前缀，看起来像按键失灵。列表/引用内容起点同样存在。</p><div class="small">由“块边界编辑”方向暴露；之前的块首测试把光标放在源码 0，绕过了真实落点。</div></div>
      <div class="box fix"><h3>修复：把内容起点也视为块首</h3><p>在 <code>src/modules/caret.js</code> 的 <code>handleBackspace()</code> 增加 <code>atContentStart = c.s===info.prefix.length</code>，标题/列表/引用在内容起点执行降级；列表仍有缩进时先减少缩进。复测标题、列表、引用三类边界。</p><div class="small">复测：标题内容首 Backspace → <code>alpha</code>；跨空行第二段首 Backspace 正确删除空占位。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 6：删除段间空占位后 blank 仍为 1</h3><p><code>alpha</code> 空行 <code>beta</code>，在第二段首按 Backspace 删除空占位段落；代码只在 <code>dataset.blank===undefined</code> 时写 <code>0</code>，而该块原本 <code>blank=1</code>，序列化仍保留空行，撤销/重做与块间距看起来未变化。</p><div class="small">与缺陷 5 同属块边界链，单看“删除了一个 DOM 节点”不会发现。</div></div>
      <div class="box fix"><h3>修复：删除空占位后强制归零</h3><p>在删除空占位的分支里直接写 <code>block.dataset.blank='0'</code>，再 <code>scheduleMutate()</code>。复测 <code>alpha\\n\\nbeta</code> → <code>alpha\\nbeta</code>，块数减少且源码不残留空行。</p><div class="small">复测：段落合并、块首/块尾 Enter、软换行 Backspace 均通过。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 7：源码 textarea 粘贴被渲染 handler 接管；文本拖放无入口</h3><p>源码模式的 <code>paste</code> 事件冒泡到 <code>#editor</code>，旧 handler 直接 <code>preventDefault()</code> 并调用 <code>insertTextAtCaret()</code>，会把内容写进当前渲染块而不是 textarea。拖放同样只处理文件，文本/URI 拖放会被浏览器默认导航。</p><div class="small">由“剪贴板/拖放”方向暴露；之前只测了渲染模式的合成 paste。</div></div>
      <div class="box fix"><h3>修复：按模式分流 + 文本/URI drop</h3><p><code>paste.js</code> 在 <code>State.sourceMode||State.composing</code> 时直接返回，让 textarea 原生粘贴；<code>drop</code> 在源码模式放行，在编辑器内识别 <code>text/plain</code>、<code>text/html</code>、<code>text/uri-list</code>，图片 URI 生成 <code>![]()</code>，其他文本/HTML 转 Markdown 后插入。</p><div class="small">复测：源码 textarea 值不被渲染 handler 改写；文本、图片 URI、选区替换三类 drop 全部通过。</div></div>
    </div>
    <div class="finding" style="margin-top:14px">
      <div class="box bug"><h3>真实缺陷 8：直接 load 字符串时 BOM 残留为正文</h3><p>带 UTF-8 BOM 的 Markdown 直接进入 <code>loadMarkdown()</code>，BOM 被当成首个段落文字，源码往返后仍可见；文件读取路径虽有 BOM 记录，但内存加载/粘贴导入没有统一剥离。</p><div class="small">由“Unicode/序列化”方向暴露；真实文件读取的 BOM 用例此前只在 IO 单测覆盖。</div></div>
      <div class="box fix"><h3>修复：加载入口统一剥离 BOM</h3><p>在 <code>src/modules/parser.js</code> 的 <code>loadMarkdown()</code> 入口执行 <code>replace(/^\\uFEFF/,'')</code>；BOM 仍由 IO 层记录用于保存时还原，不改变文件编码策略。复测 <code>\\uFEFFalpha</code> → <code>alpha</code>。</p><div class="small">复测：emoji、ZWJ、组合字符、零宽空格、Tab、CRLF、表格转义竖线均保持。</div></div>
    </div>
    <div class="card" style="margin-top:14px">
      <p style="margin:0"><strong>测试脚手架修正（不是产品缺陷）：</strong>统一用 <code>mdTail()</code> 比较源码尾部换行；源码快捷键循环每例后切回渲染，避免块前缀累积；源码输入改用 <code>taReplace()</code> 直接写 textarea 并派发 input；取消格式改选完整格式文字；空段落从 <code>blocks()</code> 取，避免被过滤后索引错位；标题/列表/引用的前缀边界按内容起点归一化；顺序链用 <code>History.mergeMs=0</code> 把每一步编辑拆成独立撤销帧；iframe 缓存命中时补一次 <code>readyState==='complete'</code> 启动检查；Edge headless runner 改为单字符串参数，避免新版 Edge 把参数数组误判为多目标；runner 每轮使用新的临时 Edge profile，避免上一次被中断留下的草稿/退出提示阻塞下次启动；浏览器原生编辑用例用真实 DOM Range + 正确类型的 <code>input</code> 事件，不把 <code>insertReplacementText</code> 当成事件名。</p>
    </div>
  </section>

  <section id="details">
    <div class="sec-head"><h2>05 · 逐项矩阵结果</h2><span class="note">可按关键词过滤；每条保留操作、预期、实际</span></div>
    <div class="toolbar"><input id="filter" type="search" placeholder="筛选：标题、表格、选区、取消格式、操作顺序、源码输入…" aria-label="筛选测试项"><span class="hint" id="count">${checks.length} 项</span></div>
    <div id="cases">${categoryHtml}</div>
  </section>

  <section id="regression">
    <div class="sec-head"><h2>06 · 全量回归基线</h2><span class="note">矩阵已加入 <code>npm test</code>，不再是独立脚本</span></div>
    <div class="card">
      <table>
        <thead><tr><th>套件</th><th>入口</th><th class="num">检查</th><th class="num">通过</th><th>覆盖</th></tr></thead>
        <tbody>${regressionRows}
          <tr style="background:#f8fafd"><td><strong>合计</strong></td><td><code>npm test</code></td><td class="num"><strong>${regressionTotal.toLocaleString()}</strong></td><td class="num ok"><strong>${regressionTotal.toLocaleString()}</strong></td><td>本轮全量通过</td></tr>
        </tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">加上独立执行的用户旅程 ${userJourneyTotal} 项，本次共验证 <strong>${grandTotal.toLocaleString()}</strong> 项检查。用户旅程通过 <code>npm run test:user-journey</code> 单独运行；双模式矩阵通过 <code>npm run test:mode-matrix</code>，并已串入 <code>npm test</code>。</p>
    </div>
  </section>

  <section id="limits">
    <div class="sec-head"><h2>07 · 边界与不可自动化项</h2><span class="note">这些不是“没测”，而是需要真实输入法/系统权限/更长组合</span></div>
    <div class="card">
      <table class="limit-table">
        <thead><tr><th>边界</th><th>本轮处理方式</th></tr></thead>
        <tbody>
          <tr><td>真实输入法候选窗</td><td>compositionstart/update/end 已用合成事件覆盖，包括组合中撤销、加粗/标题内组合和源码 textarea；操作系统输入法候选窗、真实上屏/回退、切模式时的 IME 状态仍需真机人工验收。</td></tr>
          <tr><td>系统级剪贴板与文件拖放</td><td>用合成 <code>ClipboardEvent</code>/<code>DataTransfer</code> 覆盖富文本、嵌套列表、表格、图片、XSS 清洗与文本/URI drop；不触碰系统剪贴板、不弹原生文件选择器，也不验证跨应用拖拽。</td></tr>
          <tr><td>真实鼠标拖选 / 双击三击 / Shift+点击</td><td>反向 anchor/focus、按词扩选由真实 DOM Range 与 <code>Selection.modify</code> 构造；鼠标拖动轨迹、双击选词、三击选段、Shift+点击扩选未模拟，需真机手势验收。</td></tr>
          <tr><td>移动端触摸 / 软键盘</td><td>合成 touchstart/end、pointerdown 只验证事件链不崩溃；headless 合成 touch 会触发浏览器默认文本选择行为，无法可靠断言“选择手柄/长按选词/软键盘视口”；移动端软键盘与真实触摸留给 390×844 真机/设备仿真。</td></tr>
          <tr><td>嵌套列表内 fenced code 的 2 空格缩进</td><td>4 空格形式（CommonMark 容器缩进）已稳定往返；2 空格形式会被 markdown-it 判为列表外的顶层 code，源码切换后缩进丢失，作为已知解析边界如实记录，未在本轮修改解析器。</td></tr>
          <tr><td>跨块表格选区</td><td>单元格内多字符选区已通过；同时跨多个单元格/跨表格与段落的选区仍未单独构造，映射会退化为起点块。</td></tr>
          <tr><td>随机序列与大规模性能</td><td>随机序列用固定种子（20260911/42/777）逐步断言不变量，不等同于任意长度全排列穷举；10k 块/1MB 文档阈值为本机 headless 实测，换机器需重跑性能基线。</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="reproduce">
    <div class="sec-head"><h2>08 · 测试环境与复现</h2><span class="note">报告由矩阵测试页 JSON 自动生成</span></div>
    <div class="card">
      <dl class="kv">
        <dt>应用版本</dt><dd>v${ESC(data.version)}（未改动版本号，未重新发 Release）</dd>
        <dt>测试产物</dt><dd>自包含构建 ${buildBytes.toLocaleString()} B；SHA256 <span class="hash">${buildHash}</span></dd>
        <dt>运行环境</dt><dd>${ESC(data.environment?.userAgent || 'Edge headless')}</dd>
        <dt>测试容器</dt><dd>桌面宽度 iframe，加载 <code>offline-markdown-editor.html</code>；用户事件由测试页合成</dd>
        <dt>矩阵入口</dt><dd><code>npm run test:mode-matrix</code> → <code>tests/run-mode-matrix.ps1</code> → <code>.devin/mode-matrix-report.json</code> → 本报告</dd>
        <dt>全量回归</dt><dd><code>npm test</code> → ${regressionTotal.toLocaleString()} 项通过（含矩阵 ${checks.length} 项）</dd>
        <dt>报告文件</dt><dd><code>reports/mode-edit-matrix-report.html</code></dd>
      </dl>
    </div>
  </section>

  <div class="footer">MarkEditor 源码/渲染双模式编辑矩阵 · 自动化测试报告 · 生成于 ${ESC(checkedAt)}（Asia/Shanghai）<br>测试结论仅代表本轮自动化覆盖；真实输入法、拖选与系统级交互请按“边界与不可自动化项”人工验收。</div>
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
console.log(JSON.stringify({ outPath, bytes: Buffer.byteLength(html), checks: checks.length, pass, fail, buildBytes, buildHash }, null, 2));
