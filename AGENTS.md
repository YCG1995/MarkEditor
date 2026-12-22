# MarkEditor 项目说明

- 源码：`src/`（构建入口 `src/main.js`，CSS/模板在根目录）；`npm run build:web` 生成 `offline-markdown-editor.html`，并自动同步 `index.html`（Pages）与 `resources/index.html`（Neutralino 打包用）；`index.html` 与 `resources/index.html` 入库，CI 构建后用 `git diff --exit-code` 阻止过期副本，单文件产物不入库。旧单体与旧备份已归档到 `archive/legacy-2026-11-28/src/`，不参与构建。命令层已拆到 `src/modules/commands/`（find/image-codec/settings/outline/search/menus/registry），IO 层已拆到 `src/modules/io/`（encoding/autosave/drafts/workspace/images），块构造器在 `block-build.js`、几何计算在 `geometry.js`；静态依赖图当前 60 个模块、0 个循环。`core.js` 不再 import 上层模块，`persisted.js` 通过 `bindPersistedMd` 注入持久化投影；启动编排在 `app-init.js`；`window.ME` 只暴露 164 个稳定公共 API，测试符号在 `ME_TEST`（240）、调试符号在 `ME_DEBUG`（72）。
- 版本号：`src/modules/core.js` 的 `APP_VERSION`（关于弹窗 / Release 链接由它推导）与 `neutralino.config.json` 的 `version` 发版时一同修改。
- v2.0 多标签进行中：M1 文档模型、M2 标签栏、M3 会话恢复、M4 快捷键/脏关闭确认/根节点换入换出已完成。M4 最终基准（10 标签 / 每篇约 1 MB，Edge CDP）**avg 144.1 ms、热态 avg 约 108.6 ms、热态 max 125.1 ms**；首个从未布局标签的冷切换 457.8 ms，单列为冷启动成本。20 标签 / 每篇 1 MB 压力基准 **avg 141.4 ms、热态 avg 125.9 ms、热态 max 183 ms**，JS heap 326.2 MB、缓存根节点约 682 万，20 标签上限下功能可用但内存需关注。实现为每文档独立 `#editor` 根节点 + 稳定 `#editor-host`，切换只 detach/attach 根节点，事件监听只绑定一次；不再搬移 7 万级顶层块。详见 [历史归档](docs/archive/development-history.md#v20-multitab) 第 8 节。
- v2.0.1 内存评估（未发布）：10 根 LRU 实验在 20 标签顺序切换时 20/20 全部重建，首轮 avg `2627.5 ms`、max `4997 ms`，热窗口仍为 `99.6 ms`；20 根全缓存保留 20 标签热切换，GC 后 JS heap 约 `347 MB`。`200 MB` gate 未达成，当时暂缓发布 v2.0.1；`editor-root-cache.js` 仅作为未来超过 20 标签时的安全阀，当前 `MAX_EDITOR_ROOTS=20`，支持范围内不淘汰。HTML 快照恢复实测单篇 19.2 MB / 356 ms，已否决。详见 [历史归档](docs/archive/development-history.md#v20-multitab) 第 10 节。2026-12-03 继续落紧凑块投影：静息纯文本、去包装层、无逐块 id、源码 expando/驻留、非活动 md 转 UTF-8；20 标签 `rootNodes=1,010,740`、CDP heap 198.8–213.0 MB、`hotMax=38.8–55.3 ms`，200 MB gate 明确 waive 并按 210 MB 级验收，发布 v2.0.1；详见 [紧凑块投影归档](docs/archive/development-history.md#v201-compact)。发布后补 43 项 compact 正式回归并串入 `npm test`/CI，历史 2,426 口径现为 2,571 项。

## 验证命令

- JS 语法检查（抽取 `<script>` 段后 `node --check`）：
  ```bash
  python - <<'EOF'
  import io,re
  s=io.open('offline-markdown-editor.html',encoding='utf-8').read()
  io.open('.devin/_script0.js','w',encoding='utf-8',newline='\n').write(re.findall(r'<script(?![^>]*src=)[^>]*>(.*?)</script>',s,re.S)[0])
  EOF
  node --check .devin/_script0.js
  ```
- 撤销/重做 + 源码切换 回归测试（Edge headless，约 15s，E2E 288 项）：
  ```powershell
  powershell -NoProfile -File tests/run-history-tests.ps1
  ```
  输出 `RESULT: PASS n/n` 即通过；失败项会逐条列出。也可直接在浏览器打开 `tests/history.test.html` 查看。源码往返矩阵含 31 类语法（两次往返）和 16 类 PUA 光标标记隔离；另有源码光标/选区与渲染→源码矩阵，覆盖段落、标题、列表、引用、代码、公式、表格、Front Matter、空行、文末。`toggleSource()` 的文本转换是同步的，矩阵不再逐次 `settle()`。
- Fresh profile 启动回归（每次都新建 Edge profile，捕获启动期 error/unhandledrejection，并校验 ME 分层数量）：
  ```powershell
  powershell -NoProfile -File tests/run-fresh-profile.ps1
  ```
  输出 `RESULT: PASS errors=[] ME=152 ME_TEST=210 ME_DEBUG=68 blocks=n` 即通过。
  注意：headless 下原生 `requestAnimationFrame` 不可靠（可能迟到在后续用例中间触发），测试页在 iframe 内把 rAF 替换为 16ms 定时器，`settle()` 后所有 rAF 回调（光标恢复、源码标记落位）都已执行，可直接断言光标/选区。
- 复制/粘贴/删除/修改 编辑操作回归（Edge headless，60 项）：
  ```powershell
  powershell -NoProfile -File tests/run-edit-ops.ps1
  ```
  覆盖富文本复制、纯文本/富文本/URL/图片粘贴、表格范围复制与 Ctrl+V 粘贴、表格行列与工具栏按钮、图片右键复制/源码修改/空内容删除、行内与块公式修改删除、六种行内格式应用与取消、选区删除和空格式标记清理。
- 用户视角端到端回归（Edge headless，54 项，约 5s）：
  ```powershell
  npm run test:user-journey
  npm run report:user-journey
  ```
  覆盖菜单/状态栏/浮动工具栏/命令面板、键盘输入与撤销、纯文本/富文本/表格粘贴、表格选择器与工具栏、图片粘贴、块公式、查找替换、源码模式、设置/主题、保存与导出提示。报告输出 `reports/user-journey-test-report.html`。原生文件选择器、系统剪贴板、打印/全屏、下载落盘不做伪造通过，按报告“不可自动化边界”人工验收。
- 源码/渲染双模式编辑矩阵（Edge headless，598 项，约 158s）：
  ```powershell
  npm run test:mode-matrix
  npm run report:mode-matrix
  ```
  覆盖 17 类格式文本双向文本往返、渲染/源码光标映射、同块/跨块/表格/代码块选区端点、行内格式与块级快捷键、编辑后切换、撤销重做、6 条代表性多步操作顺序链、输入法组合、真实选区方向、块边界、撤销语义、随机序列、嵌套语法、Unicode/序列化、10k 块/1MB 大文档滚动、剪贴板/拖放、移动端触摸事件链、44 个带快捷键命令的 `matchHotkey` 解析；本轮新增草稿/自动保存生命周期、浏览器原生替换/全选删除/按词删除、任务框与表格结构编辑、查找替换、安全边界、Setext/Front Matter/硬换行、2000 块输入延迟，共 50 项。矩阵已串入 `npm test`；报告输出 `reports/mode-edit-matrix-report.html`。真实输入法候选窗、系统级剪贴板/跨应用导出、双击三击原生选区、真机触摸与软键盘、跨块表格选区、顺序全排列按报告“边界与不可自动化项”人工验收；真实鼠标拖选已用 CDP 鼠标事件回归。2 空格缩进的列表内 fenced code 为已知解析边界（4 空格形式已稳定）。
- 大文档紧凑投影回归（Edge headless，43 项）：
  ```powershell
  npm run test:compact
  ```
  覆盖约 210 KB 文档的 compact 判定、`cx` 投影、无包装层/前缀 span/逐块 id、空行 `blank1/2/3` 折叠、源码往返、静息纯文本与聚焦恢复、前缀边界输入、大纲标题索引、`COMPACT_THRESHOLD` 200000/200001 边界、非 compact 不误启用、非活动文档 `mdBytes` 往返。已串入 `npm test` 与 CI。

- 大表格性能基准（40 列 × 60 行，逐键输入耗时 / tableToMd 次数）：`.devin/perf-table.html`，用 Edge headless `--dump-dom`（不要加 `--virtual-time-budget`，否则计时全为 0）运行后读 `<pre id="log">`。
- 桌面包：`npm run build`（`neu build --release --embed-resources`）。

## 撤销/重做模型（历史模块，约 1660-1870 行）

- 每一帧都是整篇 canonical Markdown 快照 `{md, mode, anchor, pos, scroll, sourceScroll, kind, blockIdx, time}`；撤销/重做 = 移动 `History.idx` 并 `applyFrame()`。
- 渲染模式恢复走块级 diff（公共前缀/后缀），只替换变化的顶层块；源码模式恢复写回 textarea（`encodeImages` 重建占位符）。
- `blockToMd()` 有 WeakMap 缓存，靠 `editor` 上的 MutationObserver + `takeRecords()` 在 `serialize()`/`blockToMd()` 入口同步失效，因此全文快照按键级代价很低。**不要绕过 `blockToMd` 直接调 `blockToMdUncached`（diff 里的新块除外）。**
- 任何"即将修改文档"的入口先调 `updateCurrentHistoryView()`（刷新当前帧光标/滚动），改完再 `commitHistory('struct'|'typing')`。同块内 `typing` 在 `History.mergeMs`(1000ms) 内合并为一步。
- 模式切换不是撤销步骤；帧里的 `pos`（canonical 偏移）用于跨模式恢复光标。
- 解析文档片段（粘贴、callout 正文）用 `parseFragment()`，不要直接用 `parseMarkdown()`——后者会重置全局引用定义，且片段模式不生成文末占位段落。

## 空行模型（标准 Markdown 语义）

- 每一源码行仍是一个顶层块；块间分隔符由 `blockSeparator(prev,cur)` 决定：列表项-列表项 / 引用行-引用行 / 以 2+ 空格结尾的段落→段落 为 `"\n"`，其余为 `"\n\n"`（一个空行）。
- 空行不再用 `floor(n/2)` 近似：每个源码空行对应一个可见空段落占位（`data-type="paragraph"` 且文本为空），块的非空块用 `data-blank` 记录其前置空行数；文末用占位段落记录尾随空行数。
- 文末占位段落只贡献结尾 `"\n"`；追加引用定义时吸收该换行。
- `serialize()` 与 `canonicalBlockRanges()` 都基于 `topBlockLayout()`，源码文本与光标偏移天然一致；`loadMarkdown` 不缓存原始文本（`_serDirty=true`），load 帧 / 源码视图 / `persistedMd()` 全部是归一化文本。
- 归一化只发生在非标准写法：`A\nB`（软换行）→ `A\n\nB`、松散列表 → 紧凑、`> a\n\n> b` → 同一引用。不存在隐藏的 zero-line 块。

## Markdown 解析内核（Phase 2–4）

- `src/md/ast.js`、`block-parser.js`、`inline-parser.js` 组成 DOM-free 语义内核；`block-parser` 基于 markdown-it 生成带 `startLine/endLine/blankBefore/raw/inlineRaw/tight` 的 AST；`inline-parser` 生成行内 AST。
- **交互编辑默认走 AST 投影**：`parseMarkdown()` 完整文档默认 `engine:'commonmark'`；显式 `engine:'legacy'` 可回退逐行模型。
- `parseFragment()` 固定走 legacy，纯文本多行粘贴保持“每行一段”的用户预期；源码切换时含 `\uE000/\uE001` 光标标记的文本也走 legacy 标记映射。
- 文首空行记在首块 `data-blank` 上；文末始终补一个占位段落（`data-blank=trailingBlank`），保证块级 diff 复用旧节点。
- `buildExportBody()` 在 `_astEngine` 时用 markdown-it 渲染 `_astSource`；编辑后 `_astSource` 被清空，则用 `serialize()` 的 canonical 重新渲染。
- 规范测试入口：`tests/spec/spec.test.html`，`npm run test:spec`；当前 **1324/1324**（CommonMark 652/652，GFM 672/672）。
- AST 投影对 blockquote/list 目前按 raw 行投影（保留原有扁平编辑手感）；扩展语法（脚注、callout、块公式）在 AST 路径中回退 legacy。
- 原始行内 HTML（`<kbd>`、`<u>` 等）在 DOM 上标 `data-md-html="1"`：`serialize()` 只回写内容，开闭标签由两侧 `md-marker` 精确还原，避免源码切换时标签叠加；导出 HTML 时清除该内部标记。原始 `<br>` 同样走该分支；pandoc 上下标直接回写带定界符的 marker；autolink 先剥离隐藏尖括号再包一层。
- 块级构造（围栏代码、表格、Front Matter、分割线、块公式）要剥离 `\uE000/\uE001`，避免源码光标标记写入 `data-src`/`data-tex`；表格单元格序列化时去掉首尾空格。
- 性能基准（Edge headless，AST 默认）：1 MB 文档 load+layout ≈ 5.4 s，10 万行 ≈ 0.84 s；标题折叠状态恢复已改为单次块索引，避免 O(n²)。
- 构建产物 `offline-markdown-editor.html` 已包含 markdown-it 运行时，当前 v2.3.0 源码构建 879,669 字节（UTF-8），归一键 CRLF→LF 后 SHA256 `A1A88886D774CCB7DD6CC9C9CB1546C8978CB753CF9A65073B90FA842FF47069`；`build:web` 同时同步 `index.html` 与 `resources/index.html`，`check:bundles` 校验三份一致，CI 再用 `git diff --exit-code` 阻止提交过期产物。v2.3.0 新增工作区文件备份/冲突预览、工作区回收站、异常退出恢复入口与 P2 回归；v2.2.0 新增在线版 PWA（manifest、Service Worker、离线启动）与本地备份导出/导入；v2.0.0 新增多标签、会话恢复、每文档草稿命名空间与 M4 根节点换入换出；v1.4.1 新增本地版本历史（IndexedDB `markeditor-versions`、手动/自动快照、恢复前备份、50 条/20 MB 保留策略）；v1.4.0 新增保存竞态修复、正则替换分组、查找全文高亮、CSV 导入、任务进度、图片原格式导出与打印修复；v1.3.1 为热修复版本（表格选择器缺失导入、`warnLog` 启动健壮性），新增 `test:clean-env` 干净环境回归；v1.3.0 发布产物为 721,407 字节，v1.2.3 发布产物为 694,962 字节。
- v2.0.0 发布：tag `v2.0.0`；GitHub Release 8 个资产（7 个平台包 + `SHA256SUMS.txt`），Windows zip 1,402,502 字节（远端 SHA256 `02CCD4798154A42AC5255BCA435AA8C146555B162DE5EC25BFAEB5F14A2D9BAD`），Release Actions run `46896889585` 全绿；已下载远端 Windows 包并实机启动，窗口标题 `MarkEditor`、Responding=True。`/releases/latest` 已指向 v2.0.0。
- v2.0.1 评估 CI：run `46912276489` 全绿；Mode matrix `598/598`（272.07s，`--virtual-time-budget=1800000`）。此前 `900000` 在 GitHub runner 上于“版本历史 / 快照/去重/恢复/删除”处耗尽虚拟时间、以 `RUNNING` 状态退出；诊断 artifact 需 `include-hidden-files: true` 才能上传 `.devin/`。
- v2.1.0 发布：tag `v2.1.0` → commit `6cece08`；Release `470711004`，9 个资产（7 平台包 + 单文件 HTML + `SHA256SUMS.txt`），Windows zip 1,411,854 字节（SHA256 `3E1BDB426100B5935142331F8F99DAF1EB7698651BD053C2FF9A0A13AC78287E`），单文件 HTML 826,018 字节（SHA256 `A5375AC539ACC3D166D82A5D3BECF55C518330707657CDF15EDBCB7691FE7B07`）；Release Actions run `47578045208` 全绿；`latest` 已指向 v2.1.0；Pages run `47566462302` 成功，线上欢迎页已出现“手机 / 平板操作”。
- v2.2.0 发布：tag `v2.2.0` → commit `6bb1d6e`；Release `470788891`，9 个资产（7 平台包 + 单文件 HTML + `SHA256SUMS.txt`），Windows zip 1,417,751 字节（SHA256 `C5488DEDE5B7442FDE597FD9439D49015CC68226C6B3BA19B8A359FAFB561625`），单文件 HTML 844,972 字节（SHA256 `3C06D7BEF13863BF6F2AD0BC9F8DD77AFBE32F378FA1FFCCE8E9BAC22F12C445`）；Release Actions run `47590956893` 全绿；`latest` 已指向 v2.2.0；Pages run `47590945839` 成功，线上新增可安装 PWA、离线壳与本地备份。
- v2.3.0 发布：tag `v2.3.0` → commit `d7f8b4f`；Release `470808889`，9 个资产（7 平台包 + 单文件 HTML + `SHA256SUMS.txt`），Windows zip 1,426,113 字节（SHA256 `8E1754F5B363ED9868A28895BF3EECAE85C860944A5AB23B3F94F00AB3FAF3B0`），单文件 HTML 879,669 字节（SHA256 `56DCC6838BA047FFF3D03AEF0197A2E47732C3089F3C7DCF002F840DBFFC1FB9`）；Release Actions run `47594511825`、CI run `47594506938`、Pages run `47594506905` 均成功；`latest` 已指向 v2.3.0；线上新增工作区备份/恢复、工作区回收站与异常退出恢复入口。
- v2.0.1 发布：tag `v2.0.1` → commit `58c3171`；Release `47049093105` 全绿，8 个资产（7 平台包 + `SHA256SUMS.txt`），Release URL `https://github.com/YCG1995/MarkEditor/releases/tag/v2.0.1`，`latest` 已指向 v2.0.1；Pages bundle 由 `b9b3dab` 更新为 2.0.1。验收口径：20 × 1 MB 的 CDP heap 198.8–213.0 MB，200 MB gate 明确 waive，按 210 MB 级验收；热切换 `hotMax=38.8–55.3 ms`。
- v1.4.0 发布：tag `bd88032`；Release 7 个资产（Windows zip 1,390,348 字节，SHA256 `558AA643D204B9B05799746EE12599D82F9EF3399A423D8DD1AC601703649D82`）；包内 exe SHA256 `6DBCC853A4491A4D762EEAEF01244395E35A547C34D9D69F72FC229733C8CB01`；GitHub Pages 与本地构建同哈希；CI run 46828016230 全绿。
- v1.4.1 发布：tag `v1.4.1` → commit `7bfb8aa`；Release `465946223`（draft=false、prerelease=false）7 个资产；Windows zip 1,396,221 字节，SHA256 `19D449D296AAEAA6BA183D584343821CECCE4552AC79250DAE9C101C48540FED`；包内 exe SHA256 `A856666BB237C53E9CB539AD36D4F16BE36E697E1AA23A5C2A83695792A8A762`；GitHub Pages 与本地构建同哈希 `3EB8A94F52FC4024695326DE17999A74937D70ACE96F7BD024E6437F78D456C9`；CI run `46831683771`、Pages run `46831683698`、Release run `46832429775` 均 success；`/releases/latest` 指向 v1.4.1。
- 第一轮结构整理：旧单体和旧模块备份已移到 `archive/legacy-2026-11-28/src/`；`fileInput`/`imgInput` 改为首次使用时创建；工作区索引上限 2000，截断时标记 `State.workspaceIndexTruncated` 并提示，不再静默漏文件。
- 欢迎页使用标准 Markdown 空行，通过 `body.welcome-doc` 隐藏非活动纯空段落，不再依赖“源码刻意不留空行”；旧版欢迎页草稿通过 `me-welcome-rev` 自动失效一次并备份到 `me-draft-backup-welcome`。
- 可编辑 HTML 导出的正文通过 `<script type="application/json" id="me-export-doc">` payload 注入；`init()` 检测到 `me-exported` meta 或 payload 即按导出文件加载，不再搜索自身源码里的欢迎页字符串。导出实现拆分在 `src/modules/export/shared.js`、`html.js`、`word.js`。
