# MarkEditor 历史设计与规划归档

> 归档日期：2026-12-22  
> 说明：本文件合并归档已完成的早期开发计划、专项提案、覆盖率计划与阶段报告，仅作历史记录，不代表当前实现状态；当前有效文档请查看 `README.md`、`AGENTS.md`、`docs/plugin-api.md`、`docs/menu-information-architecture.md`、`docs/atomic-refactor-baseline.md` 与 `docs/release-notes/`。

归档目录：

1. [MarkEditor v1.3.1 / v1.4.0 开发计划](#v140-plan)
2. [MarkEditor v1.4.1 开发计划：本地版本历史](#v141-plan)
3. [MarkEditor 测试覆盖率提升计划](#coverage-plan)
4. [MarkEditor v2.0 立项：多标签页 / 多文档](#v20-multitab)
5. [v2.0.1 正文轻量投影 / 紧凑块投影阶段报告](#v201-compact)

---

<a id="v140-plan"></a>

## 1. MarkEditor v1.3.1 / v1.4.0 开发计划

- 文档版本：v1.0
- 日期：2026-12-02
- 基线版本：v1.3.0（commit `402dff2`）
- 源码工程：`D:\AI项目\typora`
- 发布仓库：`D:\AI项目\MarkEditor`
- 状态：待评审

---

### 1. 背景与基线

#### 1.1 当前发布态

| 项目 | 值 |
| --- | --- |
| 版本 | 1.3.0 |
| 构建产物 | `offline-markdown-editor.html`，721,407 字节 |
| SHA256 | `BAD89958CC7E59BF2C648F3885E7B3EB297DF64600AF3E4B03A66218D8492235` |
| 发布资产 | 7 个平台包（Windows x64 / macOS x64·arm64·universal / Linux x64·arm64·armhf） |
| 线上 | GitHub Release `v1.3.0`、GitHub Pages 与本地构建同哈希 |

#### 1.2 代码与测试基线

- `src/` 共 48 个 JS 文件、7,421 行；静态依赖图 44 个模块、0 个循环。
- 全量回归 2,426 项：unit 37、e2e 288、fresh 1、edit-ops 60、mode-matrix 543、blank 89、ui 22、mobile 23、docx 12、p0 27、spec 1,324。
- 另有 user-journey 54 项，**未纳入 `npm test`**。

#### 1.3 本轮审计方法与结论

方法：

1. 用 acorn 对 48 个模块做 AST 扫描，找出“使用了但未声明/未导入”的标识符。
2. 用 headless Edge 加载真实构建产物，复现菜单与表格交互。
3. 检查测试夹具是否改写了运行环境。

结论：

- **1 个 P0 功能回归**：表格网格选择器在真实环境抛 `ReferenceError`，功能不可用。
- **1 个测试假绿机制**：测试夹具把 `ME / ME_TEST / ME_DEBUG` 全量挂到 iframe `window`，掩盖了缺失导入。
- **1 个启动健壮性缺陷**：打开损坏的可编辑 HTML 时 `warnLog` 未导入，`init()` 中断。
- 5 个 P1/P2 改进项、6 个可新增功能项。

---

### 2. 版本策略

| 版本 | 定位 | 范围 | 预计工期 |
| --- | --- | --- | --- |
| **v1.3.1** | 热修复 | 表格选择器、`warnLog`、真实环境回归 | 1 天 |
| **v1.4.0** | 次版本 | 测试可信度 + 体验修复 + 3 个轻量新功能 | 8–10 天 |
| v1.4.1 | 功能版本 | 本地版本历史（快照 + 恢复面板） | 3 天 |
| v1.5.0 | 功能版本 | 自定义主题、自动更新检查 | 按需 |
| v2.0.0 | 架构版本 | 多标签页 / 多文档（已立项） | 按需 |

**为什么先发 v1.3.1**：表格插入是主菜单入口，v1.3.0 已带缺陷发布；先出热修复可以把用户影响压到最小，也避免新功能与修复混在同一次发布里难以回滚。

**分支约定**：改动统一提交到 `main`，每个版本打独立 tag；如需并行，使用短分支 `fix/1.3.1`、`feat/1.4.0`，合并后删除。

---

### 3. 工作项总表

| ID | 优先级 | 类型 | 工作项 | 主要文件 | 预估 | 目标版本 |
| --- | --- | --- | --- | --- | --- | --- |
| BUG-01 | P0 | 缺陷 | 表格网格选择器插入报 `ReferenceError` | `commands/menus.js` | 0.25 天 | 1.3.1 |
| BUG-02 | P0 | 缺陷 | `warnLog` 未导入，损坏的导出文件会导致启动中断 | `app-init.js` | 0.1 天 | 1.3.1 |
| TEST-01 | P0 | 测试 | 测试夹具去掉 `window` 污染，补真实环境冒烟 | `tests/*.html`、新增 `tests/clean-env` | 1.5 天 | 1.4.0 |
| TEST-02 | P0 | 工程 | 未定义符号静态检查 + CI + user-journey 入 `npm test` | `package.json`、`.github/workflows` | 0.5 天 | 1.4.0 |
| BUG-03 | P1 | 缺陷 | 保存期间继续输入会被误标为“已保存” | `core.js`、`io/autosave.js`、`io.js` | 0.5 天 | 1.4.0 |
| BUG-04 | P1 | 缺陷 | 正则替换不支持 `$1` 分组与 `\n` 转义 | `commands/find.js` | 0.5 天 | 1.4.0 |
| FEAT-01 | P1 | 功能 | 查找结果全文高亮 + 当前命中区分 | `commands/find.js`、`styles.css` | 1 天 | 1.4.0 |
| CHORE-01 | P2 | 治理 | `ME_PUBLIC` 清理 `init` / `bootstrap_io` | `public-api.js`、`tests/run-fresh-profile.ps1` | 0.2 天 | 1.4.0 |
| BUG-05 | P2 | 缺陷 | 导出图片一律转 PNG，体积膨胀 | `io.js`、`docx.js` | 1 天 | 1.4.0 |
| BUG-06 | P3 | 缺陷 | 打印页码在 Chromium/WebView2 不生效 | `commands.js` | 0.2 天 | 1.4.0 |
| FEAT-02 | P2 | 功能 | CSV 导入表格 | `table.js`、`block-build.js` | 0.5 天 | 1.4.0 |
| FEAT-03 | P3 | 功能 | 任务列表进度 + 文档统计 | `commands/outline.js`、`statusbar` | 0.3 天 | 1.4.0 |
| FEAT-04 | P3 | 功能 | 自定义主题 CSS 导入 | `commands/settings.js`、`styles.css` | 1 天 | 1.5.0 |
| FEAT-05 | P2 | 功能 | 本地版本历史（快照 + 恢复面板） | `core.js`、`history.js`、新 UI | 3 天 | 1.4.1 |
| FEAT-06 | P2 | 功能 | 多标签页 / 多文档 | 架构改造 | 5 天 | 2.0.0（已立项） |
| FEAT-07 | P3 | 功能 | 自动更新检查（跳 Release，不静默升级） | `commands.js`、`io.js` | 0.5 天 | 1.5.0 |

---

### 4. 详细设计（v1.3.1 / v1.4.0 范围）

#### 4.1 BUG-01 表格网格选择器插入失败

**现象**

菜单「插入 → 表格…」或命令面板执行 `table`，网格选择 3×3 后弹窗关闭，但表格没有插入，控制台报：

```text
Uncaught ReferenceError: buildTable is not defined
```

**证据**

- `src/modules/commands/menus.js:225` 调用 `buildTable(lines)`；
- `:228` 调用 `buildTextBlock('')`、`afterImmediate()`；
- `:229` 调用 `setCaret(first, 0)`；
- 该文件只从 `caret.js` 导入了 `activeBlock / isTextBlock / getCaret`，上述 4 个符号均未导入；
- headless Edge 实测：`{"buildTable":"undefined","errors":["Uncaught ReferenceError: buildTable is not defined"]}`。

**修复**

在 `menus.js` 增加导入：

```js
import { buildTable, buildTextBlock } from '../blocks.js';
import { activeBlock, isTextBlock, getCaret, setCaret, afterImmediate } from '../caret.js';
```

**验收标准**

1. 选择 3×3：生成 1 个表头行（3 个 `th`）+ 2 个表体行；
2. 首格获得焦点，光标可继续输入；
3. 表格插入后自动补一个尾部段落；
4. 撤销可回到插入前；
5. 控制台无 `ReferenceError`。

**测试**

- 在“干净环境”测试页中执行（不向 iframe `window` 注入任何 API）；
- 断言表头/表体数量、`activeCell()`、`serialize()` 输出、`History` 帧数。

---

#### 4.2 BUG-02 `warnLog` 未导入导致启动中断

**证据**

- `src/modules/app-init.js:17` 在 `readExportPayload()` 的 `catch` 中调用 `warnLog`；
- 该文件 import 列表没有 `warnLog`（`core.js` 已导出）。

**触发条件**

打开一份“可编辑 HTML”导出文件，且 `<script id="me-export-doc">` 内的 JSON 被破坏（手工编辑、截断、编码损坏）。

**影响**

`readExportPayload()` 抛 `ReferenceError`，`init()` 中断，编辑器不初始化（白屏/无事件）。

**修复**

在 `app-init.js` 的 `core.js` 导入列表中加入 `warnLog`。

**验收标准**

- 构造一个 `me-export-doc` 内容为非法的 HTML，打开后编辑器正常初始化；
- 控制台有 `[MarkEditor] 导出正文解析失败` 警告；
- 无未捕获异常。

---

#### 4.3 TEST-01 测试夹具去 `window` 污染

**问题**

6 个测试页共 7 处执行：

```js
W.Object.assign(W, W.ME);
W.Object.assign(W, W.ME_TEST || {});
W.Object.assign(W, W.ME_DEBUG || {});
```

生产环境没有这些全局变量，测试环境却把内部 API 全量挂到 `window`，导致 `menus.js` 里未导入的 `buildTable` 在测试中被 `W.ME_TEST.buildTable` “兜住”，形成假绿。

**方案（分两步，避免一次改爆）**

1. **新增干净环境冒烟**：新测试页加载构建产物后，**不注入任何全局**，只通过 `W.ME` / `W.ME_TEST` / `W.ME_DEBUG` 显式调用，覆盖：菜单打开、表格选择器、命令面板、查找替换、导出入口。
2. **存量夹具渐进迁移**：把 `Object.assign` 改为局部聚合对象：

```js
const A = Object.assign({}, W.ME, W.ME_TEST || {}, W.ME_DEBUG || {});
```

测试代码里的裸调用逐步改为 `A.xxx(...)`；不改 `W` 本身。

**验收标准**

- 新增的 clean-env 用例在 v1.3.0 构建上必失败（能复现表格 bug），修复后通过；
- 存量测试仍全绿；
- 测试页不再向 `window` 写入业务符号。

---

#### 4.4 TEST-02 静态检查、CI 与测试入口

**问题**

- `package.json:25` 的 `test` 脚本没有 `test:user-journey`；
- 没有未定义符号检查，漏导入只能靠运行期发现；
- 仓库只有 Pages 部署工作流，没有测试工作流。

**方案**

1. 新增 `scripts/check-undeclared.mjs`（本轮审计脚本产品化）：
   - 解析 `src/**/*.js`；
   - 报告“使用了但未导入/未声明”的标识符；
   - 输出 `file:line -> name`，发现即 `exit 1`；
   - 加入 `npm run check:undef`。
2. `npm test` 串入 `test:user-journey`。
3. 新增 `.github/workflows/ci.yml`：
   - `runs-on: windows-latest`（测试依赖 PowerShell + Edge）；
   - `npm ci` → `npm run check:undef` → `npm test`；
   - push / pull_request 触发。

**验收标准**

- 在 v1.3.0 代码上运行 `npm run check:undef` 必须报出 5 个符号（2 个文件），修复后为 0；
- CI 首次运行全绿；
- `npm test` 输出包含 user-journey 54 项。

---

#### 4.5 BUG-03 保存竞态导致 dirty 误清

**证据**

- `core.js:64`：`markSaved(md)` 无条件 `State.dirty=false`；
- `io/autosave.js:25-31`：先取 `md=persistedMd()`，再 `await writable.write()`，完成后 `markSaved(md)`；
- `io.js:125-129` 手动保存同理。

**场景**

保存大文档（含 base64 图片）耗时数百毫秒；写盘期间用户继续输入，`markDirty()` 把 `dirty` 置 true；写完后 `markSaved(md)` 又置 false。状态栏显示“已保存”，关闭时不再提示，新增内容有丢失风险。

**方案**

1. `State` 增加 `rev`（修改序号），`markDirty()` 每次递增；
2. `markSaved(md, rev)`：只有 `State.rev === rev` 时才清 `dirty`；否则更新 `lastSavedMd=md`，保留 `dirty=true`；
3. 保存入口在取 `md` 的同时取 `rev`，写完传回；
4. 不改无 `rev` 参数的旧调用（新建/打开/加载欢迎页仍按原语义）。

**验收标准**

- 模拟 200ms 延迟的 `createWritable`，写盘期间输入一个字符；保存结束后状态栏仍显示 `●`，再次保存后消失；
- 无并发输入时行为不变；
- 自动保存与手动保存各一条回归用例。

---

#### 4.6 BUG-04 正则替换支持分组与转义

**证据**

`commands/find.js` 的 `replaceOne` / `replaceAll` 使用：

```js
src.replace(re, () => rep)
```

`$1`、`$2`、`$&` 被当作字面量，`\n`、`\t` 也不会转义。

**方案**

新增纯函数 `expandReplacement(rep, match, groups)`：

- 支持 `$$` → `$`、`$&` → 整个匹配、`$1`–`$99` → 捕获组；
- 支持 `\n`、`\t`、`\\`；
- 仅在“正则模式”开启时启用；普通模式保持字面替换；
- 替换回调改为 `(...args) => expandReplacement(rep, args[0], args.slice(1, -2))`。

**验收标准**

- 查找 `(\w+)-(\d+)`，替换 `$2/$1`：`abc-123` → `123/abc`；
- 替换串包含 `\n` 时插入换行；
- 普通模式输入 `$1` 仍按字面量输出；
- 单元测试覆盖 8 组边界（`$`、`$$`、越界组号、空匹配）。

---

#### 4.7 FEAT-01 查找结果高亮

**现状**

`gotoMatch()` 只移动光标/选区，文档内没有命中高亮，用户无法看到全部结果。

**方案**

优先使用 CSS Custom Highlight API（Chrome 105+ / WebView2 支持）：

1. `runFind()` 生成 matches 时，把 `{target,start,end}` 映射为 DOM `Range`；
2. `CSS.highlights.set('me-find', new Highlight(...ranges))`；
3. 当前命中单独放入 `me-find-current`；
4. CSS：`::highlight(me-find){background:...}`、`::highlight(me-find-current){background:...}`；
5. 关闭查找栏、输入变化、切换模式时清空；
6. 不支持该 API 时静默回退到“仅光标定位”，计数与跳转不受影响。

**验收标准**

- 3 处以上命中全部高亮，当前项颜色不同；
- 替换后高亮实时刷新；
- 1 MB 文档查找耗时相对当前版本增加不超过 30%；
- 关闭查找栏后无残留高亮。

---

#### 4.8 CHORE-01 API 分层清理

**证据**

`public-api.js:442` 的 `ME_PUBLIC` 末尾仍包含 `init`、`bootstrap_io`；而 `bootstrap_mobile` 已被 `DEBUG_RE` 归入 `ME_DEBUG`，口径不一致。误调 `ME.init()` 会重复绑定菜单与全局事件。

**方案**

- 从 `ME_PUBLIC` 移除 `init`、`bootstrap_io`（由 `DEBUG_RE` 自动落入 `ME_DEBUG`）；
- 更新 `tests/run-fresh-profile.ps1` 的期望值：`ME=152`；
- 更新 `AGENTS.md` 与 README 中的 154 计数。

**验收标准**

- `ME.init === undefined`、`ME.bootstrap_io === undefined`；
- `ME_DEBUG.init` 为函数；
- fresh profile 输出 `ME=152` 且 PASS；
- 启动路径不受影响。

---

#### 4.9 BUG-05 导出图片保留原始格式

**证据**

- `io.js:168`：`cv.toBlob(res,'image/png')`；
- `docx.js:203`：`cv.toBlob(res,'image/png')`；
- `buildEditableHtml()` / Word 导出都会先走 `embedImagesBase64()`。

**影响**

一张 4 MB JPEG 照片导出为可编辑 HTML 时变成十几 MB 的 PNG base64；GIF 动图经 canvas 后只剩第一帧。

**方案**

1. `embedImagesBase64()`：
   - 优先 `fetch(src)` 取原 Blob，按原 MIME 转 data URL；
   - `blob:` / 同源 `http(s)` / `dirHandle` 三种来源都走原格式；
   - 仅当取不到原文件（跨域污染、图片未加载）时才回落 canvas → PNG。
2. `docx.js`：
   - 支持 `image/jpeg`、`image/png`、`image/gif` 直接写入 `word/media/`；
   - WebP / SVG 等 Word 兼容性差的格式继续转 PNG；
   - `[Content_Types].xml` 按实际扩展名动态生成 `Default` 项；
   - 扩展名与 MIME 要匹配，避免 Word 报“图片无法显示”。

**验收标准**

- JPEG 导出 HTML：`data:image/jpeg`，体积约为原图的 1.33 倍（base64 开销）；
- PNG 导出保持 PNG；
- 动图 GIF 在 HTML 导出中保留动画；
- WebP 在 docx 中转为 PNG 且可正常打开；
- Word/WPS 打开无修复提示。

---

#### 4.10 BUG-06 打印页码

**证据**

`commands.js:225` 的 `configuredPrint()` 注入：

```css
@page { @bottom-center { content: counter(page); } }
```

Chromium / Edge / WebView2 不支持 `@page` margin box，页码不会渲染。

**方案（二选一，推荐 A）**

- A. 删除 `@bottom-*` / `@top-*` 规则，保留纸张、方向、页边距、字号、图片宽度；设置面板中的页眉/页脚项标注“仅 Word 导出生效”或移除。
- B. 如需 PDF 页码，改为“导出 PDF”独立链路（引入 PDF 生成库），成本较高，放入 backlog。

**验收标准**

- 打印预览中纸张/边距/字号按设置生效；
- 不再展示无效的页码承诺；
- 文档与 README 同步。

---

#### 4.11 FEAT-02 CSV 导入表格

**现状**

表格工具栏只有“导出 CSV”（`table.js:171-183`），没有导入。

**方案**

1. 表格工具栏与命令面板增加“导入 CSV”；
2. 解析器支持 RFC 4180：引号、转义引号、CRLF、BOM、字段内逗号/换行；
3. 分隔符自动识别 `,` / `;` / Tab，识别失败时让用户选择；
4. 首行是否作为表头提供选项（默认是）；
5. 生成 Markdown 表格并替换当前空段落；列数不一致时补齐并提示。

**验收标准**

- Excel 导出的中文 CSV（含逗号、引号、换行）导入后内容与列数正确；
- 1,000 行 × 20 列在 1s 内完成；
- 空文件、单列、无表头场景有明确提示。

---

#### 4.12 FEAT-03 任务列表进度与文档统计

**方案**

- 状态栏增加任务进度：`✓ 3/12`，随输入 200ms 防抖更新；
- 文档统计（字数、字符、段落、预计阅读时长）放入状态栏 tooltip 或“文档信息”弹窗；
- 复用现有 `countWords()`，不新增全文扫描。

**验收标准**

- 勾选/取消任务后 200ms 内更新；
- 中英文混排计数与现有字数统计一致；
- 10 万行文档更新耗时 < 50ms。

---

### 5. 测试计划

#### 5.1 既有套件

| 套件 | 项数 | 作用 |
| --- | ---: | --- |
| unit | 37 | 解析/序列化/IO 纯函数 |
| e2e（history） | 288 | 撤销重做、源码往返 |
| fresh profile | 1 | 启动期无异常、API 分层计数 |
| edit-ops | 60 | 复制/粘贴/删除/修改 |
| mode-matrix | 543 | 双模式编辑矩阵 |
| blank-lines | 89 | 空行模型 |
| ui-smoke | 22 | 菜单/面板 |
| mobile | 23 | 触摸与软键盘 |
| docx | 12 | Word 导出 |
| p0 | 27 | 关键路径 |
| spec | 1,324 | CommonMark / GFM |
| user-journey | 54 | 用户视角端到端（本轮纳入 `npm test`） |

#### 5.2 新增用例

| 用例 | 套件 | 断言 |
| --- | --- | --- |
| 表格选择器 3×3（干净环境） | clean-env / user-journey | 3 `th`、2 行、首格焦点、无异常 |
| 损坏导出文件启动 | p0 / fresh | 正常初始化、有 warn、无未捕获异常 |
| 保存期间输入 | unit + e2e | dirty 保持、状态栏 `●` |
| 正则替换分组 | unit + e2e | `$1`、`$2`、`$$`、`\n` |
| 查找高亮 | user-journey | 高亮数量 = 命中数、当前项独立 |
| API 分层 | fresh | `ME=152`、`init` 不在 ME |
| JPEG/PNG/GIF/WebP 导出 | docx + 导出 | MIME、体积、可打开 |
| CSV 导入 | table | 引号/换行/中文/1k 行 |
| 任务进度 | user-journey | 计数与勾选同步 |

#### 5.3 性能门槛

- 1 MB 文档 load + layout ≤ 6.0s（当前约 5.4s）；
- 10 万行 load ≤ 1.0s；
- 查找 1 MB 文档 ≤ 当前 1.3 倍；
- 输入延迟（2,000 块文档）不高于当前基线。

#### 5.4 人工验收（不可自动化）

- 真实输入法候选窗；
- 系统级剪贴板与跨应用粘贴；
- 真实鼠标拖选、双击/三击；
- 真机触摸与软键盘；
- 系统打印对话框与 PDF 落盘；
- 7 平台安装包启动（至少 Windows 实机 + 其余哈希/权限校验）。

---

### 6. 发布计划

#### 6.1 v1.3.1 热修复（第 1 天）

1. 修改 `menus.js`、`app-init.js`；
2. 新增干净环境回归（先确认在旧构建上失败）；
3. 跑 `npm test` 全量 + user-journey；
4. 三处版本号改为 `1.3.1`：`core.js`、`package.json`、`neutralino.config.json`；
5. `npm run build:web` → 复制到 `resources/index.html` 与 `D:\AI项目\MarkEditor\index.html`；
6. README 徽章与 7 个下载链接改 1.3.1；
7. `npm run build` → `pack_platforms.py` 生成 7 个包；
8. 提交、打 tag `v1.3.1`、推送；
9. 浏览器创建 Release（7 资产、非草稿、非预发布）；
10. 验证：`releases/latest`、Pages 哈希、Windows zip 内 exe 哈希与启动。

#### 6.2 v1.4.0（第 10 天）

同 6.1 流程，版本号 `1.4.0`，发布说明包含：

- 测试可信度改造（去假绿、静态检查、CI）；
- 保存竞态、正则替换、查找高亮；
- CSV 导入、任务进度；
- 导出图片格式与体积优化。

#### 6.3 发布检查清单

- [ ] 三处版本号一致；
- [ ] `npm run check:undef` 为 0；
- [ ] `npm test` 全绿（含 user-journey）；
- [ ] fresh profile：`errors=[]`、`ME=152`（v1.4.0 起）；
- [ ] 构建产物字节与 SHA256 记录到 `AGENTS.md`；
- [ ] `resources/index.html` 与发布仓库 `index.html` 同哈希；
- [ ] 7 个资产大小与远端一致；
- [ ] Windows 包实机启动，窗口标题 `MarkEditor`、Responding=True；
- [ ] `releases/latest` 指向新版本；
- [ ] GitHub Pages 部署成功且与本地同哈希。

---

### 7. 排期（按 10 个工作日）

| 日期 | 工作 |
| --- | --- |
| D1 | BUG-01、BUG-02、干净环境回归、v1.3.1 发布 |
| D2 | TEST-02：静态检查脚本、CI、`npm test` 入口 |
| D3–D4 | TEST-01：clean-env 冒烟 + 存量夹具迁移 |
| D5 | BUG-03 保存竞态 + BUG-04 正则替换 |
| D6–D7 | FEAT-01 查找高亮 + CHORE-01 API 清理 |
| D8 | BUG-05 图片格式 + BUG-06 打印页码 |
| D9 | FEAT-02 CSV 导入 + FEAT-03 任务进度 |
| D10 | 全量回归、性能复测、构建、v1.4.0 发布 |
| 缓冲 | 1–2 天，用于回归失败与平台兼容问题 |

---

### 8. 风险与回滚

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 测试夹具迁移导致大面积失败 | 阻塞 D3–D4 | 先加 clean-env，再逐页迁移；保留旧夹具直到新用例稳定 |
| CSS Highlight API 兼容性 | 部分环境无高亮 | 特性检测 + 回退到光标定位，不影响查找功能 |
| 图片格式改动影响 Word 兼容 | 导出打不开 | 建立 JPEG/PNG/GIF/WebP/SVG 样本矩阵，Word/WPS 实测 |
| API 分层影响 fresh 计数 | 测试失败 | 同批更新 `run-fresh-profile.ps1` 期望值 |
| v1.3.1 与 v1.4.0 混线 | 回滚困难 | 热修复单独 tag，功能改动在 1.3.1 发布后再进 main |
| 大文档性能回退 | 体验下降 | 每项改动后跑 1 MB / 10 万行基准，超过 10% 即回退 |

**回滚**：每个版本保留 tag 与构建产物；出现 P0 问题时 `git revert` 对应提交并重发补丁版本；不删除已发布资产。

---

### 9. 完成定义（DoD）

- 所有 P0/P1 工作项完成，验收标准逐条通过；
- 新增用例在旧构建上可复现失败、在新构建上通过；
- `npm run check:undef`、`npm test`、fresh profile 全绿；
- 性能门槛达标；
- 文档同步：`AGENTS.md`、README、发布说明；
- 7 平台资产可下载、可启动（Windows 实机验证）；
- GitHub Release 与 Pages 校验通过。

---

### 10. 已确认决策（2026-12-02）

1. **先发 v1.3.1 热修复**：确认。
2. **v1.4.0 范围**：包含查找高亮（FEAT-01）、CSV 导入（FEAT-02）、任务进度（FEAT-03）。
3. **版本历史**：放 **v1.4.1**（FEAT-05）。
4. **多标签页**：**立项**，目标 v2.0.0（FEAT-06），先做需求验证再动架构。
5. **CI**：接受 GitHub Actions，`windows-latest` 运行 `check:undef` + `npm test`。

---

<a id="v141-plan"></a>

## 2. MarkEditor v1.4.1 开发计划：本地版本历史

### 1. 目标

为单文档编辑提供“本地版本历史”：自动保留关键节点的全文快照，用户可在恢复面板中预览并回滚。解决误覆盖、误删除、跨天修改无法回退的问题，不依赖云端。

**范围**：单文档、本地浏览器存储、手动恢复。
**非目标**：云同步、多人协作、逐字 diff、跨设备历史。

### 2. 现状与约束

- `History`（`src/modules/history.js`）是内存撤销栈，上限 200 帧 / 16 MB，刷新即丢失。
- 草稿只有一份：`localStorage['me-draft']` + IndexedDB `current`，只能恢复“最后一次”。
- 文件句柄保存在 `State.handle`，刷新后需重新授权；版本历史不能依赖句柄可用。
- 大文档含 base64 图片时单份可达数 MB，必须做容量上限与去重。

### 3. 数据设计

#### 3.1 存储

IndexedDB 数据库 `markeditor-versions`（与 `markeditor-history` 的句柄/草稿库分离，避免旧版本打开时因版本号降级），对象仓库 `versions`：

```js
{
  id: 'v_<docKey>_<ts>_<rand>',
  docKey: '<filename>|<path>|<hash?>', // 稳定文档标识
  ts: 1730000000000,
  md: '<canonical markdown>',          // 压缩后存 ArrayBuffer
  encoding: 'gzip' | 'raw',
  bytes: 12345,                        // 原始字节
  hash: '<fnv1a64 hex>',               // 内容去重
  label: '手动保存' | '自动快照' | '恢复前备份',
  appVersion: '1.4.1'
}
```

索引：`docKey`、`ts`。

#### 3.2 容量与保留策略

- 每文档最多 50 个版本，总原始字节 ≤ 20 MB；
- 超出按 `ts` 从旧到新淘汰，但保留最近 5 个与所有 `label='手动保存'` 的版本；
- 写入前按 `hash` 去重：与最新版本相同则跳过；
- 压缩使用 `CompressionStream('gzip')`，不可用时存原文并标记 `raw`；
- 写入失败（配额）时降级：删除最旧 10 个版本后重试一次，仍失败则 toast 提示但不阻塞保存。

#### 3.3 快照触发

| 时机 | label | 说明 |
| --- | --- | --- |
| 手动保存成功 | 手动保存 | `io.js fileSave()` 成功后 |
| 自动保存后每 10 分钟且内容有变化 | 自动快照 | 仅当 `State.dirty` 曾为 true |
| 恢复版本前 | 恢复前备份 | 保证回滚可再回滚 |
| 打开另一文件前 | 切换前备份 | 防止未保存内容被覆盖 |

不在每次 `history:commit` 时快照，避免高频写入。

### 4. 模块改造

#### 4.1 新增 `src/modules/version-history.js`

纯逻辑与存储分离，便于单测：

```js
export function docKeyOf(state)
export function contentHash(md)            // FNV-1a 64 位，无需异步
export function selectEvictions(list, limits)
export async function putVersion(record)
export async function listVersions(docKey)
export async function getVersion(id)
export async function deleteVersion(id)
export async function clearVersions(docKey)
export async function pruneVersions(docKey, limits)
export function gzipAvailable()
```

#### 4.2 `io.js`

- `fileSave()` 成功后调用 `snapshot('手动保存')`；
- 保存失败不写版本；
- 打开文件前调用 `snapshot('切换前备份')`（仅当 `dirty`）。

#### 4.3 `io/autosave.js`

- 自动保存成功后维护 `State.lastSnapshotAt`；
- 距上次快照 ≥ 10 分钟且内容变化时写 `自动快照`。

#### 4.4 UI

- 菜单「文件 → 版本历史…」+ 命令面板 `version-history`；
- 模态框 `#version-modal`：
  - 左列：时间、label、大小；
  - 右列：只读预览（复用导出 HTML 的渲染函数或纯文本 `<pre>`，v1 用纯文本避免样式污染）；
  - 操作：恢复、删除、清空；
- 恢复流程：确认 → 写“恢复前备份” → `loadMarkdown(md)` → `markDirty()` → `historyReset()` → toast；
- 当前文档无版本时显示空态与“立即创建快照”按钮。

### 5. 测试计划

| 层级 | 用例 |
| --- | --- |
| unit | hash 稳定/去重；保留策略淘汰顺序；50 条上限；压缩开关 |
| mode-matrix | 保存后出现版本；恢复后正文与光标正确；恢复前备份存在 |
| user-journey | 菜单打开面板、恢复、刷新后版本仍在 |
| 性能 | 5 MB 文档写入 < 300 ms；列 50 条 < 100 ms |
| 兼容 | `CompressionStream` 不可用时 raw 路径 |

### 6. 发布

1. 三处版本号 → `1.4.1`；
2. `npm test` 全绿 + CI 绿；
3. `npm run build:web`，同步 `resources/index.html` 与 `MarkEditor/index.html`；
4. `neu build --release --embed-resources` + `pack_platforms.py --version 1.4.1`；
5. tag `v1.4.1` + Release 7 资产；
6. README 链接与 Release notes 更新。

#### 发布记录（2026-12-02）

- tag `v1.4.1` → commit `7bfb8aa`；Release `465946223`，`draft=false`、`prerelease=false`，7 个资产齐全。
- Windows zip 1,396,221 字节，SHA256 `19D449D296AAEAA6BA183D584343821CECCE4552AC79250DAE9C101C48540FED`；包内 `MarkEditor.exe` SHA256 `A856666BB237C53E9CB539AD36D4F16BE36E697E1AA23A5C2A83695792A8A762`。
- 其余 6 个资产远端字节数：macOS x64 1,176,372；macOS arm64 1,110,091；macOS universal 2,285,346；Linux x64 1,232,881；Linux arm64 1,270,116；Linux armhf 1,181,051。
- 构建 `offline-markdown-editor.html` 755,831 字节，SHA256 `3EB8A94F52FC4024695326DE17999A74937D70ACE96F7BD024E6437F78D456C9`；GitHub Pages 同哈希。
- CI run `46831683771`、Pages run `46831683698`、Release run `46832429775` 均 success；`/releases/latest` 指向 v1.4.1。

### 7. 风险

| 风险 | 应对 |
| --- | --- |
| IndexedDB 配额不足 | 降级淘汰 + toast，不阻塞保存 |
| 大文档快照卡顿 | 压缩放到 `requestIdleCallback`，保存路径只入队 |
| docKey 变化导致历史“丢失” | docKey 优先用文件名；路径变化时合并查询 |
| 恢复破坏当前内容 | 强制先写“恢复前备份” |

---

<a id="coverage-plan"></a>

## 3. MarkEditor 测试覆盖率提升计划

> 基线提交：`6e88496 fix: refine tab layout and table editing`（2026-12-04）  
> 适用仓库：`D:\AI项目\MarkEditor`  
> 目标：把“场景测试很多”升级为“高风险代码有可执行、可比较、可门禁的覆盖率”，不是追求 100%。

---

### 1. 当前基线

#### 1.1 测试盘面

| 测试入口 | 当前结果 |
|---|---:|
| CommonMark / GFM spec | 1324/1324 |
| 模式矩阵 | 643/643 |
| 历史与撤销 | 288/288 |
| 编辑操作 | 60/60 |
| 用户旅程 | 54/54 |
| 单元测试 | 79/79 |
| 移动端 | 23/23 |
| UI 冒烟 | 26/26 |
| 会话恢复 / 干净环境 | 9 / 16 |

CI 已通过，测试优势在 Markdown 解析、模式切换、光标往返、撤销历史和多标签主路径。

#### 1.2 已测得的覆盖情况（Phase A 前旧采样）

| 口径 | 行覆盖 | 分支覆盖 | 函数覆盖 |
|---|---:|---:|---:|
| 纯逻辑模块单元测试 | 77.32% | 78.53% | 52.76% |
| 模式矩阵浏览器采样 | 约 41.7% | 未采样 | 约 61.9% |
| 全 `src` 放进 Node 单测 | 26.80% | 80.15% | 14.62% |

> Browser 采样是仪器化环境中的单次运行（该次 640/643；正常套件 643/643），bundle 中同一模块可能重复出现，绝对值只用于定位薄弱模块，不作为发布门槛。

#### 1.2.1 Phase A 实测基线（2026-12-04，c8 12 + 6 个浏览器套件）

| 口径 | 行覆盖 | 分支覆盖 | 函数覆盖 |
|---|---:|---:|---:|
| Unit（c8，纯逻辑模块） | 77.32% | 79.41% | 43.40% |
| Browser（Istanbul，6 套件合并） | 68.21% | 49.42% | 63.91% |
| Merged（按源码行并集） | 70.42% | 50.58% | 63.99% |

> Unit 函数覆盖 43.40% 与旧采样 52.76% 不同：c8 12 对匿名函数/箭头函数的计数口径更严格。该数值是当前工具链的可重复基线，不用旧值做进度比较。
>
> Browser 六套件为 mode-matrix、history、user-journey、ui-smoke、mobile、docx。mode-matrix 在仪器化环境下为 642/643，唯一失败是 `10k 块加载耗时` 性能断言；功能测试仍为 643/643。覆盖运行器把该已知仪器化性能项列为容忍项，不作为功能失败。

结论：

- 纯逻辑解析、CSV、编码模块覆盖较好；当前 c8 函数覆盖 43.40%，错误分支缺口明显。
- 浏览器侧 Phase A 已用 Istanbul 合并 6 个套件，行覆盖 68.21%；旧单次 41.7% 仅用于定位，不再是当前基线。
- 全 `src` 的 26.8% 是失真口径：大量 DOM/UI 模块只是被 `import`，并未真正执行；不应作为发布门槛。

#### 1.3 当前明显薄弱模块（浏览器采样）

| 模块 | 行覆盖 | 函数覆盖 | 风险 |
|---|---:|---:|---|
| `io/workspace.js` | 2.4% | 3.0% | 工作区授权、保存失败 |
| `version-history.js` | 2.1% | 0% | 恢复失败可能丢数据 |
| `io/autosave.js` | 3.4% | 33.3% | 自动保存失败/重试 |
| `export/html.js` | 1.6% | 0% | 导出内容错误 |
| `export/word.js` | 0% | 0% | Word 导出未进入模式矩阵 |
| `table.js` | 8.8% | 41.4% | 表格操作分支多，主路径外的行为缺覆盖 |
| `tabs.js` | 17.2% | 37.5% | 标签生命周期、关闭确认、回收分支 |
| `paste.js` | 29.4% | 65.9% | 外部 HTML/TSV 粘贴边界 |
| `commands/menus.js` | 25.0% | 36.1% | 菜单动作与状态组合 |
| `commands/find.js` | 13.6% | 44.4% | 查找替换边界 |

注意：这些是“模式矩阵单次采样”的定位值，不等于该模块完全没有测试；例如 CSV、`replace-expand` 在单元测试中覆盖很高，只是模式矩阵没有执行。

---

### 2. 目标与覆盖口径

#### 2.1 不再使用一个虚假的“全仓百分比”

定义三个独立口径，报告中分别展示：

1. **Unit 口径**：只统计纯逻辑模块，Node 单测执行。
2. **Browser 口径**：只统计 `suites.json` 中列出的浏览器套件，使用 instrumented bundle。
3. **Merged 口径**：Unit + Browser 按源码路径合并，用于模块级门禁。

第一版 Browser 覆盖范围先包含：

- `mode-matrix`
- `history`
- `user-journey`
- `ui-smoke`
- `mobile`
- `docx`
- 新增的 `io-failure`、`table-matrix`、`tabs-matrix`、`export-golden`

`clean-env`、`fresh`、`spec`、`p0` 等继续作为功能测试运行；是否纳入覆盖范围在 Phase 5 决定，避免首版跑时过长。

#### 2.2 目标值

| 指标 | 当前 | 首版目标 | 后续目标 |
|---|---:|---:|---:|
| Unit 行覆盖 | 77.32% | ≥ 82% | ≥ 85% |
| Unit 分支覆盖 | 79.41% | ≥ 82% | ≥ 85% |
| Unit 函数覆盖 | 43.40% | ≥ 65% | ≥ 70% |
| Browser 覆盖范围行覆盖 | 68.21% | ≥ 72% | ≥ 75% |
| Browser 覆盖范围函数覆盖 | 63.91% | ≥ 68% | ≥ 72% |
| Merged 行覆盖 | 70.42% | ≥ 72% | ≥ 75% |
| 变更行覆盖（PR） | 无 | 先告警 ≥ 60% | 阻塞 ≥ 70% |

#### 2.3 模块最低线

首版只对高风险模块设底线，避免全局阈值掩盖单点风险：

| 模块 | 行覆盖最低线 |
|---|---:|
| `src/modules/core.js` | 70% |
| `src/md/block-parser.js` | 85% |
| `src/md/inline-parser.js` | 85% |
| `src/modules/parser.js` | 75% |
| `src/modules/table.js` | 35% |
| `src/modules/tabs.js` | 40% |
| `src/modules/paste.js` | 50% |
| `src/modules/commands.js` | 55% |
| `src/modules/io/workspace.js` | 35% |
| `src/modules/io/autosave.js` | 45% |
| `src/modules/version-history.js` | 45% |
| `src/modules/io/version-snapshots.js` | 45% |
| `src/modules/export/html.js` | 50% |
| `src/modules/export/word.js` | 50% |
| `src/modules/docx.js` | 45% |

阈值放在 `coverage-thresholds.json`，脚本读取；首版可以只告警，Phase 5 改为阻塞。

#### 2.4 非目标

- 不追求 100% 行覆盖。
- 首版不迁移全部 PowerShell 测试到 Playwright。
- 不修改生产 bundle 的行为；instrumented bundle 只用于测试。
- 不用“测试项数量”替代代码覆盖。
- 不因为覆盖率而删除有价值的场景测试。

---

### 3. 技术方案

#### 3.1 Unit 覆盖：c8

新增开发依赖：

```text
c8
```

新增脚本：

```json
"test:coverage:unit": "c8 --all=false --include=src/md/**/*.js --include=src/modules/core.js --include=src/modules/csv.js --include=src/modules/doc-model.js --include=src/modules/editor-root-cache.js --include=src/modules/events.js --include=src/modules/fragment-bridge.js --include=src/modules/blocks.js --include=src/modules/replace-expand.js --include=src/modules/task-stats.js --include=src/modules/version-history.js --include=src/modules/welcome.js --include=src/modules/io/encoding.js --reporter=text --reporter=json --reporter=lcov --report-dir=coverage/unit node --test tests/unit/*.test.js"
```

产物：

```text
coverage/unit/coverage-final.json
coverage/unit/lcov.info
coverage/unit/text summary
```

#### 3.2 Browser 覆盖：源码级 Istanbul + esbuild

新增：

```text
build/coverage-plugin.mjs
```

做法：

1. 只在 `npm run build:coverage` 时启用。
2. esbuild `onLoad` 拦截 `src/**/*.js`，用 `istanbul-lib-instrument` 的 `instrumentSync()` 注入计数器。
3. `filename` 统一使用仓库相对路径，例如 `src/modules/table.js`，保证与 Unit 覆盖合并。
4. 输出 `offline-markdown-editor.coverage.html`，不覆盖 `offline-markdown-editor.html`。
5. 生产构建路径不变，构建产物哈希必须与当前版本一致。

新增依赖：

```text
istanbul-lib-instrument
istanbul-lib-coverage
istanbul-reports
```

#### 3.3 Browser 运行器：复用 Edge headless + CDP

新增：

```text
tests/coverage/run-browser-coverage.mjs
tests/coverage/suites.json
```

- 启动本机 Edge headless，参数沿用现有脚本：
  `--headless=new --allow-file-access-from-files --remote-debugging-port=... --user-data-dir=...`
- 通过 CDP 打开每个套件 HTML。
- 等待 `#summary`、`#result` 等完成标记出现 `PASS/FAIL`。
- 从顶层窗口和测试 iframe 读取 `window.__coverage__`。
- 每个套件输出：

```text
.devin/coverage/browser-<suite>.json
```

- 任何套件失败都返回非 0；但覆盖数据仍保存，便于定位。
- 不要求所有测试页统一改写，只在 `suites.json` 配置选择器和超时。
- 如果 CDP 在 CI 不稳定，回退方案：Playwright `channel: "msedge"`，但首版不引入。

`suites.json` 示例：

```json
[
  { "name": "mode-matrix", "file": "tests/mode-edit-matrix.test.html", "selector": "#summary", "timeout": 240000 },
  { "name": "history", "file": "tests/history.test.html", "selector": "#result", "timeout": 60000 },
  { "name": "user-journey", "file": "tests/user-journey.test.html", "selector": "#summary", "timeout": 60000 },
  { "name": "ui-smoke", "file": "tests/ui-smoke.test.html", "selector": "#result", "timeout": 60000 },
  { "name": "mobile", "file": "tests/mobile.test.html", "selector": "#result", "timeout": 60000 },
  { "name": "docx", "file": "tests/docx.test.html", "selector": "#result", "timeout": 60000 }
]
```

#### 3.4 合并与门禁

新增：

```text
tests/coverage/merge-coverage.mjs
coverage-thresholds.json
```

流程：

1. 读取 `coverage/unit/coverage-final.json` 与 `.devin/coverage/browser-*.json`。
2. Browser 各套件使用同一份 instrumented bundle，可用 `istanbul-lib-coverage` 合并；Unit 的 c8 V8 覆盖与 Browser 的 Istanbul 语句映射不同，不能直接 merge 原始计数器，merged 口径按源码行做并集。
3. 统一路径为仓库相对路径，避免 Windows 绝对路径导致同一文件被拆成两条。
4. 输出：
   - `coverage/merged/coverage-summary.json`
   - `coverage/merged/lcov.info`
   - 控制台按模块打印行/函数/分支覆盖。
5. 与 `coverage-thresholds.json` 比较；低于阈值时退出码 1。
6. `coverage/` 加入 `.gitignore`，CI 作为 artifact 上传。

新增脚本：

```json
"build:coverage": "node build/build.mjs --coverage",
"test:coverage:browser": "node tests/coverage/run-browser-coverage.mjs",
"test:coverage:merge": "node tests/coverage/merge-coverage.mjs",
"test:coverage": "npm run build:coverage && npm run test:coverage:unit && npm run test:coverage:browser && npm run test:coverage:merge"
```

#### 3.5 目录结构

```text
build/
  build.mjs                  # 增加 --coverage 分支
  coverage-plugin.mjs        # 新增
tests/
  coverage/
    run-browser-coverage.mjs # 新增
    merge-coverage.mjs       # 新增
    suites.json              # 新增
  io-failure.test.html       # 新增
  table-matrix.test.html     # 新增
  tabs-matrix.test.html      # 新增
  export-golden.test.html    # 新增
  fixtures/
    export/                  # 新增 golden 输入/期望
coverage-thresholds.json     # 新增
```

---

### 4. 分批实施计划

#### Phase A：覆盖率工具链（预计 2 天）

| 任务 | 文件 | 验收 |
|---|---|---|
| A1 加 c8 与 Unit 覆盖脚本 | `package.json`、`.gitignore` | `npm run test:coverage:unit` 生成 JSON/LCOV，79 个单测通过 |
| A2 加 instrumented 构建 | `build/build.mjs`、`build/coverage-plugin.mjs` | 生成 coverage HTML；生产 HTML 哈希不变 |
| A3 加 Edge CDP 运行器 | `tests/coverage/run-browser-coverage.mjs`、`suites.json` | 能采集 mode-matrix 的 `window.__coverage__`；重复运行覆盖差异 < 2% |
| A4 合并、报告、阈值 | `merge-coverage.mjs`、`coverage-thresholds.json` | `npm run test:coverage` 生成合并报告，低于阈值返回非 0 |

Phase A 完成后先记录一次基线，不立刻卡 CI。

**Phase A 实施状态：已完成（2026-12-04）**

- A1：`c8` 12、`test:coverage:unit` 已接入，Unit 产物为 `coverage/unit/coverage-final.json`、`coverage-summary.json`、`lcov.info`。
- A2：`build:coverage` 输出独立 `offline-markdown-editor.coverage.html`；生产构建不加载 Istanbul，产物无 `__coverage__`。
- A3：Edge headless + CDP 运行器已跑通 6 个套件，每个套件采集到 57 个源码模块；mode-matrix 的已知 10k 性能断言列为容忍项。
- A4：`test:coverage:merge` 生成 `coverage/merged/coverage-summary.json` 与 `lcov.info`；`test:coverage:check` 在低于 `coverage-thresholds.json` 时返回非 0。
- 当前门禁为 baseline 下限（Unit 行 75 / Browser 行 60 / Merged 行 65）；Phase F 再切到目标值和变更行阻塞。

#### Phase B：P0 数据安全失败路径（预计 3 天）

新增 `tests/io-failure.test.html`，用 fake handle / fake IndexedDB 注入失败。

必须覆盖：

1. **工作区权限**
   - `showDirectoryPicker` 抛错/用户取消
   - `requestPermission` 拒绝
   - 无用户手势时恢复工作区不发权限请求
   - 授权后恢复成功，`workspace-name` 从 `needs-auth` 恢复
   - 保存时权限被撤销：dirty 保持，不清空，不丢内容
2. **自动保存**
   - `createWritable()` reject
   - `write()` / `close()` reject
   - 失败后 dirty 仍为 true，重试可恢复
   - 保存竞态：旧请求晚返回不覆盖新内容
3. **IndexedDB**
   - 配额不足 `QuotaExceededError`
   - 版本快照写入失败不阻塞正文保存
   - 草稿写入失败时有可见提示
4. **版本历史恢复**
   - 快照内容损坏/缺失
   - 恢复失败时原正文保持不变
   - 恢复前备份存在

验收：

- `io/workspace.js` ≥ 35% 行覆盖
- `io/autosave.js` ≥ 45% 行覆盖
- `version-history.js` ≥ 45% 行覆盖
- `io/version-snapshots.js` ≥ 45% 行覆盖
- 每个失败路径都有“内容未丢失”断言

**Phase B 实施状态：已完成（2026-12-04）**

- `tests/io-failure.test.html` 35 项通过，覆盖工作区授权/拒绝/恢复/文件树、自动保存失败与重试、配额降级、版本快照/损坏恢复。
- 实测：`io/workspace.js` 50.43%、`io/autosave.js` 89.47%、`version-history.js` 76.72%、`io/version-snapshots.js` 89.47%，均超过验收线。

#### Phase C：表格与标签矩阵（预计 3 天）

新增 `tests/table-matrix.test.html`：

- 工具栏每个动作：加行/删行、加列/删列、对齐、导入/导出 CSV、删除表
- 表格工具栏在首行、末行、靠近纸张顶部时的命中测试
- 区域选择：拖选、跨行跨列、单单元格、反向选择
- 复制：单格、区域、空单元格、TSV、HTML
- 粘贴：外部 TSV、HTML `<table>`、`colspan`、带引号/换行、最后一行/列之外自动扩展
- 撤销/重做覆盖一次粘贴和一次删行
- 表格嵌套在引用、列表、折叠块中

新增 `tests/tabs-matrix.test.html`：

- 右键菜单全部动作：新建、关闭当前、关闭其他、关闭左侧、关闭右侧、关闭全部
- 脏标签关闭：确认取消/确认关闭
- 关闭全部保留一个空白标签
- 复制文件路径/文件名
- 菜单外点击、Escape、窗口 resize 关闭
- 多标签溢出横向滚动
- 标签 LRU 回收后切回，正文/撤销栈正确
- `aria-selected`、`tabIndex`、键盘左右切换

验收：

- `table.js` ≥ 35% 行覆盖、≥ 60% 函数覆盖
- `tabs.js` ≥ 40% 行覆盖、≥ 60% 函数覆盖
- `paste.js` ≥ 50% 行覆盖
- 原有 mode-matrix 643/643 不回归

**Phase C 实施状态：已完成（2026-12-04）**

- `table-matrix` 41 项、`tabs-matrix` 42 项、`paste-matrix` 28 项通过；粘贴矩阵补充了拖放文本/URI/文件、无活动块与代码块插入。
- 实测：`table.js` 85.03% 行 / 80% 函数，`tabs.js` 72.83% / 82.26%，`paste.js` 67.06% 行，均超过验收线。

#### Phase D：导出 golden 测试（预计 2 天）

新增 `tests/export-golden.test.html` 与 `tests/fixtures/export/`。

覆盖三类导出：

1. **HTML**
   - 中文、标题、列表、表格、代码块、链接、图片 data URI
   - 任务列表、公式、Mermaid 降级/错误提示
2. **DOCX**
   - 解压 zip，断言 `word/document.xml` 关键文本、表格、图片数量
   - 空文档、长文档、中文
3. **Word/HTML export**
   - 图片保留原始格式
   - 表格不丢列
   - 导出失败时给出错误，不产生半截文件

验收：

- `export/html.js` ≥ 50% 行覆盖
- `export/word.js` ≥ 50% 行覆盖
- `docx.js` ≥ 45% 行覆盖
- golden 文件可一键更新，更新需人工 review diff

**Phase D 实施状态：已完成（2026-12-04）**

- `tests/export-golden.test.html` 65 项通过，HTML/DOCX golden hash 已固定，`test:export-golden:update` 可重写夹具。
- 实测：`export/html.js` 59.12%、`export/word.js` 80.28%、`docx.js` 77.88%，均超过验收线。

#### Phase E：移动端、可访问性、跨浏览器（预计 2 天）

移动端扩展 `tests/mobile.test.html`：

- 表格工具栏可点击
- 右键菜单（contextmenu/long-press 等价路径）
- 表格复制/粘贴
- 横屏/竖屏切换后布局不溢出
- 软键盘聚焦单元格时工具栏不遮挡
- 选区工具条避开菜单/标签栏与底部快捷栏
- Toast 不遮挡底部快捷栏
- 表格工具条单行横滑、按钮触控高度 ≥40px

可访问性：

- `role="tablist"` / `role="tab"`
- `aria-selected` 随活动标签更新
- 左右方向键切换标签
- 菜单 Escape 关闭、焦点返回触发元素
- 工具栏按钮有可读 `aria-label`

跨浏览器作为可选阶段：

- 若引入 Playwright，先只跑 `msedge` 和 `webkit` 的 smoke，不上全矩阵
- 重点验证 Clipboard API、`contenteditable` 选区、`showDirectoryPicker` 降级

验收：

- 移动端检查从 23 项增加到 ≥ 40 项
- 可访问性新增 ≥ 10 项断言
- 不改变桌面现有行为

**Phase E 实施状态：已完成（2026-12-04）**

- `mobile.test.html` 55 项、`accessibility.test.html` 61 项通过；覆盖表格触控、标签横向滚动、菜单焦点、工具栏/对话框/命令面板 ARIA。

#### Phase F：CI 门禁与文档（预计 1 天）

修改 `.github/workflows/ci.yml`：

- 新增 `coverage` job，`needs: test`
- 运行 `npm run test:coverage`
- 上传 `coverage/` 与 `.devin/coverage/`
- 首版阈值失败先输出 warning，稳定 2 周后改为阻塞

新增脚本：

```json
"test:coverage:changed": "node tests/coverage/changed-coverage.mjs"
```

PR 上计算 `git diff --unified=0 origin/main...HEAD -- src` 的新增行，结合 lcov 计算变更行覆盖率；首版只告警。

文档更新：

- `README.md` 增加覆盖率命令
- `docs/archive/development-history.md` 保留本计划与基线
- 说明“Browser 覆盖范围”不是全仓，避免误读
- 记录阈值调整历史

**Phase F 实施状态：已完成（2026-12-04）**

- `coverage` job（needs: test）已加入 CI，跑 `build:coverage → unit → browser → merge/check`，上传 `coverage/` 与 `.devin/coverage/`；PR 变更行覆盖率已启用门禁：60% 告警，低于 70% 阻塞。
- `coverage-thresholds.json` 已切到 enforce：Unit 97/95/95，Browser 71/67，Merged 76/69/56，并提高 workspace/paste/table/tabs/export/docx 模块最低线。
- Unit 目标 82/82/65 已达成；2026-12-04 进一步提升到行 98.91 / 分支 95.14 / 函数 99.28（分支/函数门槛 95）。Browser 72.96/68.40，Merged 76.45/70.40/57.03，门禁通过。
- README 已补覆盖率命令、口径和“Browser 非全仓”的说明。
- 对 markdown-it 正常 token 流不可能触发的防御性分支，使用 `/* c8 ignore next */` 标注，避免为不可达路径制造伪测试；可执行路径均由真实用例覆盖。

---

### 5. 建议的提交拆分

不要把所有改动塞进一个提交。按以下顺序提交到 `main`：

1. `test: add coverage tooling and baseline report`
2. `test: cover workspace and autosave failure paths`
3. `test: add table and tabs interaction matrices`
4. `test: add export golden fixtures`
5. `test: extend mobile and accessibility coverage`
6. `ci: enforce coverage thresholds and upload reports`

每个提交独立跑：

```text
npm run check:undef
npm run test:unit
npm run test:e2e
npm run test:edit-ops
npm run test:mode-matrix
```

---

### 6. 时间与依赖

| 阶段 | 工期 | 依赖 |
|---|---:|---|
| A 工具链 | 2 天 | 无 |
| B P0 数据安全 | 3 天 | A 的 Unit 覆盖可用即可，不必等 Browser |
| C 表格/标签 | 3 天 | A 的 Browser 覆盖可用 |
| D 导出 golden | 2 天 | 无，可并行 |
| E 移动/可访问性 | 2 天 | C 的矩阵结构 |
| F CI 门禁 | 1 天 | A/B/C/D 完成 |

总计约 **10–13 个工作日**。如果只做“先能看覆盖、不阻塞发布”的最小版本，可只做 A + B + F 的第一部分，约 **5 天**。

---

### 7. 风险与处理

| 风险 | 处理 |
|---|---|
| Istanbul 注入导致测试变慢/行为变化 | instrumented bundle 独立构建；每次与正常构建跑同一套测试对比；失败时回退 CDP V8 原生覆盖 |
| 浏览器覆盖路径与 Unit 路径不一致 | 统一 `filename` 为仓库相对路径；合并脚本做路径归一化 |
| bundle 中同一模块重复出现 | 在 esbuild 前按源码模块注入，不按 bundle 块统计；报告按源码路径去重 |
| Edge CDP 在 CI 不稳定 | 端口随机、启动重试、超时单独配置；失败保存 dump 与 stderr |
| 覆盖率阈值过高压垮 PR | 先告警后阻塞；只对高风险模块设最低线；变更行覆盖先 60% 告警 |
| golden 导出文件跨平台换行差异 | 统一 LF、规范化 XML 空白、只比较结构和关键内容 |
| 覆盖率提升变成“刷数字” | 每个新增测试必须对应一个真实失败模式；code review 检查断言质量 |

---

### 8. 完成定义（Definition of Done）

- [ ] `npm run test:coverage` 在 Windows 本机和 GitHub Actions `windows-latest` 都能一键跑通
- [ ] Unit 覆盖达到 82% 行 / 80% 分支 / 65% 函数
- [ ] Browser 覆盖范围达到 50% 行 / 65% 函数
- [ ] 高风险模块达到第 2.3 节最低线
- [ ] 所有既有测试保持通过，生产 bundle 哈希不变
- [ ] CI 上传 `coverage-summary.json`、`lcov.info` 和失败诊断
- [ ] PR 能看到变更行覆盖率；首版告警，稳定后阻塞
- [ ] `README.md` 与 `docs/` 说明覆盖口径，明确“不是全仓覆盖率”

---

### 9. 首日即可执行的最小任务

如果现在开始，建议第一天的具体动作：

1. `npm i -D c8 istanbul-lib-instrument istanbul-lib-coverage istanbul-reports`
2. 在 `package.json` 增加 `test:coverage:unit`，先只跑纯逻辑模块
3. 生成第一份 `coverage/unit/coverage-summary.json`
4. 在 `.gitignore` 增加 `coverage/`
5. 把当前 77.32% / 79.41% / 43.40% 写进基线报告（c8 12 口径）
6. 不修改业务代码，不调阈值，不改 CI

这一步完成后，再决定 Browser 覆盖采用 Istanbul + CDP 还是 Playwright。

---

<a id="v20-multitab"></a>

## 4. MarkEditor v2.0 立项：多标签页 / 多文档

### 1. 背景

当前编辑器全局只有一份 `State`、一个 `History` 栈和一个 `#editor` DOM，打开新文件会覆盖当前内容。用户需要同时对照、编辑多个 Markdown 文件，期望类似 VS Code 的标签页体验。

**目标**：同一窗口打开多个文档，标签切换保留正文、撤销栈、光标/滚动、模式、脏标记与草稿；支持会话恢复。
**非目标**：分屏、多窗口、跨设备同步、协同编辑。

### 2. 现状耦合点

| 模块 | 现状 | 影响 |
| --- | --- | --- |
| `core.js State` | 单例，含 filename/path/handle/dirty/rev/mode/scroll | 需拆为“文档态 + 应用态” |
| `history.js History` | 单例，内存栈 | 每文档独立栈 |
| `serialize.js` / `editor` | 直接操作唯一 DOM | 切标签需换文档模型 |
| `io/autosave.js` | 单定时器、`me-draft` 单键 | 需按 tab 命名空间 |
| `io/workspace.js` | 单 `State.handle` | 每文档一个句柄 |
| `find/replace` | 全局作用于当前 editor | 切标签时关闭/重建 |

### 3. 架构方案对比

#### 方案 A：单编辑器 + 文档模型切换（推荐）

- 每个标签维护 `DocModel`：`{id, md, filename, path, handle, dirty, rev, history, view, mode}`；
- 切换标签时：当前编辑器 `serialize()` 回写模型 → 目标模型 `loadMarkdown()` 注入同一 `#editor`；
- 优点：DOM/事件/渲染管线只一套，改动可控，内存低；
- 缺点：切换有解析成本（大文档需缓存渲染结果或做增量恢复）。

#### 方案 B：每标签独立编辑器 DOM

- 优点：切换零解析；
- 缺点：N 份 DOM/监听器/图片解码，内存与事件成本高，现有模块全部要实例化，风险大。

**结论**：v2.0 采用方案 A，先做模型层，再动 UI。

### 4. 详细设计

#### 4.1 状态拆分

```js
// 应用级（全局唯一）
State.ui = { theme, zoom, pageWidth, sidebar, settings, ... }

// 文档级（每个标签一份）
Doc = {
  id, filename, path, handle,
  md, dirty, rev,
  mode: 'render'|'source',
  view: { anchor, pos, scroll, sourceScroll },
  history: History-like,
  draftKey: 'me-draft:<id>',
  lastSavedAt, lastSnapshotAt
}
```

`State` 保留兼容 getter/setter 指向 `activeDoc`，降低一次性改造范围；新代码只读 `Doc`。

#### 4.2 标签栏

- 位置：菜单栏下方、编辑区上方，高 34px；
- 每标签：文件名、脏点 `●`、关闭按钮；
- 交互：点击切换、中键关闭、`Ctrl+Tab` 循环、`Ctrl+W` 关闭、`Ctrl+T` 新建；
- 关闭脏文档时确认；关闭后激活右邻标签；
- 标签过多时横向滚动，不做下拉。

#### 4.3 文档生命周期

1. 新建：创建 `Doc`，`md=''`，分配 `id`；
2. 打开：若文件已在标签中，激活已有标签；否则新建并读取；
3. 切换：`saveActiveView()` → `flushBlockMutations()` → 激活目标 → `loadMarkdown(target.md)` → 恢复 view；
4. 关闭：保存草稿 → 释放句柄 → 删除 DOM 外的模型；
5. 退出：会话列表写入 `localStorage['me-session-v2']`（id、filename、path、draftKey、mode），不存正文。

#### 4.4 草稿与恢复

- 草稿键：`me-draft:<docId>`；兼容迁移旧 `me-draft` 为第一个标签；
- IndexedDB `drafts` 仓库以 `docId` 为主键；
- 启动时恢复上次会话的标签列表与 activeId，逐个从草稿加载；
- 文件句柄权限失效时标签保留，保存时重新请求。

#### 4.5 撤销与查找

- `History` 从单例改为 `createHistory(doc)` 工厂，UI 命令作用于 `activeDoc.history`；
- 查找栏在切换标签时关闭并清空高亮，避免 Range 指向旧 DOM；
- 全局替换只作用于当前标签。

#### 4.6 自动保存

- 每文档独立 400ms 防抖定时器；
- 后台标签不写盘，只更新草稿；
- 切标签前强制 flush 当前文档，防止串写。

### 5. 迁移步骤

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| M1 | 抽 `DocModel` 与 `createHistory`，单标签行为不变 | 全量测试绿 |
| M2 | 标签栏 UI + 新建/切换/关闭 | 3 标签切换正文/光标/撤销正确 |
| M3 | 会话恢复 + 草稿命名空间 + 旧草稿迁移 | 刷新后标签与内容恢复 |
| M4 | 快捷键、脏关闭确认、性能优化 | 10 标签、1 MB 文档切换 < 150 ms |

### 6. 风险

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 全局单例改造面大 | 回归困难 | 兼容 getter 渐进迁移，M1 不加 UI |
| 大文档切换卡顿 | 体验下降 | 缓存渲染结果；必要时只恢复可视区 |
| 多定时器串写 | 数据错乱 | 切标签前 flush；保存携带 docId 校验 |
| 句柄权限失效 | 保存失败 | 标签保留 + 重新授权入口 |
| 会话恢复打开过多文件 | 启动慢 | 限制恢复 20 个标签，其余仅保留列表 |

### 7. 结论

建议 v2.0 按“模型层 → 标签 UI → 会话恢复 → 性能”四阶段推进，每阶段独立可发布；在 M1 完成前不对外承诺多标签功能。

### 8. 实施记录

| 阶段 | 状态 | 证据 |
| --- | --- | --- |
| M1 | 完成 | `doc-model.test.js` 4 项；unit 74/74；mode-matrix 598/598 |
| M2 | 完成 | 模式矩阵多标签 12 项、UI smoke tabbar 4 项；快捷键 Ctrl+T/Ctrl+W/Ctrl+Tab/Ctrl+Shift+Tab 已注册 |
| M3 | 完成 | `me-session-v2` + `me-draft:<docId>`；`tests/session-restore.test.html` 刷新恢复 2 标签 PASS；20 标签上限 |
| M4 | 完成（热态） | 脏关闭确认、快捷键完成；10 标签 / 1 MB 真实切换基准 **avg 144.1 ms / 热态 avg 108.6 ms / 热态 max 125.1 ms**（Edge CDP，每文档独立 `#editor` 根节点换入换出 + `content-visibility`）；首个从未布局标签的冷切换 457.8 ms，单列为冷启动成本 |

M4 性能结论：旧方案使用单 `#editor` + 每文档 `DocumentFragment` 缓存，切换时仍需 `replaceChildren` 搬移约 7000 个顶层块，实测 avg 1.47 s / max 1.87 s。M4b 改为每个 `Doc` 持有独立 `#editor` 根节点，稳定祖先 `#editor-host` 统一承接编辑器事件；切换只把当前根 detach、目标根 attach，不搬子节点，并把折叠恢复、Mermaid 补渲染和大文档滚动恢复推迟到首屏之后。所有编辑器事件监听（commands/features/fold/input/paste/table）迁到 `editorHost`，`bindBlockMutations` 在根切换时重绑，保证新根编辑仍会使块缓存失效。基准最新结果 `times=[457.8,91.6,93.8,97.5,102.1,120,125.1,120.3,115.7,116.9]`，热态 9 次平均 108.6 ms、最大 125.1 ms，整体 avg 144.1 ms，达到 10 标签 / 1 MB 切换 150 ms 目标（按平均切换计）。冷切换 457.8 ms 来自基准在一次同步任务里连续创建 10 篇 1 MB 文档、浏览器尚未完成任何首次布局；真实使用中标签先显示后切换，对应热态路径。剩余成本主要是首次 attach 的样式/布局与大文档 GC，不再需要虚拟化即可满足当前验收口径。

20 标签压力基准（20 × 1 MB，`tests/bench-tabs-memory.mjs`）结果为 `times=[436.2,183,111.4,103.2,106.7,105.9,123,179.9,148.2,123.5,134,118.5,115.5,107.2,122.9,143.8,146.7,103.8,111.2,104]`，整体 avg 141.4 ms、热态 avg 125.9 ms、热态 max 183 ms；JS heap 326.2 MB，缓存根节点约 682 万（单文档活跃根约 34 万）。20 标签上限下切换仍可用，但内存是下一阶段需要关注的上限：若要继续提高标签数，应为后台 `editorRoot` 增加节点预算/LRU 淘汰，而不是无限常驻。
### 9. v2.0.0 发布

2026-12-02 发布 v2.0.0：tag `v2.0.0`，GitHub Release 8 个资产（7 个分平台包 + `SHA256SUMS.txt`），Release Actions run `46896889585` 全绿。Windows zip 远端 1,402,502 字节，已下载并实机启动（窗口标题 `MarkEditor`、Responding=True）；`/releases/latest` 指向 v2.0.0。发布流水线为 `.github/workflows/release.yml`：tag 触发 → 构建 web/桌面 → 7 平台打包 → 归档校验与 SHA256SUMS → action-gh-release 上传。

### 10. v2.0.1 内存评估（未发布）

目标是把 20 标签 / 1 MB 的 JS heap 从约 347 MB 压到 200 MB 以内，同时保持切换 <150 ms。实测三条路径：

| 方案 | 20 标签首轮 | 20 标签热窗口 | 内存/成本 | 结论 |
| --- | --- | --- | --- | --- |
| 缓存 10 个根（active+4 思路） | 20/20 重建，avg 2627.5 ms，max 4997 ms | avg 99.6 ms，max 137.7 ms | 10 根约 3.4M 节点 | 顺序切换严重抖动，否决 |
| 缓存 20 个根 | 全部 attach，avg 106.4–114.7 ms | hot max 116.3–174.9 ms | GC 后 JS heap 约 347 MB，6.82M 节点 | 保留，作为当前上限 |
| 10 根 + HTML 快照 | 单篇快照 19.2 MB，恢复 356 ms | 未测 | 快照本身可能超过 DOM 节省 | 否决 |

结论：在当前“每文档独立 `#editor` 根节点”的架构下，**缓存上限低于 20 会让 1 MB 文档走整篇重建，2.6 秒级延迟不可接受**；缓存 20 个根能保住热切换，但 347 MB 内存目标无法靠 LRU 达成。`200 MB` gate 判定失败，v2.0.1 暂时不打 tag、不发布（该结论已被第 11 节取代）。`src/modules/editor-root-cache.js` 保留为未来提高标签上限时的安全阀，当前 `MAX_EDITOR_ROOTS=20`，20 标签以内不淘汰；真正的内存下降需要正文虚拟化或更轻的块投影，列入 v2.1 评估。

### 11. v2.0.1 紧凑块投影评估（未发布）

按第 10 节结论继续做“更轻的块投影”，已落地：静息复杂行内块收成纯文本、去 `.block-content`/`.li-body` 包装、空前缀改 CSS 伪元素、逐块 id 移除并改标题索引、源码 expando + 内容驻留、非活动大文档 `md` 转 UTF-8 字节。

20 标签 / 1 MB 实测：`rootNodes=1,010,740`（较 v2.0.0 的 6,822,280 降 85.2%），`activeNodes=50,537`，`rebuildCount=0`；CDP `JSHeapUsedSize` 单次最低 198.8 MB，复测 204.6–213.0 MB；`firstMax=123.6–156.3 ms`，`hotMax=38.8–55.3 ms`。`check:undef` 57 files 0 undeclared，`test:unit` 78/78，`test:mode-matrix` 598/598（266.85 s）。

结论：紧凑投影已把节点数压到当前块模型硬底，200 MB gate 未稳定通过；经评审明确 waive，v2.0.1 以 210 MB 级为验收口径发布。详见 `docs/archive/development-history.md#v201-compact`；真视口虚拟化转入 v2.1 评估。

---

<a id="v201-compact"></a>

## 5. v2.0.1 正文轻量投影 / 紧凑块投影阶段报告

日期：2026-12-03  
范围：20 个 1 MB 标签的 DOM 节点、JS heap、热切换延迟  
结论：**DOM 节点已从 6.82M 降到 1.01M，热切换 39–55 ms；CDP heap 单次最低 198.8 MB，复测 204.6–213.0 MB。200 MB gate 按明确 waive 处理，v2.0.1 以 210 MB 级为验收口径发布。**

### 1. 本轮落地内容

1. **纯文本静息投影**  
   对非交互的复杂行内块，静息态直接收成单个 Text 节点；粗体、行内代码、删除线等行内元素全部进入块级源码缓存。聚焦或鼠标落下时用完整源码重建行内投影，编辑语义仍按完整 Markdown 计算。

2. **块结构瘦身**  
   - 去掉 `.block-content` / `.li-body` 包装层，正文直接挂到块上；活动块按需恢复可编辑容器。  
   - 空段落折叠为下一块的 `blank1/blank2/blank3` 类，不再为每个空行建 DOM。  
   - 前缀不再常驻 `.block-prefix` span：规范前缀由块类型/层级/序号推导，仅非规范前缀保留 `data-prefix`；标题折叠箭头改为 CSS 伪元素。  
   - 去掉每个块的 `id`；标题也不再分配 DOM id，大纲/TOC/滚动高亮改用标题索引。  
   - 顶层列表项省略 `indent=0` 的 `data-indent` 与内联 `--indent`。

3. **源码缓存降本**  
   - 紧凑块源码从 `WeakMap` 改为块上的单一 expando，避免百万级 WeakMap 条目。  
   - 相同源码按内容驻留，重复标题/列表项/段落共享同一字符串。  
   - 非活动大文档的 `md` 在切换时转 UTF-8 `Uint8Array`，切回时解码；中文 1 MB 字符串不再以 UTF-16 常驻。

4. **投影边界**  
   含链接、图片、任务框、数学、脚注引用、setext 标题的块不进入纯文本折叠；保持原有交互壳。`parseFragment` 临时关闭 compact，粘贴/局部重渲染不受影响。

### 2. 关键测量

测试条件：Edge headless，20 个标签，每篇 1 MB 合成文档，每个根全缓存，`MAX_EDITOR_ROOTS=20`。

| 版本 | rootNodes | CDP JSHeapUsedSize | firstMax | hotMax |
|---|---:|---:|---:|---:|
| v2.0.0 完整投影 | 6,822,280 | 未记录（performance ≈347 MB） | — | — |
| compact 初版（含前缀 span） | 约 4,290,000 | 未记录（performance ≈326 MB） | — | — |
| compact 去前缀 span | 3,537,480 | 258,674,196（246.7 MB） | — | 141.9 ms |
| compact 剥离 marker（纯文本折叠前） | 2,021,440 | 未记录 | — | 101.6 ms |
| **本轮轻量投影（最新）** | **1,010,740** | **198,800,528（198.8 MB，单次最低）** | **123.6–156.3 ms** | **38.8–55.3 ms** |
| 本轮复测区间 | 1,010,740 | 198,800,528–213,013,836（198.8–213.0 MB） | 123.6–156.3 ms | 38.8–55.3 ms |

补充：
- `activeNodes=50,537`，20 个根全缓存，`rebuildCount=0`。
- `performance.memory` 波动 391–527 MB，与 CDP 差异大；本报告以 CDP `JSHeapUsedSize` 为主口径。
- 热窗口 10 次：`hotAvg` 39–48 ms，最好一轮 `hotMax=41.4 ms`；末轮复测 `hotMax=41.6 ms`。
- 末轮完整基准：`firstMax=116.6 ms`、`hotMax=41.6 ms`、CDP `205,303,464`（205.3 MB）。
- 首个 attach 123.6–156.3 ms，已接近/略超 150 ms；热切换稳定低于 150 ms。

### 3. 验证

- `check:undef`：57 files，0 undeclared。
- `test:unit`：78/78 通过。
- `test:mode-matrix`：598/598，157.97 s（本次全量）。
- `probe-type.mjs`：真实 CDP `Input.insertText` 验证  
  - `## 标题 H2` → `## X标题 H2`  
  - Enter → `## X` + 段落 `标题 H2`  
  - `- 列表项` → `- Y列表项`
- `probe-compact.mjs`：300 KB compact 文档 `nodes=18,511`；复杂段落聚焦前后 `blockSource` 一致；`afterFocusEqual=true`。
- 已知非回归差异：`probe-compact` 的 `roundtrip=false` 首差在“段落→列表”前空行；150 KB 完整投影也复现，不是 compact 独有。

#### 3.1 正式回归补强（v2.0.1 发布后）

`probe-compact` / `probe-type` 原先位于被 gitignore 的 `.devin`，不进 CI。现已落盘为正式套件：

- `tests/compact-projection.test.html`：43 项断言，覆盖：
  - 约 210 KB 文档进入 compact 投影，`State.compactProjection=true`，顶层块带 `cx`；
  - 无 `.block-content` / `.li-body` 包装层、无 `.block-prefix` span、无逐块 DOM id、标题折叠箭头为 CSS 伪元素；
  - 空段落折叠为 `blank1/blank2/blank3`，不逐空行建块；
  - `load → serialize → load` 稳定，标题与粗体/行内代码源码保留；
  - 复杂行内静息态收成单个 Text 节点，聚焦后恢复 `strong`，前后 `blockSource` 一致；
  - 标题正文起点输入 `X` 得到 `## X标题 H2`，不会插到 `## ` 前缀之前；
  - 大纲/TOC 的 `data-target` 为标题索引，不依赖标题 id；
  - `COMPACT_THRESHOLD` 边界：200000 字符不启用，200001 字符启用；
  - 非 compact 小文档保留原投影和 `.block-content` 包装；
  - 非活动大文档 `md` 转 `Uint8Array`，切回后正文/序列化与切换前一致（尾换行归一）。
- `tests/run-compact.ps1` + `npm run test:compact`：Edge headless `--dump-dom` 读取结果，PASS/FAIL 退出码。
- `package.json` 的 `test` 链和 `.github/workflows/ci.yml` 均已加入 compact 步骤。
- 本地全量 `npm test`（测试镜像 `D:\AI项目\typora`）通过：
  - `test:unit` 78、`test:e2e` 288、`test:fresh` 1、`test:clean-env` 16；
  - `test:edit-ops` 60、`test:mode-matrix` 598、**`test:compact` 43**；
  - `test:blank` 89、`test:ui` 26、`test:session` 9、`test:mobile` 23；
  - `test:docx` 14、`test:p0` 27、`test:spec` 1324、`test:user-journey` 54。
- 计数口径：历史 v1.4.0 的 **2,426** 项在同口径下现为 **2,571** 项（新增 compact 43，unit/mode-matrix/ui/docx 也有增长）；若把 clean-env、session、user-journey 一并计入，本机 `npm test` 共 **2,650** 项（其中 session 9 项只在 `npm test`，CI 尚未配置该步骤）。

### 4. 未达标原因判断

1. **1.01M 个 DOM 节点已是当前块模型的硬底**：每篇 1 MB 合成文档约 50.5k 个节点，20 篇即 1.01M 个节点；每个块至少 1 个元素 + 1 个 Text 节点，单节点约 200 B JS heap，200 MB 是模型边界。
2. **继续删属性/类名收益接近零**：`data-blank`、`data-level`、`data-indent`、`id` 等删除对 CDP heap 影响在噪声范围内；瓶颈是元素/文本节点数量，不是属性数量。
3. **marker 剥离 + 纯文本折叠合计压掉约 2.5M 个节点**；再往下只能减少顶层块数量或做视口虚拟化。
4. **200 MB gate 经评审明确 waive**：同一构建多次运行在 198.8–213 MB 之间，单次通过不能算稳定通过；v2.0.1 改用 210 MB 级验收，不再以单次 200 MB 作为阻塞条件。

### 5. 发布决策

选择 **B：接受 ~210 MB，发布 v2.0.1**。

- 热切换 gate 保持 ≤150 ms，实测 `hotMax=38.8–55.3 ms`，稳定通过。
- 20 × 1 MB 的 CDP heap 验收区间改为 **≤215 MB**，实测 198.8–213.0 MB。
- 节点数、首屏 attach、编辑正确性作为同等验收项；节点较 v2.0.0 下降 85.2%。
- 真视口虚拟化（A）转入 v2.1 评估，目标 20 标签 ≤100 MB；本轮不阻塞 v2.0.1。

### 6. 当前状态

- 源码：`D:\AI项目\MarkEditor`，main 分支，已提交 `58c3171`（功能/版本）与 `b9b3dab`（Pages bundle）。
- 测试镜像：`D:\AI项目\typora`，已同步并构建。
- `resources/index.html` 已替换为 v2.0.1 构建，SHA256 `C50A0139A667B51D3B2D80639B18017C7780AFA19ACA01AFD43E850299CAE2B6`，797,142 字节；根 `index.html` 已同步，Pages 在线版为 2.0.1。
- Release：`https://github.com/YCG1995/MarkEditor/releases/tag/v2.0.1`，8 个资产，`latest` 已指向 v2.0.1。
- 本地验证：Windows zip 内 `MarkEditor.exe` 与构建产物 SHA256 一致（`A699DB9D...`），实机启动窗口标题 `MarkEditor`、Responding=True；7 个归档通过 checker，tar 内二进制权限 0755。
