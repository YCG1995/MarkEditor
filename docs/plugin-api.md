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

v2.7.0 起，编辑器内置两个通用围栏渲染器，启动时注册到同一个 fence registry：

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

两个组件不依赖网络，也不占用插件 id；第三方插件仍可通过 `ME.registerFenceRenderer(lang, render)` 注册自己的语言。内置组件的实现位于 `src/modules/components/`。
