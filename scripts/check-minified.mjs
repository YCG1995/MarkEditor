/* 校验线上压缩产物：必须是 --minify 构建、版本号正确、关键运行入口仍在。
   在 deploy-pages 流程里，check:bundles 之后执行（此时三个副本已切到压缩版）。 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const html = readFileSync(path.join(ROOT, 'offline-markdown-editor.html'), 'utf8');
const bytes = Buffer.byteLength(html);
const gzip = gzipSync(Buffer.from(html, 'utf8'), { level: 9 }).length;
const problems = [];

// 未压缩构建约 1.2 MB；压缩后应显著小于 1 MB。
if (bytes > 1_000_000) problems.push(`产物 ${bytes} B 未经压缩（阈值 1,000,000 B）`);
if (!html.includes(pkg.version)) problems.push(`产物版本不是 ${pkg.version}`);
for (const marker of ['ME_TEST', 'id="editor"', 'APP_VERSION']) {
  if (!html.includes(marker)) problems.push(`产物缺少运行入口标记 ${marker}`);
}
if (html.includes('/*__JS__*/') || html.includes('/*__CSS__*/')) problems.push('模板占位符未替换');

console.log(`压缩产物 ${bytes.toLocaleString()} B（gzip ${gzip.toLocaleString()} B），版本 ${pkg.version}`);
if (problems.length) {
  for (const p of problems) console.error(`ERROR ${p}`);
  process.exit(1);
}
console.log('压缩产物校验通过');