# MarkEditor 测试覆盖率提升计划

> 基线提交：`6e88496 fix: refine tab layout and table editing`（2026-12-04）  
> 适用仓库：`D:\AI项目\MarkEditor`  
> 目标：把“场景测试很多”升级为“高风险代码有可执行、可比较、可门禁的覆盖率”，不是追求 100%。

---

## 1. 当前基线

### 1.1 测试盘面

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

### 1.2 已测得的覆盖情况（Phase A 前旧采样）

| 口径 | 行覆盖 | 分支覆盖 | 函数覆盖 |
|---|---:|---:|---:|
| 纯逻辑模块单元测试 | 77.32% | 78.53% | 52.76% |
| 模式矩阵浏览器采样 | 约 41.7% | 未采样 | 约 61.9% |
| 全 `src` 放进 Node 单测 | 26.80% | 80.15% | 14.62% |

> Browser 采样是仪器化环境中的单次运行（该次 640/643；正常套件 643/643），bundle 中同一模块可能重复出现，绝对值只用于定位薄弱模块，不作为发布门槛。

### 1.2.1 Phase A 实测基线（2026-12-04，c8 12 + 6 个浏览器套件）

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

### 1.3 当前明显薄弱模块（浏览器采样）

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

## 2. 目标与覆盖口径

### 2.1 不再使用一个虚假的“全仓百分比”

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

### 2.2 目标值

| 指标 | 当前 | 首版目标 | 后续目标 |
|---|---:|---:|---:|
| Unit 行覆盖 | 77.32% | ≥ 82% | ≥ 85% |
| Unit 分支覆盖 | 79.41% | ≥ 82% | ≥ 85% |
| Unit 函数覆盖 | 43.40% | ≥ 65% | ≥ 70% |
| Browser 覆盖范围行覆盖 | 68.21% | ≥ 72% | ≥ 75% |
| Browser 覆盖范围函数覆盖 | 63.91% | ≥ 68% | ≥ 72% |
| Merged 行覆盖 | 70.42% | ≥ 72% | ≥ 75% |
| 变更行覆盖（PR） | 无 | 先告警 ≥ 60% | 阻塞 ≥ 70% |

### 2.3 模块最低线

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

### 2.4 非目标

- 不追求 100% 行覆盖。
- 首版不迁移全部 PowerShell 测试到 Playwright。
- 不修改生产 bundle 的行为；instrumented bundle 只用于测试。
- 不用“测试项数量”替代代码覆盖。
- 不因为覆盖率而删除有价值的场景测试。

---

## 3. 技术方案

### 3.1 Unit 覆盖：c8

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

### 3.2 Browser 覆盖：源码级 Istanbul + esbuild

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

### 3.3 Browser 运行器：复用 Edge headless + CDP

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

### 3.4 合并与门禁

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

### 3.5 目录结构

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

## 4. 分批实施计划

### Phase A：覆盖率工具链（预计 2 天）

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

### Phase B：P0 数据安全失败路径（预计 3 天）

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

### Phase C：表格与标签矩阵（预计 3 天）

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

### Phase D：导出 golden 测试（预计 2 天）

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

### Phase E：移动端、可访问性、跨浏览器（预计 2 天）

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

### Phase F：CI 门禁与文档（预计 1 天）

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
- `docs/test-coverage-improvement-plan.md` 保留本计划与基线
- 说明“Browser 覆盖范围”不是全仓，避免误读
- 记录阈值调整历史

**Phase F 实施状态：已完成（2026-12-04）**

- `coverage` job（needs: test）已加入 CI，跑 `build:coverage → unit → browser → merge/check`，上传 `coverage/` 与 `.devin/coverage/`；PR 变更行覆盖率已启用门禁：60% 告警，低于 70% 阻塞。
- `coverage-thresholds.json` 已切到 enforce：Unit 97/95/95，Browser 71/67，Merged 76/69/56，并提高 workspace/paste/table/tabs/export/docx 模块最低线。
- Unit 目标 82/82/65 已达成；2026-12-04 进一步提升到行 98.91 / 分支 95.14 / 函数 99.28（分支/函数门槛 95）。Browser 72.96/68.40，Merged 76.45/70.40/57.03，门禁通过。
- README 已补覆盖率命令、口径和“Browser 非全仓”的说明。
- 对 markdown-it 正常 token 流不可能触发的防御性分支，使用 `/* c8 ignore next */` 标注，避免为不可达路径制造伪测试；可执行路径均由真实用例覆盖。

---

## 5. 建议的提交拆分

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

## 6. 时间与依赖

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

## 7. 风险与处理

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

## 8. 完成定义（Definition of Done）

- [ ] `npm run test:coverage` 在 Windows 本机和 GitHub Actions `windows-latest` 都能一键跑通
- [ ] Unit 覆盖达到 82% 行 / 80% 分支 / 65% 函数
- [ ] Browser 覆盖范围达到 50% 行 / 65% 函数
- [ ] 高风险模块达到第 2.3 节最低线
- [ ] 所有既有测试保持通过，生产 bundle 哈希不变
- [ ] CI 上传 `coverage-summary.json`、`lcov.info` 和失败诊断
- [ ] PR 能看到变更行覆盖率；首版告警，稳定后阻塞
- [ ] `README.md` 与 `docs/` 说明覆盖口径，明确“不是全仓覆盖率”

---

## 9. 首日即可执行的最小任务

如果现在开始，建议第一天的具体动作：

1. `npm i -D c8 istanbul-lib-instrument istanbul-lib-coverage istanbul-reports`
2. 在 `package.json` 增加 `test:coverage:unit`，先只跑纯逻辑模块
3. 生成第一份 `coverage/unit/coverage-summary.json`
4. 在 `.gitignore` 增加 `coverage/`
5. 把当前 77.32% / 79.41% / 43.40% 写进基线报告（c8 12 口径）
6. 不修改业务代码，不调阈值，不改 CI

这一步完成后，再决定 Browser 覆盖采用 Istanbul + CDP 还是 Playwright。
