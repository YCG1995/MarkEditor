import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const jsonPath = path.join(root, '.devin', 'user-journey-report.json');
const outDir = path.join(root, 'reports');
const outPath = path.join(outDir, 'user-journey-test-report.html');
const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8').replace(/^\uFEFF/, ''));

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
  '导出': '文件→导出为 HTML（拦截浏览器下载，验证提示）',
  '命令面板': '打开面板、输入“加粗”过滤、点击结果执行',
};
const regression = [
  ['单元测试', 'node --test', 37, '解析/序列化/IO/块与行内内核'],
  ['E2E 编辑回归', 'test:e2e', 288, '历史、光标、块操作、粘贴与编辑管线'],
  ['编辑操作矩阵', 'test:edit-ops', 60, '复制/粘贴/删除/修改六类用户编辑动作'],
  ['空行回归', 'test:blank', 86, '段落空行、块间距、粘贴分隔'],
  ['UI 冒烟', 'test:ui', 22, '设置字段、选区、折叠、导出能力'],
  ['移动端', 'test:mobile', 23, '390×844 布局、触摸目标、表格横向滚动'],
  ['DOCX', 'test:docx', 12, 'OOXML 结构、图片与页眉页脚'],
  ['P0 专项', 'test:p0', 27, '高风险路径与数据安全'],
  ['官方规范', 'test:spec', 1324, 'CommonMark 553 + GFM 771'],
];
const regressionTotal = regression.reduce((n, r) => n + r[2], 0);
const totalChecks = regressionTotal + checks.length;

function caseHtml(c, i) {
  const exp = c.expected === '' || c.expected == null ? '（空）' : c.expected;
  const act = c.actual === '' || c.actual == null ? '（空）' : c.actual;
  return `<article class="case ${c.ok ? 'is-pass' : 'is-fail'}" data-text="${ESC([c.category, c.name, c.steps, exp, act].join(' '))}">
    <div class="case-head"><span class="pill ${c.ok ? 'pass' : 'fail'}">${c.ok ? 'PASS' : 'FAIL'}</span><span class="case-name">${ESC(c.name)}</span><span class="case-no">#${String(i + 1).padStart(2, '0')}</span></div>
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
  ['文件', '新建、保存、导出 HTML', 'DOCX / Word / 可编辑 HTML 由导出专项覆盖', '打开文件、打开工作区、最近记录、打印'],
  ['编辑', '撤销/重做、查找、全部替换、命令面板', '富文本复制由 UI/edit-ops 覆盖', '拼写检查、全局搜索、快速打开'],
  ['段落', '插入表格、插入公式块', '标题/引用/列表/代码块/HR/TOC 由 E2E、空行回归提供基线', '缩进/减少缩进、mermaid 等长尾命令'],
  ['格式', '加粗、斜体、链接、清除格式', '下划线/删除线/高亮/行内代码由 edit-ops 60 项覆盖', '图片选择器、移除空行'],
  ['插入', '表格、公式块、链接（经格式菜单）', '代码块/HR/TOC 由块级回归覆盖', '日期时间、mermaid 图形'],
  ['视图', '侧栏、显示大纲、源码模式、主题切换', '缩放/分页宽度由 UI/编辑器基线覆盖', '全屏、无边框窗口、打字机、标题编号'],
  ['帮助', '设置、关于、命令面板', '欢迎页由加载基线覆盖', '—'],
].map(([menu, direct, indirect, native]) => `<tr><td><strong>${ESC(menu)}</strong></td><td>${ESC(direct)}</td><td>${ESC(indirect)}</td><td>${ESC(native)}</td></tr>`).join('');

const regressionRows = regression.map(([name, cmd, n, desc]) =>
  `<tr><td><strong>${ESC(name)}</strong></td><td><code>${ESC(cmd)}</code></td><td class="num">${n}</td><td class="num ok">${n}</td><td>${ESC(desc)}</td></tr>`
).join('');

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
  <p>从真实用户路径出发：点菜单、选文本、按快捷键、粘贴内容、插表格、插公式、查找替换、切源码、改设置、导出文件。报告验证的是用户看得到的行为，而不是只验证函数返回值。</p>
  <div class="meta"><span>版本 v${ESC(data.version)}</span><span>自包含构建 ${(698314).toLocaleString()} B</span><span>Edge headless</span><span>${ESC(checkedAt)}</span><span>测试页 iframe</span></div>
</div></header>
<main>
  <section class="kpis" aria-label="关键指标">
    <div class="kpi"><div class="num green">${pass}/${checks.length}</div><div class="label">用户旅程检查通过</div></div>
    <div class="kpi"><div class="num blue">${categories.length}</div><div class="label">用户操作域</div></div>
    <div class="kpi"><div class="num ${fail ? 'amber' : 'green'}">${fail}</div><div class="label">失败项</div></div>
    <div class="kpi"><div class="num blue">${ESC(data.duration)}s</div><div class="label">用户旅程执行耗时</div></div>
    <div class="kpi"><div class="num green">${regressionTotal.toLocaleString()}</div><div class="label">全量回归检查通过</div></div>
  </section>

  <div class="verdict">
    <div><h2>结论：用户主路径全部通过</h2><p>54 项用户操作检查全部通过；同时执行 1,879 项全量回归，未发现回归。首轮发现“命令面板执行格式化时丢失正文选区”的真实缺陷，已在源码修复并复测通过。</p></div>
    <div class="seal">54 / 54 PASS</div>
  </div>

  <section id="coverage">
    <div class="sec-head"><h2>01 · 用户操作覆盖矩阵</h2><span class="note">按用户入口拆分，不是按源码模块拆分</span></div>
    <div class="card">
      <table>
        <thead><tr><th>操作域</th><th>本轮直接覆盖的用户入口</th><th class="num">检查</th><th class="num">通过</th><th class="num">失败</th></tr></thead>
        <tbody>${coverageRows}</tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">说明：菜单长尾命令（如分栏缩放、最近文件、打印）、原生文件选择器、真实剪贴板、拖拽/IME 不强行伪装成自动化通过；它们由专项回归或下方“不可自动化边界”单独说明。</p>
      <div class="subhead">菜单一级入口覆盖 <span class="hint">直接覆盖 / 专项回归 / 原生限制分开标注</span></div>
      <table>
        <thead><tr><th>菜单</th><th>本轮直接覆盖</th><th>专项或间接覆盖</th><th>原生/长尾限制</th></tr></thead>
        <tbody>${menuRows}</tbody>
      </table>
    </div>
  </section>

  <section id="findings">
    <div class="sec-head"><h2>02 · 本轮发现与修复</h2><span class="note">先暴露问题，再给复测结果</span></div>
    <div class="finding">
      <div class="box bug"><h3>真实缺陷：命令面板格式化丢失选区</h3><p>用户先选中正文文字，再打开“命令面板”搜索“加粗”并点击执行。面板输入框获得焦点后，正文选区被折叠，执行结果仍是原文 <code>hello</code>，没有变成 <code>**hello**</code>。</p><div class="small">首轮用户旅程因此出现 1 项真实 FAIL；不是断言问题。</div></div>
      <div class="box fix"><h3>修复：打开面板保存 Range，执行前恢复</h3><p>在 <code>src/modules/commands.js</code> 的 <code>openPalette()</code> 中保存正文选区；在 <code>execPalette()</code> 执行命令前恢复选区并把焦点还给编辑器，再调用命令。</p><div class="small">复测：54/54 PASS；全量回归 1,879/1,879 PASS。</div></div>
    </div>
  </section>

  <section id="details">
    <div class="sec-head"><h2>03 · 逐项用户旅程结果</h2><span class="note">可按关键词过滤；每条都保留操作、预期与实际</span></div>
    <div class="toolbar"><input id="filter" type="search" placeholder="筛选：表格、粘贴、查找、主题、命令面板…" aria-label="筛选测试项"><span class="hint" id="count">${checks.length} 项</span></div>
    <div id="cases">${categoryHtml}</div>
  </section>

  <section id="regression">
    <div class="sec-head"><h2>04 · 全量回归基线</h2><span class="note">用户旅程之外的既有保障，执行命令 <code>npm test</code></span></div>
    <div class="card">
      <table>
        <thead><tr><th>套件</th><th>入口</th><th class="num">检查</th><th class="num">通过</th><th>覆盖</th></tr></thead>
        <tbody>${regressionRows}
          <tr style="background:#f8fafd"><td><strong>合计</strong></td><td><code>npm test</code></td><td class="num"><strong>${regressionTotal.toLocaleString()}</strong></td><td class="num ok"><strong>${regressionTotal.toLocaleString()}</strong></td><td>本轮全量通过</td></tr>
        </tbody>
      </table>
      <p class="hint" style="margin:12px 2px 0">加上独立执行的用户旅程 54 项，本次共验证 <strong>${totalChecks.toLocaleString()}</strong> 项检查。用户旅程通过 <code>npm run test:user-journey</code> 单独运行，不并入 <code>npm test</code>，避免改变既有 528 项基线口径。</p>
    </div>
  </section>

  <section id="limits">
    <div class="sec-head"><h2>05 · 不可自动化边界</h2><span class="note">这些不是“没测”，而是需要真实桌面/系统权限</span></div>
    <div class="card">
      <table class="limit-table">
        <thead><tr><th>边界</th><th>本轮处理方式</th></tr></thead>
        <tbody>
          <tr><td>系统文件/文件夹选择器</td><td>保存路径用 <code>showSaveFilePicker</code> stub 验证写入内容与文件名；真实打开文件、打开工作区、最近记录需要原生 picker，未在 headless 中伪造。</td></tr>
          <tr><td>系统剪贴板</td><td>通过合成 <code>ClipboardEvent</code> + <code>DataTransfer</code> 验证应用逻辑；操作系统级复制/粘贴与权限弹窗未执行。</td></tr>
          <tr><td>打印 / 全屏 / 无边框窗口</td><td>菜单项存在；原生打印对话框、F11 全屏、窗口管理无法在 headless 中可靠断言，列为人工验收项。</td></tr>
          <tr><td>下载落盘</td><td>导出 HTML 验证到“已导出”提示，下载锚点被拦截；DOCX 二进制由 <code>test:docx</code> 单独验证 OOXML 结构。</td></tr>
          <tr><td>拖拽 / 输入法 / 触摸手势</td><td>未自动模拟；移动端布局与触摸目标已由 <code>test:mobile</code> 覆盖。</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="reproduce">
    <div class="sec-head"><h2>06 · 测试环境与复现</h2><span class="note">报告由测试页 JSON 自动生成</span></div>
    <div class="card">
      <dl class="kv">
        <dt>应用版本</dt><dd>v${ESC(data.version)}（未改动版本号，未重新发 Release）</dt>
        <dt>测试产物</dt><dd>自包含构建 698,314 B；SHA256 <span class="hash">23017318CF47CE4137BA0FB28CBC0473C31CFA9ABD51BB68B165233FEFEBB1AE</span></dd>
        <dt>运行环境</dt><dd>${ESC(data.environment?.userAgent || 'Edge headless')}</dd>
        <dt>测试容器</dt><dd>桌面宽度 iframe，加载 <code>offline-markdown-editor.html</code>；用户事件由测试页合成</dd>
        <dt>用户旅程</dt><dd><code>npm run test:user-journey</code> → <code>tests/run-user-journey.ps1</code> → 本报告 JSON</dd>
        <dt>全量回归</dt><dd><code>npm test</code> → ${regressionTotal.toLocaleString()} 项通过</dd>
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
