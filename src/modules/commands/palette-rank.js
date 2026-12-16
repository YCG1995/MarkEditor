/* 命令面板排序的纯函数层：不依赖 DOM，便于单元测试。
   空查询：最近使用（最多 5 个）置顶，其余保持注册顺序；
   有查询：完全匹配 > 标题前缀 > 标题包含 > 快捷键包含；同档最近优先，再按注册顺序。 */
export const PALETTE_RECENT_KEY = 'me-palette-recent';
export const PALETTE_RECENT_MAX = 5;

export function parsePaletteRecent(raw) {
  let arr;
  try { arr = JSON.parse(raw || '[]'); } catch (e) { return []; }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const id of arr) {
    if (typeof id !== 'string' || !id || out.includes(id)) continue;
    out.push(id);
    if (out.length >= 50) break;
  }
  return out;
}

export function touchPaletteRecent(list, id, max = PALETTE_RECENT_MAX) {
  if (typeof id !== 'string' || !id) return (Array.isArray(list) ? list : []).slice(0, max);
  const prev = Array.isArray(list) ? list : [];
  return [id, ...prev.filter(x => typeof x === 'string' && x && x !== id)].slice(0, max);
}

export function paletteMatchScore(cmd, q, hotShown) {
  if (!q) return 0;
  const title = String(cmd && cmd.title || '').toLowerCase();
  if (title === q) return 0;
  if (title.startsWith(q)) return 1;
  if (title.includes(q)) return 2;
  const rawHot = String(cmd && cmd.hot || '').toLowerCase();
  const shownHot = String(hotShown || '').toLowerCase();
  if (rawHot.includes(q) || shownHot.includes(q)) return 3;
  return -1;
}

export function rankPaletteCommands(cmds, query, recentIds, hotLabelFn) {
  const q = String(query == null ? '' : query).trim().toLowerCase();
  const recent = Array.isArray(recentIds) ? recentIds : [];
  const rows = [];
  (Array.isArray(cmds) ? cmds : []).forEach((cmd, order) => {
    if (!cmd || cmd.palette === false) return;
    const shown = typeof hotLabelFn === 'function' && cmd.hot ? hotLabelFn(cmd.hot) : '';
    const score = paletteMatchScore(cmd, q, shown);
    if (score < 0) return;
    rows.push({ cmd, score, recent: recent.indexOf(cmd.id), order });
  });
  rows.sort((a, b) => {
    if (q && a.score !== b.score) return a.score - b.score;
    if (a.recent >= 0 || b.recent >= 0) {
      if (a.recent >= 0 && b.recent >= 0) return a.recent - b.recent;
      return a.recent >= 0 ? -1 : 1;
    }
    return a.order - b.order;
  });
  return rows.map(r => ({ cmd: r.cmd, recent: r.recent >= 0, score: r.score }));
}
