// 构建：esbuild 打包 src/main.js -> 内联进 src/template.html -> 单文件 offline-markdown-editor.html
// 产物保持单文件、零运行时依赖（esbuild 仅在构建期使用）。
// --compressed 生成压缩发布产物：JS/CSS 压缩后与正文 DOM 一起 LZMA+Base85 内嵌，运行时由内联解码器展开。
import { build, transform } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packPayload } from './compressed-format.mjs';

const root = new URL('../', import.meta.url);
const minify = process.argv.includes('--minify') || process.argv.includes('--compressed');
const coverage = process.argv.includes('--coverage');
const compressed = process.argv.includes('--compressed');

if (coverage && compressed) {
  console.error('--coverage 与 --compressed 不能同时使用');
  process.exit(2);
}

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
let css = toLf(readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8'));
const template = toLf(readFileSync(new URL('../src/template.html', import.meta.url), 'utf8'));

function safeScript(code) {
  return code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

function buildCompressed(templateText, cssText, jsText) {
  const styleOpen = templateText.indexOf('<style>');
  const bodyMatch = templateText.match(/<body[^>]*>/i);
  const scriptOpen = templateText.indexOf('<script>');
  if (styleOpen < 0 || !bodyMatch || scriptOpen < 0) throw new Error('模板结构异常：缺少 style/body/script 标记');
  const bodyStart = bodyMatch.index + bodyMatch[0].length;
  if (scriptOpen < bodyStart) throw new Error('模板结构异常：script 出现位置异常');
  if (templateText.indexOf('<script>', scriptOpen + 1) >= 0) throw new Error('模板结构异常：存在多个内联脚本');
  const headStart = templateText.slice(0, styleOpen);
  const bodyMarkup = templateText.slice(bodyStart, scriptOpen).trim();
  const payload = packPayload([cssText, bodyMarkup, jsText]);
  const decoder = toLf(readFileSync(new URL('./vendor/lzma-dec.js', import.meta.url), 'utf8'));
  const loader = toLf(readFileSync(new URL('./compressed-loader.js', import.meta.url), 'utf8'));
  return (async () => {
    const bootResult = await transform(decoder + '\n' + loader, {
      minify: true,
      target: 'es2020',
      charset: 'utf8',
      legalComments: 'none',
    });
    const bootJs = toLf(bootResult.code).trim();
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const bootCss = [
      'html.sb-booting,html.sb-booting body{margin:0;height:100%}',
      '#me-boot-loading{display:flex;align-items:center;justify-content:center;min-height:100vh;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;color:#57606a;background:#fff}',
    ].join('');
    const html = headStart
      + `<meta name="me-version" content="${String(pkg.version).replace(/"/g, '&quot;')}">\n`
      + `<style id="me-boot-style">${bootCss}</style>\n`
      + `</head>\n<body>\n`
      + `<div id="me-boot-loading" role="status">正在加载 MarkEditor…</div>\n`
      + `<script id="me-boot-payload" type="application/octet-stream">${payload}</script>\n`
      + `<!-- LZMA decoder adapted from lzma-purejs (MIT, (c) 2011 Juan Mellado) -->\n`
      + `<script id="me-boot-script">${safeScript(bootJs)}</script>\n`
      + `</body>\n</html>\n`;
    return { html, payloadBytes: payload.length, bootBytes: bootJs.length, cssBytes: css.length, jsBytes: js.length };
  })();
}

let out;
let compressedStats = null;
if (compressed) {
  const cssResult = await transform(css, { loader: 'css', minify: true, charset: 'utf8' });
  css = toLf(cssResult.code).trim();
  const built = await buildCompressed(template, css, js);
  out = built.html;
  compressedStats = built;
} else {
  out = template
    .replace('/*__CSS__*/', () => css)
    .replace('/*__JS__*/', () => js);
}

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

if (compressed && compressedStats) {
  console.log(
    'built offline-markdown-editor.html | bytes:',
    Buffer.byteLength(out),
    '| compressed: true',
    '| payload:', compressedStats.payloadBytes,
    '| boot:', compressedStats.bootBytes,
    '| js:', compressedStats.jsBytes,
    '| css:', compressedStats.cssBytes,
  );
} else {
  console.log(
    coverage
      ? 'built offline-markdown-editor.coverage.html | bytes:'
      : 'built offline-markdown-editor.html | bytes:',
    out.length,
    '| minify:',
    minify,
  );
}
