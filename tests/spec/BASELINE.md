# Spec 基线报告

日期：2026-11-27

## 最终结果（Phase 3/4）

```text
PASS 1324/1324

CommonMark 652/652
GFM         672/672
```

- 渲染路径：`parseMarkdown(md,{fragment:true,gfm:...})` → AST 投影 → `buildExportBody()`。
- GFM 的 `Autolinks` 基础章节与扩展章节按 spec 的 `section` 元数据区分，解决同一文件内“裸 URL 是否自动链接”的冲突。
- 交互编辑默认也走 AST；spec 仍用 `fragment:true` 避免文末占位段落影响期望 HTML。

## 基准

- CommonMark 0.31.2：652 个官方示例（`tests/spec/commonmark-spec.json`）
- GFM 0.29：672 个官方示例（`tests/spec/gfm-spec.json`）
- 测试入口：`tests/spec/spec.test.html`
- 运行命令：`npm run test:spec`

## 基线结果

```text
FAIL 340/1324

CommonMark 164/652
GFM         176/672
```

## 主要缺口（按规范章节）

| 章节 | 通过/总数 |
|---|---:|
| Block quotes | 0/25 |
| HTML blocks | 0/44 |
| Indented code blocks | 0/12 |
| List items | 3/48 |
| Lists | 3/26 |
| Links | 16/90 |
| Soft line breaks | 0/2 |
| Hard line breaks | 2/15 |
| Code spans | 9/22 |
| Entity and numeric character references | 3/17 |
| Fenced code blocks | 6/29 |
| Setext headings | 8/27 |
| ATX headings | 10/18 |
| Tables (GFM) | 3/8 |
| Task list items (GFM) | 0/2 |

## 说明

当前基线跑在旧引擎的 `buildExportBody()` 上，测试页已经做了两件事：

1. 去掉编辑器专用包装（`.block-content`、`.heading-fold` 等）。
2. 统一自闭合标签和实体序列化差异。

因此这个数字用于**相对进度**，不是最终规范一致性分数。部分失败还包含导出层的假阴性，例如代码块末尾换行、行内暂存占位符；这些会在 Phase 2–5 换成 AST 渲染后自然消除。

## 下一阶段

Phase 1 先修 P0：引用定义预扫描、链接 title、平衡括号/尖括号目标、shortcut reference、缩进代码块。
