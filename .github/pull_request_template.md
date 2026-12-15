## 变更说明

<!-- 一句话说清改了什么、为什么改；关联 issue 用 #编号 -->

## 自检

- [ ] `npm run version:check`、`check:bundles`、`check:undef`、`check:menus` 全部通过
- [ ] 本地跑过 `npm run test:user-journey` + `npm run audit:user-journey`（断言质量门槛未破）
- [ ] 升了版本号，并补了 `docs/release-notes/vX.Y.Z.md`

## 菜单变更（改 `src/modules/commands/menus.js` 时必填）

先读 [`docs/menu-information-architecture.md`](../docs/menu-information-architecture.md) 第 2 节判定归属、第 6 节逐条评审。

- [ ] 已跑 `npm run check:menus`，本 PR **附带 `docs/menu-density-baseline.json` 的 diff**（`menus` 数量 + `leaves` 叶级名单 + `surfaces` 右键菜单/选区浮动工具栏名单；新增/移除/移动/顺序调整/排列调整逐条对应 PR 说明）
- [ ] 新增/移动的命令写明了「单一归属」理由（为什么属于这个菜单、为什么不在别的菜单）
- [ ] 单个菜单可点项仍 ≤ 12；子菜单只有一层，且内部没有 `'-'`
- [ ] 已同步 `docs/menu-information-architecture.md` 第 4 节「当前清单」表（门禁会校验，未同步会红）
- [ ] 若改了右键菜单 `CTX` 或选区浮动工具栏 `SEL_TOOLBAR`：命令都已在叶级名单有归属、数量未超上限（右键 ≤ 16、浮动工具栏 ≤ 10），并符合文档第 7 节

基线 diff：

```diff
<!-- 贴 git diff docs/menu-density-baseline.json -->
```

## 窄屏菜单样式（改 `.menu-dropdown` 时必填）

- [ ] 保留了 `max-height:88vh` 兜底行，`dvh` 收口行紧随其后
- [ ] 在 390×844 视口确认过七个菜单 `scrollHeight <= clientHeight`