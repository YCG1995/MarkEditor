/* P1-C 多关键词搜索入口：把搜索命令绑定收口到独立 feature，避免 p1c 直接依赖命令实现。 */
import { bindFileSearchMulti } from '../commands/search.js';

export { bindFileSearchMulti };
export function bootstrapFileSearch() {
  bindFileSearchMulti();
}
