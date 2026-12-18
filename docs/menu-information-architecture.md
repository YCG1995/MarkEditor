# MarkEditor 菜单信息架构与评审口径

> 适用版本：v2.9.62 起。修改 `src/modules/commands/menus.js`（含右键菜单 `CTX`、选区浮动工具栏 `SEL_TOOLBAR`）前先读这一页。
> 门禁：`npm run check:menus`（`scripts/check-menu-layout.mjs`），基线：`docs/menu-density-baseline.json`（`menus` + `leaves` + `surfaces`）。
> 本页第 4 节的「当前清单」表由门禁校验：可点项数与叶级条目数必须与 `MENUS` 实际一致，否则 `check:menus` 失败；第 7 节的其他入口约束同样由门禁校验。

## 1. 七个菜单回答什么问题

菜单名是用户脑中的「我要操作什么」，不是命令的代码分类。七个菜单各回答一个问题，互不重叠：

| 菜单 | 回答的问题 | 收什么 | 不收什么 |
| --- | --- | --- | --- |
| 文件 | 这份文档从哪来、到哪去 | 新建/打开/保存/另存、工作区、最近记录、导出与打印、版本与备份、模板 | 文档内容的编辑（那是编辑/段落/格式）、界面显示（视图） |
| 编辑 | 对当前文本或整个工作区做「操作」 | 撤销/重做、查找/替换/全局搜索、快速打开、命令面板、中文排版、复制为富文本、检查与修复、光标后退/前进 | 插入新对象（插入）、块级结构（段落）、行内样式（格式） |
| 段落 | 把当前块改成什么结构 | 正文段落、标题 H1–H6（子菜单）、引用、无序/有序/任务列表、缩进/反缩进、解包当前块 | 行内加粗/斜体（格式）、表格与代码块（插入） |
| 格式 | 选中文字长什么样 | 加粗/斜体/下划线/删除线/高亮/行内代码、清除格式、移除空行、格式增强、文本转换（子菜单）、文字样式（子菜单）、AI 助手（子菜单：润色/改写/翻译/摘要/续写/自定义指令） | 链接与图片（插入）、块结构（段落）、API Key 与服务商配置（帮助 › 偏好设置） |
| 插入 | 往光标处放一个新对象 | 代码块、公式块、图表（Mermaid/Markmap/Wavedrom/Chart/Function Plot，子菜单）、表格、表格增强、分割线、目录、链接、图片、日期时间 | 对已有对象的样式修改（格式/段落） |
| 视图 | 窗口和阅读界面怎么显示 | 侧边栏、面板（子菜单）、阅读（子菜单）、源码模式、全屏、折叠全部（子菜单）、书签（子菜单）、主题（子菜单）、页面宽度（子菜单）、缩放（子菜单）、标题编号（子菜单） | 文档内容的增删改（其余六个菜单） |
| 帮助 | 应用本身怎么用、怎么装 | 偏好与导出设置、安装引导、自定义快捷键、关于、欢迎文档 | 文档级操作（文件） |

## 2. 新命令放哪个菜单：五步判定

按顺序走，命中即停：

1. **看对象**：操作的是「文件/文档整体」→ 文件；「窗口/显示」→ 视图；「应用本身」→ 帮助。
2. **看动作对象是块还是行内**：改块级结构（段落、标题、列表、引用、缩进）→ 段落；改选中文字的行内样式或字符形态（加粗、上下标、全角半角、按行排序）→ 格式。
3. **看是新增还是修改**：往文档里放一个新对象（链接、图片、表格、代码块、公式块、图表、目录、分割线、日期时间）→ 插入。
4. **剩下的「对当前文本/工作区做的操作」**：撤销重做、检索、导航、复制、排版/检查修复 → 编辑。
5. **仍然找不到归属**：不要新开菜单、不要硬塞；先只注册命令，让它通过命令面板（`palette`）可达，等同类命令积累到 3 个以上再评审是否成组进菜单。

**高频易错判定**（历史上真出现过跨菜单重复的几组）：

| 命令 | 正确归属 | 曾经的错误归属 | 理由 |
| --- | --- | --- | --- |
| 链接、图片 | 插入 | 格式 | 它们是「新增对象」，不是行内样式 |
| 代码块、公式块、表格、分割线、目录 | 插入 | 段落 | 同上；段落只管文本块的结构变换 |
| 标题 H1–H6 | 段落 › 标题 | 插入 / 段落顶层平铺 | 标题是块结构，收进子菜单避免顶层膨胀 |
| 命令面板 `palette` | 编辑 | 帮助 | 它是操作入口，不是「关于应用」 |
| 检查与修复（Markdown 检查、快速修改、拼写检查） | 编辑 › 检查与修复 | 编辑顶层平铺 | v2.9.46 为把编辑压到 12 项内收进子菜单 |
| AI 助手（润色/改写/翻译/摘要/续写/自定义） | 格式 › AI 助手 | 编辑 / 新建顶级菜单 | 是对选中文字的加工；编辑已满 12 项，不新开第 8 个菜单，6 个动作收进子菜单 |

**单一归属**：同一个命令只允许出现在一个菜单里。不设「顺手的重复入口」；用户找命令的第二条路是命令面板，不是第二个菜单。

## 3. 子菜单与密度上限（硬规则，门禁会拦）

| 规则 | 上限/约束 | 原因 |
| --- | --- | --- |
| 顶层可点项 | 每个菜单 ≤ 12 项（`maxItemsPerMenu`） | 桌面 `.menu-dropdown` 上限 70vh、窄屏 `min(88vh, 100dvh − 96px)`，超过就在菜单内滚动 |
| 子菜单层级 | 只允许一层 | `renderMenuItems()` 不支持三级，写了也不会渲染成可点项 |
| 子菜单内分隔线 | 禁止 `'-'` | 子菜单里它会被渲染成无 handler 的按钮 |
| 最近记录子菜单 | `{sub:'最近文件',recent:'file'}` / `{sub:'最近工作区',recent:'workspace'}` | 动态列表，不计入固定命令 |
| 子菜单单组规模（建议） | 尽量 ≤ 8 项；当前最大 8（格式 › 文本转换） | 超过就该考虑再拆组或上移到更贴切的菜单 |
| 顶层分隔线 | 按「对象分组」分隔，不按情绪分隔；当前每菜单 1–4 条 | 分隔线只帮助扫读，不增加信息 |

## 4. 当前清单（门禁校验本表）

| 菜单 | 可点项 | 顶层行数 | 分隔线 | 子菜单 | 叶级条目 | 职责一句话 |
| --- | --- | --- | --- | --- | --- | --- |
| 文件 | 11 | 14 | 3 | 6（含最近文件、最近工作区） | 19 | 文档进出：新建/打开/保存/导出/备份/模板 |
| 编辑 | 12 | 16 | 4 | 1（检查与修复） | 14 | 检索、撤销重做、导航、排版与检查修复 |
| 段落 | 9 | 11 | 2 | 1（标题） | 14 | 文本块结构：段落/标题/引用/列表/缩进 |
| 格式 | 12 | 14 | 2 | 3（文本转换、文字样式、AI 助手） | 30 | 行内样式、字符形态转换与 AI 文本加工 |
| 插入 | 10 | 12 | 2 | 1（图表） | 14 | 往文档放新对象：代码块/公式/图表/表格/链接/图片等 |
| 视图 | 11 | 15 | 4 | 8（面板/阅读/折叠全部/书签/主题/页面宽度/缩放/标题编号） | 39 | 界面显示、阅读模式、主题、缩放与编号 |
| 帮助 | 5 | 6 | 1 | 0 | 5 | 设置、安装引导、快捷键、关于、欢迎 |

合计：顶层可点项 70，叶级条目 135（130 个命令 + 5 个主题），跨菜单重复 0。
「叶级条目」= 点开所有子菜单后能触达的最终动作数；主题按 `src/modules/commands/settings.js` 里 `THEMES` 的实际选项数计（当前 5 个）。叶级名单（按显示顺序）同时记录在 `docs/menu-density-baseline.json` 的 `leaves` 字段，门禁会校验。

## 5. 改动流程

1. 按第 2 节判定归属，按第 3 节检查密度；只改 `src/modules/commands/menus.js`。
2. 跑 `npm run check:menus`——预期会红（数量与基线不一致），失败输出里带修复建议。
3. 确认增删合理后跑 `npm run check:menus -- --update` 刷新 `docs/menu-density-baseline.json`（`menus` 可点项 + `leaves` 叶级名单 + `surfaces` 右键菜单/浮动工具栏名单，命令会打印变化清单）；**同步更新本页第 4 节「当前清单」表的可点项与叶级条目列**，否则门禁仍会红。只改 `CTX` / `SEL_TOOLBAR` 时同样走 `--update` 并检查 `surfaces` diff。
4. 跑 `npm run test:user-journey`（含「菜单结构」「菜单键盘」「移动端菜单」流程）与 `npm run test:a11y`。
5. 提交时按 `.github/pull_request_template.md` 附基线 diff 与单一归属理由。

## 6. 基线 diff 评审要点

基线 `menus` 记顶层可点项数量，`leaves` 记每个菜单按显示顺序的叶级命令名单；换命令、移动、重排门禁都会报。评审仍要看 `menus.js` diff 确认语义：

- [ ] **身份**：`leaves` diff 里的「新增 / 移除 / 移动 / 顺序调整」是否都能对应到 PR 说明？有没有换命令却说是「调整」？
- [ ] **归属**：新增或移动的命令是否符合第 2 节判定？有没有造出跨菜单重复？
- [ ] **密度**：顶层可点项是否仍 ≤ 12？新增组是否收进了子菜单而不是平铺？
- [ ] **结构**：子菜单是否仍只有一层？子菜单内有没有误加 `'-'`？
- [ ] **可达性**：新命令能否在「顶层或一级子菜单」内两步点到？不能的话是否有命令面板兜底？
- [ ] **文档同步**：第 4 节清单表与基线 JSON 的 diff 是否同时出现、数字一致？
- [ ] **其他入口**：`surfaces` diff（右键菜单 `CTX` / 选区浮动工具栏 `SEL_TOOLBAR`）是否逐条有理由？新增命令是否已在叶级名单里有归属、数量没超上限（右键 ≤ 16、浮动工具栏 ≤ 10）？
- [ ] **回归**：PR 里是否跑过 `test:user-journey`（菜单结构/键盘/移动端菜单流程）与 `check:menus`？

## 7. 其他入口（右键菜单 / 选区浮动工具栏 / 命令面板）

顶部菜单栏之外还有三个命令入口。它们是**快捷入口**，不参与第 2 节的「单一归属」互斥——同一命令允许既在菜单里又在右键/浮动工具栏里出现，但必须满足下面的约束，否则 `npm run check:menus` 失败。

| 入口 | 定义位置 | 当前内容 | 上限 | 硬规则 |
| --- | --- | --- | --- | --- |
| 右键菜单 | `menus.js` 的 `export const CTX`（渲染时由 `contextMenuItems('editor', CTX)` 再追加插件项） | 15 个命令 + 3 条分隔线 | 16 个命令（`surfaces.contextMenu.maxCommands`） | 只能放命令 id 字符串与 `'-'` 分隔线，扁平无子菜单（对象/子菜单项不会显示）；分隔线不能开头/结尾/连续；命令不能重复；每个命令必须在某个顶部菜单的叶级名单里有归属 |
| 选区浮动工具栏 | `menus.js` 的 `export const SEL_TOOLBAR`（`buildSelToolbar()` 渲染） | 9 个按钮 + 1 条分隔线 |

> 手机端（窄屏）选区工具栏隐藏删除线、高亮、行内代码、清除格式，只保留加粗 / 斜体 / 下划线 / 链接 / AI 五个高频按钮，避免换行遮挡选区。 10 个按钮（`surfaces.selectionToolbar.maxButtons`） | 每项 `[命令id, 按钮显示文本]`，分隔符写 `['|']`；分隔线不能开头/结尾/连续；命令不能重复；每个命令必须在叶级名单里有归属 |
| 命令面板 | `Cmds` 注册表（`cmd()` / `registerCommand()`），`palette !== false` 的命令全部可搜 | 自动包含全部已注册命令 | — | 门禁静态扫描 `src/**/*.js` 的 `cmd('id'` / `registerCommand('id'` 字面量注册点：`MENUS`、`CTX`、`SEL_TOOLBAR` 引用的每个命令都必须能在注册表里找到，否则既不会出现在命令面板，菜单点了也没反应 |

设计原则：

- **只藏在右键/浮动工具栏里的命令不存在**：新命令先按第 2 节在顶部菜单找到归属，再决定要不要同时进 `CTX` 或 `SEL_TOOLBAR`。
- **上限不是硬塞**：`CTX` 超过 10 项会用双列布局，16 个命令已是 8 行 × 2 列；`SEL_TOOLBAR` 浮在选区上方，窄屏超过 10 个按钮会遮挡正文。超上限时从高频到低频取舍，低频动作留给顶部菜单和命令面板。
- **插件追加项不在静态基线内**：`contextMenuItems()` / `registerMenuPlugin()` 运行时追加的 `{id, command|run, label, danger}` 由插件自行负责；门禁只约束内置的 `CTX` / `SEL_TOOLBAR` 字面量。
- **改完同样走第 5 节流程**：`--update` 会先打印 `入口名单变化：• 新增/移除/排列调整…`，把 `surfaces` 的 diff 与理由一起提交。

### 7.1 键盘与读屏（v2.9.52 起）

| 入口 | ARIA | 打开/进入 | 键盘操作 | 退出 |
| --- | --- | --- | --- | --- |
| 编辑器右键菜单 `#ctx-menu` | 容器 `role=menu` + `aria-label="编辑器右键菜单"`；项 `role=menuitem`；分隔线 `role=separator` | 鼠标右键、`Shift+F10`、`ContextMenu` 键；打开后焦点落首项，`Shift+F10`/ContextMenu 以选区矩形为锚点 | `↑/↓` 逐项移动（夹到首尾），`Home/End` 跳首尾，`Enter/Space` 执行当前项 | `Esc` 或 `Tab` 关闭并把焦点还给编辑器；执行命令后若命令没接管焦点也回到编辑器 |
| 选区浮动工具栏 `#sel-toolbar` | 容器 `role=toolbar` + `aria-label="选区格式工具栏"` + `aria-keyshortcuts="Alt+F10"`；按钮 `type=button`，`aria-label` 为「命令名（快捷键）」（如 `加粗（Ctrl+B）`）；分隔线 `role=separator` | 选中文本后显示；按 `Alt+F10` 聚焦首个可见按钮（roving tabindex，Tab 不逐个停留） | `←/→`（或 `↑/↓`）移动，`Home/End` 跳首尾，`Enter/Space` 执行当前按钮并回到编辑器 | `Esc` 或 `Tab` 收起工具栏并把焦点还给编辑器 |

实现约束：`Alt+F10` 监听挂在稳定的 `#editor-host` 上（切标签时 `#editor` 根节点会换，直接绑 `editor` 会丢监听）；右键菜单的键盘监听挂在 `#ctx-menu` 自身，文档级「点击外部关闭」继续生效。

### 7.2 命令面板排序与最近使用（v2.9.53 起）

- **空查询**：通过命令面板执行过的最近命令（最多 5 个，`localStorage` 键 `me-palette-recent`）按最近优先置顶并显示「最近」徽标，其余命令保持注册顺序。
- **有查询**：按匹配质量分档——标题完全匹配 > 标题前缀 > 标题包含 > 快捷键包含（同时匹配原始 `hot` 与本地化显示文案）；同档内最近使用优先，再按注册顺序，保证同分结果稳定。
- **记录规则**：只在 `execPalette()` 真正执行命令时写入（去重、置顶、截断 5 条）；每次打开面板重新读取，`palette === false` 或已注销的命令会被忽略，不占位。
- **实现位置**：排序/最近名单纯函数在 `src/modules/commands/palette-rank.js`（单测 `tests/unit/palette-rank.test.js`），渲染与持久化在 `src/modules/commands/search.js`；`#cmdk-list .cmdk-item` 增加 `data-cmd` 与 `data-recent="1"` 供测试和样式定位。

### 7.3 插件入口运行时自检（v2.9.54 起）

`check:menus` 只静态校验内置菜单；插件在运行时通过 `registerPlugin` / `registerMenuPlugin` / 插件 API 追加的入口由运行时自检补位。启动阶段在 `bootstrapP1H()` 之后调用 `bootstrapPluginSelfCheck()`；纯函数校验在 `src/modules/plugins/self-check.js`（单测 `tests/unit/plugin-self-check.test.js`），快照采集与界面在 `src/modules/plugins/self-check-runtime.js`。

自检输入：`listPlugins()`、`listMenuPlugins()`、`listContextMenuItems()`、`CmdMap`、`Cmds`。输出 `{ ok, issues, summary: { plugins, menuPlugins, menuItems, commands, issues } }`，每条问题带 `code / severity / message / pluginId / itemId`。

| 问题 code | 检测内容 |
| --- | --- |
| `PLUGIN_ERROR` / `PLUGIN_ID_MISSING` | 插件启用失败（含错误信息）或插件记录缺 id |
| `PLUGIN_MENU_MISSING` | 活跃插件 manifest 声明的菜单项（`menuIds`，无 id 时按数量）没有落到运行时菜单注册表 |
| `MENU_PLUGIN_ITEM_MISSING` / `MENU_PLUGIN_ITEM_OWNERSHIP` / `MENU_ITEM_ORPHAN_PLUGIN` | 菜单插件映射指向不存在的项、归属 id 不一致、或菜单项标记的所属插件不存在 |
| `MENU_ITEM_DUPLICATE` / `MENU_ITEM_FIELD_MISSING` / `MENU_ITEM_INVALID` | 菜单项 id 重复、缺 id/label、记录不是对象 |
| `MENU_ITEM_NO_ACTION` / `MENU_ITEM_COMMAND_MISSING` / `MENU_ITEM_COMMAND_INVALID` | 菜单项既无 `run` 也无 `command`；引用的命令不在 `CmdMap` 或 `run` 不可调用 |
| `MENU_ITEM_CONTEXT_ACTION` | `file` / `asset` / `directory` 上下文只有 `command` 没有 `run`（文件右键菜单实际只执行 `run`，点选不会生效） |
| `PLUGIN_COMMAND_UNMAPPED` / `COMMAND_INVALID` | 插件前缀命令未进入 `CmdMap`，或运行时命令的 `run` 不可调用 |

界面诊断：启动自检发现问题时 `warnLog` 并 toast「插件入口自检发现 N 个问题：…（详见 偏好设置 → 插件自检）」；偏好设置弹窗底部常驻 `#plugin-selfcheck`（`role="status" aria-live="polite"`），显示状态徽标、快照计数、逐条问题（带 `data-code` / `data-severity`）与「重新自检」按钮；命令面板提供 `pluginSelfCheck`（标题「插件入口自检」）可随时手动复跑并 toast 汇总。

### 7.4 自检问题的处置动作（v2.9.55 起）

自检不只要「看见」，还要能就地处置。每条问题右侧按条件渲染两个动作按钮：

| 动作 | 选择器 | 渲染条件 | 行为 |
| --- | --- | --- | --- |
| 停用插件 | `[data-selfcheck-disable="<pluginId>"]` | 问题带 `pluginId`，且插件存在、`enabled !== false`、`status !== 'disabled'` | `setPluginEnabled(id,false)` → 立即复跑自检 → 重渲染诊断区 → 同步设置面板该插件启用复选框为未选中 → toast「已停用插件“id”，自检已重新运行」 |
| 复制 | `[data-selfcheck-copy="<idx>"]` | 恒有 | 复制**仅这一条**问题的诊断文本（同样的报告结构，`issues` 只含一条） |

头部另有 `#plugin-selfcheck-copy`「复制全部」，复制整份报告；三者都带 `aria-label`，纯图标化时也不会失名。

诊断文案由 `src/modules/plugins/self-check.js` 的两个纯函数产出，界面与剪贴板共用同一套格式：

```
MarkEditor 插件入口自检 v2.9.55
插件 3 / 菜单插件 2 / 菜单项 5 / 命令 130
结论：发现 1 个问题
时间：2026/12/16 14:10:00
版本：2.9.55

- [PLUGIN_ERROR][错误] 插件“坏插件”启用失败：boom（plugin=bad）
```

- `formatPluginSelfCheckIssue(issue)` → `[CODE][错误|警告] 消息（plugin=…, item=…）`，字段缺失自动省略括号。
- `formatPluginSelfCheck(result, {version, at})` → 上述多行报告；空结果输出 3 行（标题 / 计数 / 结论），便于测试逐行断言。
- 复制走 `copyText`（`src/modules/line-type.js`）：优先 Clipboard API，非安全上下文回退 `execCommand`；失败降级 toast「复制失败，请手动选择文本」。

**约束**：停用动作只能调 `setPluginEnabled`，不要直接改 `settings` 或删插件记录——插件列表、菜单项、命令与自检快照都依赖同一份启用状态；停用后必须立刻复跑 `runPluginSelfCheck()`，否则界面会显示过期结论。

### 7.5 自检入口基线与减少提示（v2.9.56 起）

自检只比当前状态，发现不了「某插件升级后悄悄少注册了一个菜单项」这类不破坏静态一致性的退化。基线机制补上时间轴：记住上次通过时的入口清单，下次对比当前快照。

**入口键**（`collectEntrySnapshot`，稳定排序）：`plugin:<id>`（仅 `status==='active'`）、`menuPlugin:<id>`、`menuItem:<id>`、`command:<id>`（仅启用中插件前缀的命令，不含内置命令）。基线存 `localStorage['me-plugin-selfcheck-baseline']`，结构 `{version, at, entries}`。

**基线刷新规则**（`runPluginSelfCheck({acceptBaseline})`）：

| 当前状态 | 动作 |
| --- | --- |
| 无基线（首次） | 通过时写入；`drift: null` |
| 通过，且无减少（可含新增） | 自动刷新为当前快照；`drift.added` 反映本次新增 |
| 通过，但有减少 | **保留旧基线**，`drift.removed` 持续提示 |
| 不通过 | 不动基线 |
| `acceptBaseline: true` 或 `acceptPluginSelfCheckBaseline()` | 强制写入当前快照并清空 `drift`（「以此为新基线」按钮与「停用插件」动作都走这里） |

**结果与问题 code**：结果新增 `snapshot` 与 `drift: {baselineVersion, baselineAt, added, removed}`；每条减少的入口由 `baselineDriftIssues(drift)` 转成 `code: 'ENTRY_MISSING_SINCE_BASELINE'`、`severity: 'warning'` 的问题（`plugin`/`menuPlugin` 的 id 落 `pluginId`，`menuItem` 落 `itemId`，`command` 两者皆空），文案 `相比上次通过（v… · 时间）少了<种类>：<id>`。**警告不计入 `ok`**，`issues` 仍只放静态问题。

**界面**：`#plugin-selfcheck` 摘要行下方渲染 `.plugin-selfcheck-drift`（`data-drift-removed` / `data-drift-added`），逐条 `.plugin-selfcheck-drift-item[data-code][data-kind][data-entry-id]`，减少时出现 `#plugin-selfcheck-accept`（`aria-label="以此为新基线"`）。启动自检 / 手动自检在通过但有减少时 toast「插件入口自检：相比上次通过少了 N 项（…）（详见 偏好设置 → 插件自检）」并 `warnLog`。复制诊断的文本在 `formatPluginSelfCheck` 末尾追加 `基线：v… · 时间，相比少了 N 项，新增 M 项` 与逐条警告行。

**约束**：不要把基线差异并入 `issues` 或 `ok`——否则启动 toast 会变成常驻告警，且用户无意的变更（停用插件）会被当成故障；`parsePluginBaseline` 必须对坏数据返回 `null` 而不是抛错，坏基线在下次通过时会被重建。

### 7.6 基线差异的入口级定位（v2.9.57 起）

7.5 的基线只存入口键，少了 `menuItem`/`command` 时不知道归属。本节补上**归属映射 + 一键定位**：

- **归属映射**：`collectEntryOwners(input)` 生成 `入口键 → 插件 id`（按 key 排序）：`plugin`/`menuPlugin` 为自身 id，`menuItem` 取 `item.plugin`（无归属为空串），`command` 取启用中插件前缀。`makePluginBaseline` 把它写进基线的 `owners` 字段；`parsePluginBaseline` 宽容解析（旧基线缺 `owners` 给 `{}`，非对象/非字符串值丢弃）。
- **差异条目**：`diffEntrySnapshot(base, current, owners)` 给每个 `{key,kind,id}` 附 `owner`。`baselineDriftIssues` 的 `pluginId` 优先取 `entry.owner`（`plugin`/`menuPlugin` 无 owner 时回退 `entry.id`），`itemId` 仍只给 `menuItem`——报告中 `menuItem` 行形如 `…少了菜单项：m1（plugin=p1, item=m1）`。
- **界面**：`.plugin-selfcheck-drift-item` 带 `data-owner="<pluginId>"`，文案追加 `插件：<id>`；当归属插件**当前仍在 `listPlugins()`** 时渲染 `button.plugin-selfcheck-locate[data-selfcheck-locate="<pluginId>"][type=button][aria-label="定位到插件 <id> 的设置卡片"]`，点击调用 `locatePluginCard(id)`：在 `#settings-plugins` 找 `.plugin-settings[data-plugin-id=…]`（用 `CSS.escape`），`scrollIntoView({block:'center'})` 并加 `plugin-card-focus` 类，2.2s 后自动移除；卡片缺失 toast「未找到插件“id”的设置卡片」。插件已卸载时不渲染定位按钮。

### 7.7 插件入口健康度摘要（v2.9.58 起）

7.3 ~ 7.6 的信息分布在诊断区多段里。本节在 `#plugin-selfcheck` 头部下方加一条摘要（`.plugin-selfcheck-health`），作为用户确认「现在健康吗」的单一入口：

- **纯函数**：`summarizePluginHealth(result)` → `{state, ok, badge, issues, errors, warnings, removed, added, lastPassAt, lastPassVersion, lastPassText}`。`state` 三态：`issues`（静态问题，优先）> `drift`（静态通过但有基线减少）> `ok`；`badge` 分别为 `发现 N 个问题` / `通过 · 基线少 N 项` / `通过`；`errors/warnings` 按 `severity !== 'warning'` 划分；`lastPassText` 取 `res.baselineVersion/At`，回退 `drift.baselineVersion/At`，都无则为「尚无通过记录」。
- **结果字段**：`runPluginSelfCheck` 写回生效基线元信息 `res.baselineVersion` / `res.baselineAt`（自动刷新或强制接受取新基线，否则取旧基线；不通过且无旧基线为空串）。
- **DOM 契约**：`.plugin-selfcheck-health[role=group][aria-label="插件入口健康度"]`，带 `data-plugin-health-state`（`ok|drift|issues`）与 `data-health-issues` / `data-health-removed` / `data-health-added`；chip 为 `[data-health-kpi="state|issues|removed|lastpass"]`，状态 chip 带 `ok|warn|bad` 类；`#plugin-selfcheck-health-copy`（`type=button`，`aria-label="复制健康度摘要"`）复制短摘要并 toast「已复制健康度摘要」。
- **短摘要**：`formatPluginHealthSummary(result, meta)` 固定 4 行（`插件入口健康度：…` / `当前问题：N（错误 a / 警告 b）` / `基线差异：少了 N 项，新增 M 项` / `最近一次通过：…`），有 `meta.at` 时追加 `生成时间：…`。完整报告仍由 `#plugin-selfcheck-copy` 的 `formatPluginSelfCheck` 提供。

### 7.8 命令面板顶部的健康度行（v2.9.59 起）

7.7 的健康度只在偏好设置里可见。本节把它接到命令面板顶部，让用户不打开设置也能看到插件入口状态：

- **只读预览**：`peekPluginSelfCheck()`（`self-check-runtime.js`）与 `runPluginSelfCheck` 同一套校验与基线对比，但**不写 localStorage、不刷新基线**。任何只想展示状态的调用方都应走它——用 `runPluginSelfCheck` 读一眼可能会更新基线。
- **DOM 契约**：`#cmdk-health[role=status][aria-live=polite][aria-label="插件入口健康度"]`，位于 `#cmdk-input` 与 `#cmdk-list` 之间。`openPalette()` 末尾调用 `renderPaletteHealth()`（`commands/search.js`）写入 `data-health-state`（`ok|drift|issues`）、`data-health-issues`、`data-health-removed`，盒子类名 `cmdk-health <state>`，文本 `插件入口：<summarizePluginHealth.badge>`。
- **查看按钮**：非 `ok` 时渲染 `button.cmdk-health-open[type=button][aria-label="打开插件入口自检"]`「查看」，点击关闭面板 → `openSettings()` → 把 `#plugin-selfcheck` 滚入视野；`ok` 时不渲染按钮。异常时整行 `hidden=true`，不影响命令面板。

### 7.9 状态栏常驻插件入口健康度圆点（v2.9.60 起）

7.8 把健康度放到命令面板，但不打开面板仍看不到。本节在状态栏常驻一枚圆点作为全局哨兵：

- **纯函数**：`formatPluginHealthTitle(result)` → `插件入口：<badge> · 最近通过 vX · 时间`；无通过记录时为 `插件入口：<badge> · 尚无通过记录`。
- **DOM 契约**：`#st-plugin-health[role=button][tabindex=0][aria-label="插件入口健康度"]`，位于状态栏 `.st-spacer` 之后、`#st-source` 之前；内部 `.st-health-dot` 圆点。`renderStatusPluginHealth(result)`（无参走 `peekPluginSelfCheck()` 只读预览）写入 `data-health-state`（`ok|drift|issues`）、`data-health-issues`、`data-health-removed`，类名 `st-btn st-plugin-health <state>`，`title` 与 `aria-label` 同为 `formatPluginHealthTitle`；`runPluginSelfCheck` 返回前自动调用刷新。
- **交互**：`commands.js` 绑定点击 / `Enter` / `Space`（`preventDefault`）→ `openSettings()` 并把 `#plugin-selfcheck` 滚入视野。`issues` 圆点带呼吸动画，`prefers-reduced-motion: reduce` 下停用。

### 7.10 健康度状态迁移闪烁与自检面板焦点（v2.9.61 起）

7.9 的圆点只显示当前态；本节让状态变化可见，并让点击后的键盘焦点真正落进自检面板：

- **纯函数**：`healthTransition(prev, next)` 接受原始结果或健康度摘要；无前值或 `state` 未变返回 `null`；否则返回 `{ from, to, direction, text }`，`direction` 为 `down`（变差）/ `up`（好转），`text` 形如 `插件入口健康度：通过 → 发现 1 个问题`。
- **迁移标记**：`renderStatusPluginHealth` 模块级记忆上一次摘要 `lastHealthSummary`，状态变化时写 `data-health-prev`（迁移前状态）与 `data-health-dir`（`up|down`），并给圆点加 `attn` 类 1.6s（`st-health-ring` 光环动画，变差红 / 恢复绿，`prefers-reduced-motion` 下不显示）；状态未变则清除两属性。返回值 `h.transition` 为迁移对象或 `null`。不额外弹 toast（各条自检路径已有提示）。
- **焦点契约**：`#plugin-selfcheck[tabindex="-1"]`（模板与 `renderPluginSelfCheck` 双写）；状态栏圆点点击 / `Enter` / `Space` → `openSettings()` → `scrollIntoView({block:'center'})` → `focus({preventScroll:true})`。`.plugin-selfcheck:focus` 去默认轮廓，`:focus-visible` 保留强调色描边。

### 7.11 AI 助手（自带 Key，v2.9.62 起）

接入 OpenAI 兼容的对话接口，**不内置任何 API Key、不需要自建后端**。纯函数在 `src/modules/ai/ai-core.js`（单测 `tests/unit/ai-core.test.js`），DOM / fetch / 编辑器集成在 `src/modules/ai/ai-runtime.js`。

- **服务商预设**：`AI_PROVIDERS` 只有 `id / label / baseUrl / model / note`，**没有任何密钥字段**；内置 `zhipu`（智谱 GLM 免费模型，默认）、`openai`（OpenAI 官方）、`openrouter`（含免费模型）、`custom`（任意 OpenAI 兼容 Base URL，如 Ollama `http://localhost:11434/v1`）。`normalizeAiConfig` 在 baseUrl / model 留空时回退到预设建议值，未知 provider 归 `custom`。
- **Key 存储**：只来自用户在设置里的输入。勾选「记住 Key」时存 `localStorage['me-ai-key']`，取消勾选只放内存（刷新即失效）；`me-ai-key` 不进 `me-settings`、不进备份。设置面板显示 `maskAiKey` 脱敏后的前 3 后 4 位，「清除已存 Key」立即删除存储并刷新提示。
- **请求契约**：`buildAiRequest({baseUrl, model, apiKey, messages, stream, maxTokens})` → `POST <baseUrl>/chat/completions`（已带 `/chat/completions` 原样使用），头 `Authorization: Bearer <用户 Key>`、`Content-Type: application/json`，体 `{model, messages, stream}`（测试连接时 `stream:false, max_tokens:8`）。缺 Key / Base URL 抛带 `code` 的错误，不发起请求。
- **流式解析**：`parseSseBuffer(buffer, {final})` 增量解析 `data:` 块，产出 `{delta}` / `{done}` / `{error}` 事件；`extractAiContent` 兼容非流式 JSON；`describeAiHttpError` 把 401/403、402、404、429、5xx 翻成中文提示；网络错误统一提示检查网络 / Base URL / CORS。
- **设置面板 DOM 契约**：`#settings-ai[role=group][aria-label="AI 助手设置"]`，含 `#set-ai-provider`（change 时自动填充对应预设 Base URL 与模型）、`#set-ai-base[type=url]`、`#set-ai-model[type=text]`、`#set-ai-key[type=password][autocomplete=off]`（留空表示不修改已存 Key）、`#set-ai-remember`、`#set-ai-test`（测试连接，结果写入 `#set-ai-hint` 并 toast）、`#set-ai-clear`、`#set-ai-hint`。`openSettings()` 调 `renderAiSettings()`；`commitSettings()` 把 `ai:{provider,baseUrl,model}` 写回 `State.settings.ai` 并调 `commitAiSettingsForm()` 落 Key。
- **动作与入口**：6 个命令 `aiPolish / aiRewrite / aiTranslate / aiSummarize / aiContinue / aiCustom` 注册在 `commands.js`，归属顶部菜单「格式 › AI 助手」；`SEL_TOOLBAR` 增加 `['aiPolish','AI']` 按钮，`CTX` 在 link/image 之后增加 `aiPolish`；命令面板自动可搜。
- **取文与写回**：`runAiAction(actionId)` 依次检查 Key → Base URL / 模型 → 取文：源码模式取 `sourceArea` 选区；渲染模式取同一文本块内选区（`getCaret` 的源码偏移）；无选区时回退到光标所在**纯段落**（列表/标题/引用/代码/表格会提示先选中，避免误改前缀）。「替换选区」按原偏移 `rerenderBlock` 写回（源码模式 `setRangeText`），「插入下方」按空行拆段 `buildTextBlock` 插到原块之后；两条路径都走 `markDirty() → saveDraft() → commitHistory('struct')`。
- **结果弹窗 DOM 契约**：`#ai-modal[role=dialog][aria-modal=true][aria-label="AI 助手"]`，含 `#ai-modal-title`、`#ai-modal-model`、`#ai-target-preview`、`#ai-instruction-row[hidden]`（仅 `custom` 显示）+ `#ai-instruction` + `#ai-generate`、`#ai-output[tabindex=0][aria-label="AI 生成结果"]`、`#ai-status[role=status][aria-live=polite]`（`data-tone=busy|ok|warn|bad`），底部按钮 `#ai-stop` / `#ai-copy` / `#ai-insert` / `#ai-replace` / `#ai-discard`（无内容时复制/插入/替换 `disabled`）。流式输出期间只有「停止生成」可用；`Esc` 关闭并 abort。结果永远先预览、由用户点「替换选区」或「插入下方」才写入，绝不自动覆盖原文。
- **结果视图（v2.9.63 起）**：弹窗内 `.ai-view-switch[role=group][aria-label="AI 结果视图"]` 提供「结果」`#ai-view-text` 与「对比原文」`#ai-view-diff` 两个切换按钮（`aria-pressed` 反映当前视图，无结果时对比按钮 `disabled`）。对比视图 `#ai-diff` 左右两栏 `#ai-diff-left` / `#ai-diff-right` 显示词级差异（`diffTokens`）：原文侧被删的字用 `<del>`、结果侧新增的字用 `<ins>`，两栏均用 `textContent` 赋值，绝不拼 HTML。`#ai-diff-stats[aria-live=polite]` 显示「相似度 N% · 新增 x · 删除 y」。每次打开弹窗重置为结果视图，流式生成中对比按钮禁用。

### 7.12 移动端弹窗滚动（v2.9.64 起）

设置弹窗在手机端内容超过一屏，旧版无内部滚动导致底部字段与保存按钮不可达。本版不改 DOM 结构和菜单，只调整 `src/styles.css`：

- **全局遮罩**：`.modal-mask` 增加 `overflow-y:auto`、`overscroll-behavior:contain` 与底部留白，桌面端矮窗口下长弹窗可整页滚动兜底。
- **手机端（`max-width:820px`）**：`.modal` 限高 `calc(100dvh - 12vh)`（回退 `100vh`）并改为 flex 列；`.modal-head` / `.ai-modal-meta` / `.modal-foot` 固定不压缩，`.modal-body` 承担内部滚动（`flex:1 1 auto; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; overscroll-behavior:contain`）；`.modal-foot` 允许换行；遮罩底部避开 `safe-area-inset-bottom`。
- **矮视口横屏（`max-height:520px`）**：同样套用限高 + 头尾固定 + 内容区内部滚动 + 按钮换行，上下留白 12px，保证 844×390 等横屏下设置仍可滚动到底并点到保存。
- **回归契约**：`tests/mobile.test.html` 断言竖屏与横屏下弹窗整体在视口内、内容区 `overflowY` 为 `auto/scroll` 且可滚动到底、滚动时头尾保持可见、`#set-ai-key` 滚入可见区、`#settings-ok` 在视口内、`[data-close]` 可关闭。

