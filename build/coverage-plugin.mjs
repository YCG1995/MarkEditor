// 覆盖率构建插件：仅用于 build:coverage，不参与生产构建。
// 在 esbuild onLoad 阶段对 src 下的每个模块注入 Istanbul 计数器，
// 这样 bundle 在浏览器里执行后可以通过 window.__coverage__ 读取原始模块覆盖。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createInstrumenter } from 'istanbul-lib-instrument';

export function coveragePlugin(srcRoot) {
  const instrumenter = createInstrumenter({
    esModules: true,
    compact: false,
    preserveComments: true,
    produceSourceMap: false,
    coverageVariable: '__coverage__',
  });

  return {
    name: 'markeditor-coverage',
    setup(build) {
      build.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, (args) => {
        const rel = path.relative(srcRoot, args.path).replace(/\\/g, '/');
        if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
        const source = readFileSync(args.path, 'utf8');
        return {
          contents: instrumenter.instrumentSync(source, `src/${rel}`),
          loader: 'js',
        };
      });
    },
  };
}
