/* ============================================================
   core 门面 — 保持原有导出名、实时绑定与导入路径不变。
   子模块位于 src/modules/core/，本文件仅负责聚合与启动入口。
   ============================================================ */
import { loadSettings, applyAppearance } from './core/settings.js';
export * from './core/index.js';

/* 顶层副作用集中在此，由 main.js 在所有模块就绪后调用，规避循环依赖初始化时序问题 */
export function bootstrap_core() {
  loadSettings();
  applyAppearance();
}