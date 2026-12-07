# MarkEditor 插件宿主 API

v2.6.0 起，MarkEditor 提供轻量插件宿主：插件通过 manifest 注册命令、右键菜单、围栏渲染器和设置项，宿主负责启用/停用、清理、权限检查和错误隔离。

## 注册插件

```js
ME.registerPlugin({
  id: 'hello-plugin',
  name: 'Hello 插件',
  version: '1.0.0',
  description: '示例插件',
  permissions: ['commands', 'menus', 'settings'],
  settings: [
    { key: 'prefix', type: 'text', label: '前缀', default: 'Hello' },
  ],
  menus: [
    { id: 'hello-menu', label: '插入问候', contexts: ['editor'], command: 'hello-plugin.hello' },
  ],
  activate(api) {
    api.commands.register('hello', '插入问候', '', () => {
      api.ui.toast(api.settings.get().prefix);
    });
  },
});
```

- `id` 只能包含字母、数字、点、下划线和短横线，同时作为命令命名空间。
- `menus` 会由宿主自动注册，卸载时整组清理。
- `activate(api)` 在启用时调用；`deactivate(api)` 在停用前调用；`api.onCleanup(fn)` 注册额外的清理函数。
- 插件默认启用；`State.settings.plugins[id].enabled` 持久化启用状态。

## 权限

`permissions` 不填时默认授予 `commands`、`menus`、`fence`、`settings`、`storage`。显式传入时只授予列出的能力：

| 权限 | 能力 |
| --- | --- |
| `commands` | `api.commands.register` / `unregister` |
| `menus` | `api.menus.register` / `unregister` |
| `fence` | `api.fence.register` |
| `settings` | `api.settings.get` / `set` |
| `storage` | `api.storage.get` / `set` / `remove` |

插件 API 不暴露 `fs`、`require`、`process` 或编辑器内部对象；第三方插件不能直接读写本地文件。需要文件能力时应通过宿主后续提供的 File System Access API 授权接口，而不是绕过宿主。

## 围栏渲染器

注册语言后，```` ```demo ```` 会生成 `.fence-block`，并把内容交给渲染器：

```js
activate(api) {
  api.fence.register('demo', (code, block, ctx) => {
    ctx.output.innerHTML = '<pre>' + code + '</pre>';
    return '';
  }, { title: 'Demo' });
}
```

渲染器可以同步返回 HTML 字符串，也可以返回 Promise；抛出异常时宿主保留源码回退，不影响其他块。

## 设置 schema

```js
settings: [
  { key: 'mode', type: 'select', label: '模式', options: ['a', 'b'], default: 'a' },
  { key: 'count', type: 'number', label: '数量', default: 2, min: 1, max: 10 },
  { key: 'enabled', type: 'boolean', label: '启用', default: true },
  { key: 'color', type: 'color', label: '颜色', default: '#d93025' },
]
```

设置项会渲染到“偏好与导出设置 → 插件”区域；`api.settings.get()` 返回当前值，`api.settings.set(patch)` 合并写入。数字自动夹在 `min` / `max`，select 只接受 `options` 中的值。

## 生命周期与错误隔离

- `ME.setPluginEnabled(id, false)` 停用并清理命令、菜单、围栏渲染器。
- `ME.unregisterPlugin(id)` 停用并删除插件设置。
- `activate` 抛错或权限不足时，插件标记为 `error`，不会中断编辑器启动。
- 命令和菜单回调异常由宿主捕获并提示，不会把异常抛到编辑器事件循环。
- 宿主目前是进程内轻量隔离，不是 iframe/Worker 沙箱；第三方插件仍应只通过公开 API 操作编辑器。

## 内置围栏组件

v2.7.0 起内置 markmap / wavedrom，v2.8.0 增加 chart / function_plot，v2.9.0 起四个组件共用操作栏，v2.9.1 起全屏支持缩放与拖动，v2.9.2 修复点击画布误退出；v2.9.3 Mermaid 接入共享 SVG 导出并支持真全屏；v2.9.4 Mermaid 操作栏手机端单行，重试仅在降级时显示；v2.9.5 Mermaid 全屏支持滚轮/双指/键盘缩放与拖动，缩放按真实像素放大；v2.9.6 导出 SVG 剥离当前缩放样式，保留原始 viewBox 尺寸；启动时注册到同一个 fence registry：

- 全屏内支持滚轮 / 双指缩放，范围 50%–400%；放大后可拖动查看。
- 双击画布、点击缩放条中间的百分比或按 `0` 复位；`+` / `-` 调整，`Esc` 退出全屏。

### markmap

````markdown
```markmap
# 中心主题
## 分支 A
- 子项 1
- 子项 2
## 分支 B
```
````

- 标题 `#` 层级决定父子关系，列表缩进决定列表层级。
- 输出 SVG 思维导图，宽度超出正文时在围栏块内横向滚动，不撑破画布。
- 支持明暗主题；不加载 markmap 第三方运行时，属于常用语法子集。

### wavedrom

````markdown
```wavedrom
{
  "signal": [
    { "name": "clk", "wave": "p..." },
    { "name": "data", "wave": "x=x=", "data": ["A0", "A1"] }
  ]
}
```
````

- 支持 `signal[].name`、`wave`、`data`，以及 `head.text` / `foot.text`。
- 波形字符支持 `0/1`、`p/n` 时钟、`.` 保持、`x` 未知、`z` 高阻、`=` 数据总线、`2`–`9` 数字状态。
- 不支持 Wavedrom 完整 DSL 的 `period` / `phase` / 复杂 config；需要完整能力时可由第三方插件注册同名以外的语言，或在插件中自行实现。

### chart

````markdown
```chart
{
  "type": "bar",
  "data": {
    "labels": ["Q1", "Q2", "Q3", "Q4"],
    "datasets": [
      { "label": "营收", "data": [12, 19, 15, 25], "backgroundColor": "#0969da" },
      { "label": "成本", "data": [8, 11, 10, 14], "backgroundColor": "#1a7f37" }
    ]
  },
  "options": {
    "plugins": { "title": { "display": true, "text": "季度对比" } }
  }
}
```
````

- `type` 支持 `bar`、`line`、`pie`、`doughnut`，默认 `bar`。
- `data.labels` 与 `data.datasets[].data` 为必需字段；数据允许 `null` 表示缺口，bar 支持负值。
- `backgroundColor` 可以是字符串或按标签/扇区取色的数组；`borderColor` 用于折线颜色。
- 支持 `options.plugins.title.text`、`options.plugins.legend.display`、`options.scales.y.beginAtZero`、`options.width` / `options.height`。
- 饼图只使用第一个数据集，且数据不能为负；所有数据之和必须大于 0。
- 不加载 Chart.js，属于常用配置子集；不支持动画、tooltip 交互、堆叠、时间轴和自定义插件。

### function_plot

````markdown
```function_plot
{
  "title": "函数曲线",
  "xAxis": { "domain": [-6, 6], "label": "x" },
  "yAxis": { "label": "y" },
  "data": [
    { "fn": "sin(x)", "label": "sin(x)", "color": "#0969da" },
    { "fn": "x^2/8-2", "label": "x^2/8-2", "color": "#cf222e" }
  ]
}
```
````

- `data[].fn` 支持 `+ - * / ^`、括号、一元正负、隐式乘法（`2x`、`(x+1)(x-1)`）、常量 `pi` / `π` / `e` / `tau`。
- 函数支持 `sin`、`cos`、`tan`、`asin`、`acos`、`atan`、`atan2`、`sqrt`、`abs`、`log`（自然对数）、`ln`、`log10`、`exp`、`floor`、`ceil`、`round`、`sign`、`pow`、`min`、`max`。
- `xAxis.domain` 默认 `[-5, 5]`；`yAxis.domain` 省略时按采样值自动取 2%–98% 分位并留边距。
- `samples` 默认 400，范围 50–2000；`grid: false` 可关闭网格；`width` / `height` 可调。
- 表达式由内置 tokenizer/parser 解释，不使用 `eval` / `new Function`；无定义点（如 `sqrt(-1)`、除零）会断开曲线。
- 不支持参数方程、极坐标、隐函数、交互缩放和函数图动画。

四个组件不依赖网络，也不占用插件 id；第三方插件仍可通过 `ME.registerFenceRenderer(lang, render)` 注册自己的语言。内置组件的实现位于 `src/modules/components/`。

### 通用操作栏

每个围栏渲染块右上角都有四个操作：

- `编辑`：切换到源码编辑，`Shift+Enter` 完成，`Esc` 取消。
- `全屏`：把组件放大到视口内查看，再点一次或按 `Esc` 退出。
- `导出 SVG`：把当前渲染结果导出为独立 SVG 文件；没有 SVG 输出时给出提示。
- `复制`：复制当前代码块源码，便于粘贴到其他文档或再次编辑。
