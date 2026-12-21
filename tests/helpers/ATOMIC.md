# 原子测试标准（阶段 6.2）

## 浏览器测试

1. 统一使用 `tests/helpers/`：`harness.js`（断言与汇总）、`app-frame.js`（iframe 启动/复位）、`dom.js`（事件与选区）、`fixtures.js`（独立测试数据）、`downloads.js`（下载拦截）、`reset.js`（临时状态清理）。
2. 用例必须自行准备数据：每个用例通过 `fixtures.*` 或 `loadMarkdown()` 注入自己的文档，不读取上一个用例留下的文档、选区、弹窗或历史栈。
3. 每个用例执行前清理临时状态：需要完整隔离时调用 `appFrame.reset({ localStorage, indexedDb, markdown })`（内部调用 `METest.resetApp`）；轻量用例至少在 `beforeEach` 中关闭弹窗、清理选区，并切回渲染模式。
4. 用例运行器使用 `harness.runCases(cases, { beforeEach, afterEach, failureContext })`。支持 URL `?case=<用例名或子串>` 独立运行任意单个用例，CLI 对应 `run-test-cdp.mjs --case <名称>`。
5. 失败信息必须包含：用例名、输入 Markdown、期望值、实际值、DOM/状态快照。异常路径通过 `failureContext` 返回 `{ markdown, expected, actual, dom }`，由 `METest.formatFailure` 统一拼装；断言失败在 `eq/ok/assert` 的 detail 中记录期望与实际。
6. 输出协议保持不变：`checks` 模式输出 `PASS n checks`，`list` 模式输出 `PASS passed/total (Xs)`；`run-test-cdp.mjs` 与 `collect-regression-counts.mjs` 依赖该协议。
7. 拆分或迁移测试不得删减断言总数；拆分前后计数由 `tests/regression-suites.json` + `collect:regression` 实测核对。

## 单元测试

1. 纯函数只测输入输出；不读取外部可变状态。
2. 使用 `tests/unit/helpers/dom-stub.js` 构造最小 DOM/样式 stub；使用 `editor-fixture.js` 的 `createState` / `resetStateObject` 通过工厂函数重建全局 `State`。
3. 每个 IndexedDB 测试使用 `uniqueDbName` / `scopeIndexedDB` 分配独立数据库名，并在 `finally` 中关闭连接与清理。
4. 需要重新加载模块状态时使用 `fresh-module.js` 的 `freshImport`，不依赖 ESM 缓存，也不能修改传入 URL。

## 当前落地示例

- `tests/edit-ops.test.html`：使用 `H.runCases` + `beforeEach/afterEach` + `failureContext`，支持 `?case=`。
- `tests/user-journey.test.html`、`tests/mode-edit-matrix.test.html`、`tests/p1n-coverage.test.html`：兼容聚合入口，支持 `?suite=` / `?case=`（`run-test-cdp.mjs --suite/--case`）。
- 拆分后子套件：`tests/e2e/user-journey/`（8 个）、`tests/e2e/mode-edit-matrix/`（6 个）、`tests/e2e/p1n-coverage/`（14 个）。
- 迁移到 helper 的测试：`mobile`、`history`、`edit-ops`、`tabs-matrix`、`table-matrix`。
- 回归清单：`tests/regression-suites.json` 声明 `children`，`collect-regression-counts.mjs --children` 逐子套件采集并汇总。