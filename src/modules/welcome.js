/* 欢迎文档独立成模块：内容归内容，io.js 只负责加载时机与草稿迁移。 */
export const WELCOME_REV='2026-11-28';

export function isWelcomeMarkdown(md){
  const s=String(md==null?'':md).trimStart();
  return /^# 欢迎使用 MarkEditor(?:\s|$)/.test(s)&&s.includes('完全离线');
}

export const WELCOME=`# 欢迎使用 MarkEditor

> **完全离线 · 单文件 · 零依赖**  
> 打开就能写，所有内容只留在你的电脑里。按 \`Ctrl+/\` 随时查看 Markdown 源码。

## 30 秒上手

1. 点击下方任意文字直接输入，Markdown 会即时渲染。
2. 用 **Ctrl+B** 加粗、**Ctrl+K** 插入链接、**Ctrl+Shift+K** 插入代码块。
3. 按 **Ctrl+S** 保存为 \`.md\`，或从「文件」菜单导出 HTML / Word。

## 常用快捷键

| 操作 | 快捷键 |
| :--- | :--- |
| 加粗 / 斜体 | \`Ctrl+B\` / \`Ctrl+I\` |
| 插入链接 | \`Ctrl+K\` |
| 代码块 | \`Ctrl+Shift+K\` |
| 公式块 | \`Ctrl+Shift+M\` |
| 命令面板 | \`Ctrl+Shift+P\` |
| 查找 / 替换 | \`Ctrl+F\` / \`Ctrl+H\` |
| 源码模式 | \`Ctrl+/\` |
| 保存 | \`Ctrl+S\` |

## 试试表格

点击单元格即可编辑；从单元格内部按住鼠标拖动，可以框选矩形区域，按 \`Ctrl+C\` 复制，直接粘贴到 Excel 或 WPS 会自动分列。

| 水果 | 数量 | 备注 |
| :--- | :---: | :--- |
| 苹果 | 3 | 拖动选中我 |
| 香蕉 | 5 | 再按 Ctrl+C |

## 还可以这样写

- **任务清单**：在行首输入 \`- [ ]\`，点击方框切换完成状态
- **高亮与公式**：==重点==、行内 $E=mc^2$、块级公式用 \`$$...$$\` 包裹
- **专注写作**：F8 专注模式，F9 打字机模式
- **导出分享**：HTML、可编辑 HTML、Word

- [ ] 把这一行改成你的第一个待办
- [x] 点击方框可以勾选完成

## 需要更多帮助

按 \`Ctrl+Shift+P\` 打开命令面板，搜索任意功能；或从「帮助」菜单重新打开本页。

---

**现在，开始写吧。** 按 \`Ctrl+N\` 新建文档，或直接修改这段欢迎文字。`;
