/* 校验压缩发布产物：外壳完整、载荷可 LZMA 解码、正文/CSS/JS 三段齐全且入口仍在。
   在 deploy-pages / release 流程执行，此时三份产物已切到压缩版。 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unpackPayload } from '../build/compressed-format.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const html = readFileSync(path.join(ROOT, 'offline-markdown-editor.html'), 'utf8');
const bytes = Buffer.byteLength(html, 'utf8');
const gzip = gzipSync(Buffer.from(html, 'utf8'), { level: 9 }).length;
const problems = [];

// 未压缩构建约 1.2 MB；压缩发布产物应明显小于 500 KB。
if (bytes > 500_000) problems.push(`产物 ${bytes} B 不够小（阈值 500,000 B）`);
if (!html.includes('id="me-boot-payload"')) problems.push('缺少压缩载荷节点 me-boot-payload');
if (!html.includes('id="me-boot-script"')) problems.push('缺少启动解码脚本 me-boot-script');
const meta = html.match(/<meta name="me-version" content="([^"]+)">/);
if (!meta || meta[1] !== pkg.version) problems.push(`产物版本不是 ${pkg.version}`);
if (html.includes('/*__JS__*/') || html.includes('/*__CSS__*/')) problems.push('模板占位符未替换');

let parts = null;
let payloadBytes = 0;
const payloadMatch = html.match(/<script id="me-boot-payload" type="application\/octet-stream">([\s\S]*?)<\/script>/);
if (!payloadMatch) {
  problems.push('无法提取压缩载荷');
} else {
  payloadBytes = payloadMatch[1].length;
  try {
    const buffers = unpackPayload(payloadMatch[1]);
    if (buffers.length !== 3) throw new Error(`分段数量无效：${buffers.length}`);
    parts = { css: buffers[0].toString('utf8'), body: buffers[1].toString('utf8'), js: buffers[2].toString('utf8') };
  } catch (error) {
    problems.push(`压缩载荷解码失败：${error.message}`);
  }
}

if (parts) {
  if (parts.css.length < 10000) problems.push(`应用 CSS 长度异常：${parts.css.length}`);
  if (!parts.body.includes('id="editor"') || !parts.body.includes('id="source-area"')) problems.push('正文 DOM 缺少编辑器入口');
  for (const marker of ['ME_TEST', 'APP_VERSION', pkg.version]) {
    if (!parts.js.includes(marker)) problems.push(`应用 JS 缺少运行入口标记 ${marker}`);
  }
}

console.log(
  `压缩产物 ${bytes.toLocaleString()} B（gzip ${gzip.toLocaleString()} B，载荷 ${payloadBytes.toLocaleString()} B），版本 ${pkg.version}`
);
if (parts) console.log(`解压后：CSS ${parts.css.length.toLocaleString()} B / 正文 ${parts.body.length.toLocaleString()} B / JS ${parts.js.length.toLocaleString()} B`);
if (problems.length) {
  for (const p of problems) console.error(`ERROR ${p}`);
  process.exit(1);
}
console.log('压缩产物校验通过');
