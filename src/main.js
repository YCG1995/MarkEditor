// ============================================================
// 模块化入口：按依赖层次导入各 ES module。
// 静态依赖图已收敛为 44 个模块、0 个循环；事件总线负责低层→高层的通知。
// 顶层副作用已收敛到各模块的 bootstrap_*，先统一执行 bootstrap（此时所有绑定就绪），
// 再构建 window.ME 命名空间，保证 ME 快照到的是 bootstrap 之后的最终值。
// ============================================================
import * as core from './modules/core.js';
import * as lineType from './modules/line-type.js';
import * as inlineRender from './modules/inline-render.js';
import * as tex from './modules/tex.js';
import * as highlight from './modules/highlight.js';
import * as blocks from './modules/blocks.js';
import * as parser from './modules/parser.js';
import * as history from './modules/history.js';
import * as serialize from './modules/serialize.js';
import * as caret from './modules/caret.js';
import * as input from './modules/input.js';
import * as features from './modules/features.js';
import * as table from './modules/table.js';
import * as paste from './modules/paste.js';
import * as commands from './modules/commands.js';
import * as io from './modules/io.js';
import * as docx from './modules/docx.js';
import * as fold from './modules/fold.js';
import * as mobile from './modules/mobile.js';
import * as appInit from './modules/app-init.js';
import * as tabs from './modules/tabs.js';
import * as backup from './modules/backup.js';
import * as pwa from './modules/pwa.js';
import * as workspaceSnapshot from './modules/workspace-snapshot.js';
import * as trash from './modules/io/trash.js';
import * as trashUi from './modules/commands/trash-ui.js';
import * as recovery from './modules/recovery.js';
import * as p0 from './modules/p0.js';
import * as p1 from './modules/p1.js';
import * as p1b from './modules/p1b.js';
import * as p1c from './modules/p1c.js';
import * as p1d from './modules/p1d.js';
import * as p1dUtils from './modules/p1d-utils.js';
import * as p1e from './modules/p1e.js';
import * as p1eUtils from './modules/p1e-utils.js';
import * as p1g from './modules/p1g.js';
import * as p1h from './modules/p1h.js';
import * as plugins from './modules/plugins/index.js';import * as aiCore from './modules/ai/ai-core.js';
import * as aiRuntime from './modules/ai/ai-runtime.js';

import * as components from './modules/components/index.js';
import * as searchQuery from './modules/search-query.js';
import { ME_API, ME_PUBLIC, ME_TEST, ME_DEBUG } from './modules/public-api.js';
// 注入 persistedMd 的实现：core 不再直接依赖 serialize / image-codec。
import './modules/persisted.js';

import { bootstrap_core } from './modules/core.js';
import { bootstrap_serialize } from './modules/serialize.js';
import { bootstrap_paste } from './modules/paste.js';
import { bootstrap_table } from './modules/table.js';
import { bootstrap_features } from './modules/features.js';
import { bootstrap_input } from './modules/input.js';
import { bootstrap_commands } from './modules/commands.js';
import { bootstrapP0 } from './modules/p0.js';
import { bootstrapP1 } from './modules/p1.js';
import { bootstrapP1B } from './modules/p1b.js';
import { bootstrapP1C } from './modules/p1c.js';
import { bootstrapP1D } from './modules/p1d.js';
import { bootstrapP1E } from './modules/p1e.js';
import { bootstrapP1G } from './modules/p1g.js';
import { bootstrapP1H } from './modules/p1h.js';
import { bootstrap_io } from './modules/app-init.js';
import { bootstrapTabs } from './modules/tabs.js';
import { bootstrap_fold } from './modules/fold.js';
import { bootstrap_mobile } from './modules/mobile.js';
import { bootstrapPwa } from './modules/pwa.js';
import { bootstrapPluginSelfCheck } from './modules/plugins/self-check-runtime.js';

// 内置组件先注册围栏语言，parser 在首次解析时即可识别 markmap / wavedrom。
components.installBuiltinComponents();

// 启动：基础设置 → 观察器/事件绑定 → 命令注册 → 最后 init()（io 模块内含真正启动）
bootstrap_core();
bootstrap_serialize();
bootstrap_paste();
bootstrap_table();
bootstrap_features();
bootstrap_input();
bootstrap_commands();
bootstrapP0();
bootstrapP1();
bootstrapP1B();
bootstrapP1C();
bootstrapP1D();
bootstrapP1E();
bootstrapP1G();
bootstrapP1H();
bootstrapPluginSelfCheck();
aiRuntime.bindAiUi();
bootstrap_io();
bootstrapTabs();
bootstrap_fold();
bootstrap_mobile();
bootstrapPwa();

// bootstrap 完成后再聚合命名空间：供浏览器控制台调试与 E2E 测试访问，避免向全局散落数百个符号。
const NS = [core, lineType, inlineRender, tex, highlight, blocks, parser, history,
  serialize, caret, input, features, table, paste, commands, io, docx, fold, mobile, appInit, tabs, backup, pwa,
  workspaceSnapshot, trash, trashUi, recovery, p0, p1, p1b, p1c, p1d, p1dUtils, p1e, p1eUtils, p1g, p1h, plugins, searchQuery, aiCore, aiRuntime];
const API = new Set(ME_API);
const PUBLIC = new Set(ME_PUBLIC), TEST = new Set(ME_TEST), DEBUG = new Set(ME_DEBUG);
const ME = {}, ME_TEST_NS = {}, ME_DEBUG_NS = {};
for (const ns of NS) {
  for (const k of Object.keys(ns)) {
    if (!API.has(k)) {
      console.warn('[MarkEditor] 未登记的 export：', k);
      continue;
    }
    const target = PUBLIC.has(k) ? ME : TEST.has(k) ? ME_TEST_NS : DEBUG.has(k) ? ME_DEBUG_NS : null;
    if (!target) {
      console.warn('[MarkEditor] 未分层的 export：', k);
      continue;
    }
    if (k in target) console.warn('[MarkEditor] 跨模块重名 export：', k);
    target[k] = ns[k];
  }
}
globalThis.ME = ME;
globalThis.ME_TEST = ME_TEST_NS;
globalThis.ME_DEBUG = ME_DEBUG_NS;
