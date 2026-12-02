// 构建：esbuild 打包 src/main.js -> 内联进 src/template.html -> 单文件 offline-markdown-editor.html
// 产物保持单文件、零运行时依赖（esbuild 仅在构建期使用）。
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const minify = process.argv.includes('--minify');

const result = await build({
  entryPoints: [fileURLToPath(new URL('../src/main.js', import.meta.url))],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  charset: 'utf8',
  minify: minify ? true : false,
  legalComments: 'none',
  write: false,
});
const js = result.outputFiles[0].text;
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const template = readFileSync(new URL('../src/template.html', import.meta.url), 'utf8');

const out = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js);

const outPath = new URL('../offline-markdown-editor.html', import.meta.url);
writeFileSync(outPath, out);
console.log('built offline-markdown-editor.html | bytes:', out.length, '| minify:', minify);
