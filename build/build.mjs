// 构建：esbuild 打包 src/main.js -> 内联进 src/template.html -> 单文件 offline-markdown-editor.html
// 产物保持单文件、零运行时依赖（esbuild 仅在构建期使用）。
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const minify = process.argv.includes('--minify');
const coverage = process.argv.includes('--coverage');

const plugins = [];
if (coverage) {
  // 覆盖率依赖只在 build:coverage 时加载，生产构建不依赖 istanbul。
  const { coveragePlugin } = await import('./coverage-plugin.mjs');
  plugins.push(coveragePlugin(fileURLToPath(new URL('../src', import.meta.url))));
}

const result = await build({
  entryPoints: [fileURLToPath(new URL('../src/main.js', import.meta.url))],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  charset: 'utf8',
  minify: coverage ? false : minify,
  legalComments: 'none',
  write: false,
  plugins,
});
const toLf = (text) => text.replace(/\r\n?/g, '\n');
const js = toLf(result.outputFiles[0].text);
const css = toLf(readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8'));
const template = toLf(readFileSync(new URL('../src/template.html', import.meta.url), 'utf8'));

const out = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js);

const outPath = coverage
  ? new URL('../offline-markdown-editor.coverage.html', import.meta.url)
  : new URL('../offline-markdown-editor.html', import.meta.url);
writeFileSync(outPath, out);

// 生产构建一次生成三份同源产物：单文件下载、Pages 入口、Neutralino 资源。
// index.html 与 resources/index.html 入库；CI 在构建后做 git diff，确保提交的副本不过期。
if (!coverage) {
  for (const rel of ['index.html', 'resources/index.html']) {
    const target = fileURLToPath(new URL('../' + rel, import.meta.url));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, out);
    console.log('synced', rel);
  }
}

console.log(
  coverage
    ? 'built offline-markdown-editor.coverage.html | bytes:'
    : 'built offline-markdown-editor.html | bytes:',
  out.length,
  '| minify:',
  minify,
);
