/* P1-C：围栏增强、Mermaid 图表增强与多关键词搜索入口。
   本文件保留原公开导出与启动顺序，分别委托 code-fence / diagram / file-search。 */
import { editorHost } from './core.js';
import { on } from './events.js';
import { formatCode, clampDiagramZoom } from './p1c-utils.js';
import { decorateCodeFences, bindCodeEvents, formatCodeBlock } from './features/code-fence.js';
import { decorateDiagrams, bindDiagramEvents, closeDiagramFullscreen } from './features/diagram.js';
import { bindFileSearchMulti } from './features/file-search.js';

export { formatCode, clampDiagramZoom };
export { formatCodeBlock };

export function decorateP1C(root = editorHost) {
  if (!root || !root.querySelectorAll) return;
  decorateCodeFences(root);
  decorateDiagrams(root);
}

let decorateFrame = 0;
function scheduleDecorate() {
  if (decorateFrame) return;
  decorateFrame = requestAnimationFrame(() => {
    decorateFrame = 0;
    decorateP1C();
  });
}

export function bootstrapP1C() {
  bindCodeEvents();
  bindDiagramEvents();
  bindFileSearchMulti();
  // 标签切换会换入新的 #editor；全屏块可能已脱离文档，必须解除 body 滚动锁。
  on('load:after-structure', () => {
    closeDiagramFullscreen();
    decorateP1C();
  });
  decorateP1C();
  const observer = new MutationObserver((records) => {
    let relevant = false;
    for (const record of records) {
      for (const node of record.addedNodes || []) {
        if (node.nodeType !== 1) continue;
        if (node.matches && (node.matches('.codeblock,.mermaid-block') || node.querySelector('.codeblock,.mermaid-block'))) {
          relevant = true;
          break;
        }
      }
      if (relevant) break;
    }
    if (relevant) scheduleDecorate();
  });
  observer.observe(editorHost, { childList: true, subtree: true });
}
