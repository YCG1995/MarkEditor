/* 更新导出 golden：运行 export-golden 测试，解析当前哈希并写入 fixtures/export/golden.js。
   用法：node tests/update-export-golden.mjs
   更新后必须人工 review golden.js 的 diff，避免把回归固化成新基线。 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const goldenPath = path.join(ROOT, 'tests/fixtures/export/golden.js');

const run = spawnSync(process.execPath, ['tests/run-test-cdp.mjs', '--file', 'export-golden.test.html', '--name', 'export-golden-update', '--timeout', '90000'], {
  cwd: ROOT,
  encoding: 'utf8',
  windowsHide: true,
});
const text = `${run.stdout || ''}\n${run.stderr || ''}`;
const html = /HTML golden hash 已配置\s+\|\s+([a-f0-9]{64})/.exec(text);
const docx = /DOCX golden hash 已配置\s+\|\s+([a-f0-9]{64})/.exec(text);
const length = /HTML 导出正文非空\s+\|\s+(\d+)/.exec(text);
if (!html || !docx || !length) {
  console.error('未从测试输出中解析到 hash，测试输出：');
  console.error(text);
  process.exit(1);
}
const content = `window.EXPORT_GOLDEN={\n  htmlHash:'${html[1]}',\n  docxHash:'${docx[1]}',\n  htmlLength:${length[1]}\n};\n`;
fs.writeFileSync(goldenPath, content, 'utf8');
console.log(`updated ${path.relative(ROOT, goldenPath)}`);
console.log(`html ${html[1]} (${length[1]} chars)`);
console.log(`docx ${docx[1]}`);
console.log('请人工 review diff 后再提交。');
