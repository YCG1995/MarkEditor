# MarkEditor

> 单文件、零依赖、完全离线的所见即所得 Markdown 编辑器 —— Typora 的免费开源替代品。

一个 HTML 文件就是全部：无需安装、无需联网、无需注册，双击即用。支持数学公式、Mermaid 图表、多主题、导出 Word/HTML/PDF、本地工作区直读直写。

[![version](https://img.shields.io/badge/version-2.9.27-blue)](https://github.com/YCG1995/MarkEditor/releases)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![platform](https://img.shields.io/badge/platform-cross--platform-orange)](#下载)
[![online](https://img.shields.io/badge/在线体验-MarkEditor-brightgreen)](#在线体验)

---

## 在线体验

无需下载，浏览器直接打开：

**https://ycg1995.github.io/MarkEditor/**

在线版可安装为 PWA：Android / 桌面 Chrome、Edge 使用地址栏或应用菜单的“安装”，iPhone / iPad 使用 Safari 的“分享 → 添加到主屏幕”。首次打开后应用外壳会缓存到本地，断网后仍能启动并继续编辑；`file://` 单文件版和 Neutralino 桌面版不启用 Service Worker。

---

## 下载

桌面版基于 [Neutralinojs](https://neutralino.js.org/) 打包，使用系统自带 WebView，每个平台仅约 3 MB，自包含单文件、解压即用、完全离线（Mermaid 图表除外）。

| 平台 | 下载 |
| --- | --- |
| 单文件 HTML（免安装） | [MarkEditor-2.9.6.html](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6.html) |
| Windows 10/11 x64 | [MarkEditor-2.9.6-windows-x64.zip](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-windows-x64.zip) |
| macOS Intel (x64) | [MarkEditor-2.9.6-macos-x64.tar.gz](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-macos-x64.tar.gz) |
| macOS Apple Silicon (M1+) | [MarkEditor-2.9.6-macos-arm64.tar.gz](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-macos-arm64.tar.gz) |
| macOS 通用 (Universal) | [MarkEditor-2.9.6-macos-universal.tar.gz](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-macos-universal.tar.gz) |
| Linux x64 | [MarkEditor-2.9.6-linux-x64.tar.gz](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-linux-x64.tar.gz) |
| Linux arm64 | [MarkEditor-2.9.6-linux-arm64.tar.gz](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-linux-arm64.tar.gz) |
| Linux armhf | [MarkEditor-2.9.6-linux-armhf.tar.gz](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/MarkEditor-2.9.6-linux-armhf.tar.gz) |

> 在线版与源码已更新到 v2.9.27；桌面安装包最新发布仍为 v2.9.6，新的安装包会随下个桌面版本发布。

更多版本见 [Releases](https://github.com/YCG1995/MarkEditor/releases)。各版本变更见 [release-notes](https://github.com/YCG1995/MarkEditor/tree/main/docs/release-notes)。SHA256 校验和见 [SHA256SUMS.txt](https://github.com/YCG1995/MarkEditor/releases/download/v2.9.6/SHA256SUMS.txt)。

单文件 HTML 下载后直接用浏览器打开，无需安装；桌面版提供本地工作区与文件直读直写。

### 运行方式

- **Windows**：解压后双击 `MarkEditor.exe`。
- **macOS / Linux**：解压后在终端执行 `chmod +x MarkEditor && ./MarkEditor`。
- **macOS** 首次打开若提示"无法验证开发者"：到「系统设置 → 隐私与安全性」点击「仍要打开」。
- **Linux** 需系统带 WebKitGTK，例如 Ubuntu：`sudo apt install libwebkit2gtk-4.1-0`。

---

## 特性

### 所见即所得编辑
- 直接输入 Markdown 语法即时渲染
- `Ctrl + /` 一键切换源码 / 可视模式，光标位置精确映射
- 表格可视化编辑：浮动工具栏增删行列、切换对齐、导出 CSV
- 中文标点自动配对：`（）【】《》「」『』〈〉〔〕〖〗“”‘’`，选中文本直接包裹，已有闭合符自动跳过，输入法组合态不干扰
- 图片尺寸语法：`![alt](url =300x200)`、`=240x`、`=x120` 直接控制显示宽高，Markdown 往返保留
- Markdown 检查面板支持安全自动修复：行尾空格、Tab 缩进、链接括号前空格、标题跳级
- 快速修改：批量标题升降级、代码块语言补全/替换、解包当前块、复制标题路径
- 文字样式：上标/下标、字号/字距增减、清除样式，样式属性白名单校验并支持源码往返
- 文件树显示排序：同目录拖拽排序并持久化，右键也提供上移/下移；不改磁盘顺序
- 右键菜单扩展：编辑器、文件树、表格右键统一合并插件注册项
- 插件宿主：命令、右键菜单、围栏渲染器、设置面板与生命周期管理，见 [插件 API](docs/plugin-api.md)
- 内置 `markmap` 思维导图围栏：`#` 标题层级与列表缩进自动布局为可滚动 SVG，支持明暗主题
- 内置 `wavedrom` 数字时序围栏：JSON `signal[].wave`/`data` 生成 SVG 波形，支持数据总线、未知态与高阻态
- 内置 `chart` 图表围栏：Chart.js 风格 JSON，支持柱状图、折线图、饼图、环形图、多数据集与负值
- 内置 `function_plot` 函数图围栏：安全表达式解析，支持多函数、定义域、网格与图例，不使用 eval
- 内置组件操作栏：编辑、全屏、导出 SVG、复制源码；全屏支持 50%–400% 缩放、拖动与双击复位
- 代码块语法高亮 + 行号/自动换行/折叠 + JSON 整理 + 一键复制
- Mermaid 图表缩放、拖拽滚动、全屏查看与重新渲染
- 引用块与 Callout 提示块（TIP / WARNING / INFO 等 9 种）

### 完整 Markdown 支持

- **CommonMark 0.31.2 / GFM 官方 spec 1324/1324 全绿**（CommonMark 652/652，GFM 672/672）
- 默认使用 CommonMark 语义 AST 内核，列表/引用/代码块/HTML block/链接/强调/实体按规范解析
- 保留 Typora 式可视化编辑、源码精确往返与 `engine=legacy` 回退开关

标题 H1–H6（支持自动编号）、无序/有序/任务列表、链接、图片（拖拽/粘贴、相对路径、Base64）、脚注、分割线、目录 `[TOC]`、Front Matter。

### 数学与图表
- 内置轻量 TeX 渲染器，行内 `$E=mc^2$` 与块级 `$$...$$`，**无需联网**
- Mermaid 流程图、时序图、甘特图等，联网自动加载、离线优雅降级

### 工作区与导出
- 打开文件夹作为工作区，左侧文件树浏览，右键重命名/复制/删除；`视图 → 文件树：显示所有文件` 可同时查看图片/附件
- 最近文件 / 最近工作区快速恢复，`Ctrl+P` 快速打开，`Ctrl+Shift+F` 多关键词工作区搜索（空格分词、引号短语、大小写、文件名/内容）
- 导出 Word（.doc，带样式）、静态 HTML、可编辑 HTML、打印 / 另存 PDF
- 本地版本历史：手动/自动快照、全文预览与一键恢复，单文档最多 50 个版本
- 本地数据备份：文件菜单导出/导入 JSON，包含标签会话、草稿、版本历史与工作区文件（Markdown、图片）；恢复前预览新增/冲突/相同文件，可选择跳过或覆盖冲突
- 工作区回收站：删除文件/文件夹先进入回收站，可从文件树顶部入口恢复，避免右键误删
- 资源管理：拖入非图片附件时写入配置的 assets 目录并插入链接；`文件 → 资源管理器…`（`Ctrl+Alt+R`）扫描未引用/缺失资源，删除走回收站
- 资源根路径：支持 front matter 的 `typora-root-url` / `asset-root`，图片与附件按资源根解析，普通 Markdown 内链不受影响
- 异常退出恢复：启动时检测未正常结束的会话，在标签恢复后提供“保留内容 / 查看版本历史”入口

### 编辑体验
- 5 套主题（GitHub Light / GitHub Dark / Night / Newsprint / Pixyll）
- 专注模式（F8）、打字机模式（F9）、全屏（F11）
- 可折叠大纲面板，窄屏默认折叠
- `视图 → 显示 Markdown 标记`：渲染态直接查看 `**`、`#`、链接等语法标记，不改变文档内容
- 查找替换（支持正则、区分大小写）、命令面板（72+ 命令）
- 缩放 70%–160%、页面宽度可调、拼写检查、自动草稿保存

---

## 常用快捷键

| 功能 | 快捷键 | 功能 | 快捷键 |
| --- | --- | --- | --- |
| 加粗 | `Ctrl+B` | 斜体 | `Ctrl+I` |
| 下划线 | `Ctrl+U` | 高亮 | `Ctrl+E` |
| 行内代码 | `Ctrl+Shift+\`` | 链接 | `Ctrl+K` |
| 插入图片 | `Ctrl+Shift+I` | 清除格式 | `Ctrl+\` |
| 一级标题 | `Ctrl+1` | 正文段落 | `Ctrl+0` |
| 无序列表 | `Ctrl+Shift+]` | 有序列表 | `Ctrl+Shift+[` |
| 代码块 | `Ctrl+Shift+K` | 公式块 | `Ctrl+Shift+M` |
| 引用 | `Ctrl+Shift+Q` | 增加缩进 | `Ctrl+]` |
| 查找 | `Ctrl+F` | 替换 | `Ctrl+H` |
| 命令面板 | `Ctrl+Shift+P` | 快速打开 | `Ctrl+P` |
| 工作区搜索 | `Ctrl+Shift+F` | 切换侧边栏 | `Ctrl+Shift+L` |
| 源码模式 | `Ctrl+/` | 专注模式 | `F8` |
| 打字机模式 | `F9` | 全屏 | `F11` |
| 保存 | `Ctrl+S` | 另存为 | `Ctrl+Shift+S` |
| 偏好设置 | `Ctrl+,` | 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` |

> macOS 用户：`Ctrl` = `⌘`，`Alt` = `⌥`，`Shift` = `⇧`。

---

## 浏览器兼容性

| 浏览器 | 状态 | 说明 |
| --- | --- | --- |
| Chrome 86+ | ✅ 完全支持 | 推荐 |
| Edge 86+ | ✅ 完全支持 | 推荐 |
| Firefox 111+ | ⚠️ 部分支持 | 工作区（File System Access API）不可用，其余正常 |
| Safari 15.2+ | ⚠️ 部分支持 | 同上 |

> 工作区功能（打开文件夹、直接读写文件）需要 Chrome / Edge 86+。其他浏览器可使用「打开文件」和下载保存。

---

## 测试与覆盖率

常用命令：

```bash
npm test                     # 全量功能回归（单元 + 浏览器矩阵 + 导出/可访问性 + PWA/备份）
npm run test:pwa             # 构建 PWA 暂存目录，验证 manifest、Service Worker、CacheStorage 与断网重载
npm run test:backup          # 验证备份导出负载、导入追加、脏状态与损坏文件拒绝
npm run test:p2              # 验证工作区快照/冲突预览、回收站、异常退出恢复入口
npm run test:coverage        # 覆盖率全链路：构建插桩包 → Unit → Browser → 合并
npm run test:coverage:check  # 只做合并与阈值门禁
npm run test:coverage:changed -- --base origin/main  # 变更行覆盖率（PR 用）
```

`npm run test:mobile` 在 390×844 视口执行 55 项移动端检查，并切换 844×390 横屏验证无横向溢出；覆盖 Toast/选区工具条避让、表格工具条 40px 触控、标签长按菜单等。

覆盖率分三个口径，不混成一个“全仓百分比”：

- **Unit**：c8 统计纯逻辑模块，`coverage/unit/`。
- **Browser**：Istanbul 插桩 `offline-markdown-editor.coverage.html`，Edge headless + CDP 跑 29 个浏览器套件，采集 100 个源码模块。
- **Merged**：按源码行取 Unit/Browser 并集，`coverage/merged/coverage-summary.json` 与 `lcov.info`。

当前基线（2026-12-08）：Unit 行 99.42% / 分支 95.98% / 函数 99.09%；Browser 行 87.28% / 函数 82.02% / 分支 64.71%；Merged 行 92.52% / 函数 84.37% / 分支 69.41%。其中 `tests/p1n-coverage.test.html` 用 271 项检查集中覆盖标签、光标、命令、图片/公式、紧凑投影、P0/P1、表格、粘贴、导出、工作区与右键动作。`coverage-thresholds.json` 已启用阻塞门禁，并对 `io/workspace.js`、`paste.js`、`table.js`、`tabs.js`、`export/*`、`docx.js` 等高风险模块设置模块最低线。CI 的 `coverage` job 在功能测试通过后执行同一套命令；PR 额外计算变更行覆盖率（低于 60% 告警，低于 70% 阻塞）。

> Browser 覆盖只代表这些套件执行到的源码路径，不是全仓覆盖；新增高风险代码应同时补测试和必要的模块最低线。合并行覆盖距 95% 还差 331 行，主要卡在 `io/workspace.js` 的权限/回收站分支、`caret.js` 的边界输入、`paste.js` 的拖放事件、`docx.js` 的图片转换和 `pwa.js` 的 Service Worker 安装路径；这些路径在 `file://` 测试页或 headless 下无法完整触发，需单独建立 HTTPS/浏览器权限夹具后再冲 95%。

---

## 技术实现

- 纯原生 HTML / CSS / JavaScript，零框架、零依赖
- ContentEditable + CommonMark/GFM AST 内核（markdown-it），实现真正的所见即所得
- File System Access API 实现本地文件直读直写
- IndexedDB 存储最近文件 / 工作区句柄与版本快照，localStorage 保存草稿与设置
- 在线版通过 `manifest.webmanifest` + Service Worker 缓存应用外壳，支持安装与离线启动
- 备份导出为带 schema/版本的 JSON，导入时追加标签并合并版本历史，避免覆盖现有工作
- 内置轻量 TeX 渲染器，数学公式无需联网
- Mermaid 通过 CDN 按需加载，离线优雅降级
- 桌面端基于 Neutralinojs 打包，自包含单文件

---

## 许可证

MIT License — 自由使用、修改、分发。

---

**开始写作吧。** 🎉
