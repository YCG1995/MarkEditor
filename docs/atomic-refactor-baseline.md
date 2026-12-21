# MarkEditor 原子化重构阶段 0 基线

> 记录日期：2026-12-21
> 分支：`refactor/atomic-stage0`
> 基线提交：`4d8a2da fix(mobile): 移除 AI 后保留设置弹窗滚动修复与测试稳定性`
> 版本：`2.9.61`
> 环境：Linux VM，Chromium（`/usr/local/bin/chromium`），Node.js v22.24.0

本文件是阶段 0 的行为与性能基线。阶段 1–6 中不得擅自改变下列契约；若确需变更，必须先更新契约快照并在提交说明中写明理由与验证证据。

## 1. 构建产物基线

三份构建产物内容完全一致：

| 产物 | 字节数 | SHA256 |
|---|---:|---|
| `offline-markdown-editor.html` | 1,302,177 | `1dc20ab7a8f68d95d9cb0eea956b0f8f732072fc432e6efb8170abc8a9c2e941` |
| `index.html` | 1,302,177 | `1dc20ab7a8f68d95d9cb0eea956b0f8f732072fc432e6efb8170abc8a9c2e941` |
| `resources/index.html` | 1,302,177 | `1dc20ab7a8f68d95d9cb0eea956b0f8f732072fc432e6efb8170abc8a9c2e941` |

`npm run check:bundles`：PASS，三份一致。

## 2. 公共 API 与命令契约

契约文件：

- `tests/contracts/baselines/public-api.json`：静态白名单与运行时实际导出的精确 key 集合。
- `tests/contracts/baselines/commands.json`：运行时命令注册表（`id`、`title`、`hot`、注册顺序）快照。
- 菜单密度基线：`docs/menu-density-baseline.json`（由 `npm run check:menus` 校验）。

数量基线：

| 项 | 数量 |
|---|---:|
| 静态 `ME_API` 白名单 | 710 |
| 静态 `ME_PUBLIC` | 227 |
| 静态 `ME_TEST` | 390 |
| 静态 `ME_DEBUG` | 93 |
| 运行时 `window.ME` keys | 227 |
| 运行时 `window.ME_TEST` keys | 387 |
| 运行时 `window.ME_DEBUG` keys | 93 |
| 运行时命令注册表 | 143 条 |
| 顶层菜单 | 7 个 |
| 菜单叶级条目 | 129 个 |
| 右键菜单 | 14 个命令 / 3 条分隔线（17 项） |
| 选区浮动工具栏 | 8 个按钮 / 1 条分隔线（9 项） |

静态白名单中存在、但当前运行时未挂出的 3 个测试层符号（作为既有差异记录，阶段 0 不修改）：

- `exportAllVersions`
- `importVersions`
- `setBlockBlank`

契约测试：

- `npm run test:contracts:node`：16/16 PASS（`public-api`、`commands`、`storage-schema`）。
- `npm run test:contracts:browser`：
  - `PASS runtime API keys unchanged public=227 test=387 debug=93`
  - `PASS command registry unchanged count=143`
- 契约测试已接入 `npm test` 与 `.github/workflows/ci.yml`。变更公共 key、命令标题/快捷键/顺序、菜单密度、存储 schema 或备份 schema 时，门禁会失败。

## 3. 存储协议基线

由 `tests/contracts/storage-schema.test.js` 锁定：

### localStorage keys

`me-settings`、`me-draft`、`me-draft:` 前缀、`me-draft-backup-welcome`、`me-welcome-rev`、`me-sidebar`、`me-last-workspace`、`me-folded`、`me-palette-recent`、`me-p0-templates`、`me-p0-hotkeys`、`me-p0-actions`、`me-p0-actions-visible`、`me-p1-collapsed-lists`、`me-p1-bookmarks`、`me-show-markers`、`me-running`、`me-session-v2`、`me-plugin-selfcheck-baseline`、`me-plugin:` 前缀。

### IndexedDB

| 数据库 | 版本 | store | keyPath | 索引 |
|---|---:|---|---|---|
| `markeditor-history` | 2 | `handles`、`drafts` | `id` | — |
| `markeditor-trash` | 1 | `items` | `id` | `ts` |
| `markeditor-versions` | 1 | `versions` | `id` | `docKey`、`docKeyTs` |

### 备份包

- schema 标识：`markeditor-backup`
- 当前 `schemaVersion`：`2`
- 支持读取：`[1, 2]`

## 4. 架构依赖基线

`scripts/check-architecture.mjs` 使用 acorn 解析 `src` 的静态 import/export 依赖图：

- 扫描 JS 文件：103 个
- 内部依赖边：452 条
- 既有循环依赖分量：1 个，登记于 `scripts/architecture-baseline.json`：
  - `src/modules/block-build.js`
  - `src/modules/blocks.js`
  - `src/modules/inline-render.js`
  - `src/modules/tex.js`
- 规则：`shared` 不得导入业务模块；`md` 不得导入 UI 与 `core`；`features` 不得反向导入 `main.js`；新增循环依赖直接失败。
- `npm run check:architecture`：PASS（放行上述 1 个历史债务）。
- `node scripts/check-architecture.mjs --strict`：按预期失败（退出码 1），阶段 5 清零循环并用 `--strict` 验收。

## 5. 测试基线

阶段 0 未修改 `src/` 与构建产物，仅新增测试/门禁与脚本接线。

### 静态与契约门禁

| 命令 | 结果 |
|---|---|
| `npm run check:undef` | PASS，103 files，0 undeclared |
| `npm run version:check` | PASS，版本 2.9.61 全部一致 |
| `npm run check:menus` | PASS，7 菜单 / 129 叶级 / 右键 14 / 浮动工具栏 8 |
| `npm run check:bundles` | PASS，三份产出一致 |
| `npm run check:architecture` | PASS（基线豁免 1 个历史循环） |
| `npm run test:contracts:node` | PASS 16/16 |
| `npm run test:contracts:browser` | PASS（API key 集合与 143 条命令注册表一致） |
| `npm run test:unit` | PASS 403/403（原 387 + 新增契约 16） |
| `npm run test:pwa` | PASS PWA 6/6 |

### 浏览器回归（Linux Chromium，经 `tests/run-test-cdp.mjs` 执行）

| 套件 | 结果 |
|---|---|
| `mobile` | PASS 67 checks |
| `a11y` | PASS 103 checks |
| `export-golden` | PASS 65 checks |
| `backup` | PASS |
| `table-matrix` | PASS 45 checks |
| `tabs-matrix` | PASS 44 checks |
| `paste-matrix` | PASS 28 checks |
| `io-failure` | PASS 57 checks |
| `history` | PASS 288/288 |
| `edit-ops` | PASS 60/60 |
| `ui-smoke` | PASS 26 checks |
| `compact` | PASS 43/43 |
| `blank` | PASS 89/89 |
| `session-restore` | PASS `fails=0` |
| `spec` | PASS 1324/1324 |
| `user-journey` | PASS 1821/1821（287.61s） |
| `docx` | PASS 14 checks |
| `p0` | PASS 27/27 |
| `mode-matrix` | PASS 674/674（106.31s） |
| `p0-plugins` | PASS 37/37 |
| `p1-plugins` | PASS 37/37 |
| `p1b-plugins` | PASS 29/29 |
| `p1c-plugins` | PASS 98/98 |
| `p1d-plugins` | PASS 16/16 |
| `p1e-plugins` | PASS 24/24 |
| `p1f-plugins` | PASS 23/23 |
| `p1g-plugins` | PASS 42/42 |
| `p1h-plugins` | PASS 45/45 |
| `p1i-plugins` | PASS 27/27 |
| `p1j-components` | PASS 38/38 |
| `p1k-components2` | PASS 52/52 |
| `p1l-fence-actions` | PASS 37/37 |
| `p1m-fence-zoom` | PASS 47/47 |
| `p1n-coverage` | PASS 293/293 |
| `p2` | PASS |
| `pwa` | PASS 6/6 |
| `fresh-profile`（按 `tests/run-fresh-profile.ps1` 等价流程） | PASS `errors=[] ME=227 ME_TEST=387 ME_DEBUG=93 blocks=43` |
| `clean-env`（按 `tests/run-clean-env.ps1` 等价流程，含损坏导出夹具） | PASS 16/16 |

说明：`fresh-profile` 与 `clean-env` 的官方 npm 脚本调用 Windows PowerShell/Edge；本机为 Linux VM，没有 `pwsh`，因此按脚本等价流程用 Chromium 执行。直接以通用 `run-test-cdp.mjs` 运行 `clean-env.test.html` 会缺少 `?broken=` 夹具参数而得到 12/13，这不是应用回归。

## 6. 性能基线

测量命令（在仓库根目录，Chromium headless）：

```bash
EDGE=/usr/local/bin/chromium node tests/bench-tabs-memory.mjs "$PWD" 10
EDGE=/usr/local/bin/chromium node tests/bench-tabs-memory.mjs "$PWD" 20
```

每个标签载入 1 MB Markdown。仅在同一执行环境下与后续阶段做相对比较。

| 指标 | 10 标签 | 20 标签 |
|---|---:|---:|
| `serializeMs` | 270.8 ms | 290.6 ms |
| `draftMs` | 19.3 ms | 23.1 ms |
| 首轮切换平均 `firstAvg` | 1012.3 ms | 1092.4 ms |
| 首轮切换最大 `firstMax` | 1668.8 ms | 2177.6 ms |
| 热窗口切换平均 `hotAvg` | 1035.9 ms | 1055.2 ms |
| 热窗口切换最大 `hotMax` | 1808.6 ms | 2223.5 ms |
| 缓存根数 `cachedRoots` | 10 | 20 |
| 淘汰数 `evictedRoots` | 0 | 0 |
| `rootNodes` | 505,370 | 1,010,740 |
| `activeNodes` | 50,537 | 50,537 |
| `jsHeapMB` | 227.9 | 440.6 |
| CDP `JSHeapUsedSize` | 172,574,152 B | 335,946,360 B |

## 7. 阶段 0 门禁说明

- 重构分支：`refactor/atomic-stage0`，基线 `main` 保持在 `4d8a2da`。
- 业务源码 `src/`、构建产物、版本号、界面、快捷键、命令 ID、公开 API 与存储格式均未改变。
- 新增门禁：`check:architecture`、`test:contracts:node`、`test:contracts:browser`、`test:contracts`。
- CI 新增步骤：`Architecture dependency gate`、`API / command runtime contracts`。
- 后续阶段每推进一步，先对照 `MarkEditor-原子化重构计划.md` 核对本基线，再更新计划和验证记录。