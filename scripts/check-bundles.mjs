// 校验生产构建的三份副本完全一致：
// offline-markdown-editor.html（单文件）、index.html（Pages）、resources/index.html（Neutralino）。
// 由 build:web 同步生成；任何手工修改或漏同步都会在这里失败。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const files = [
  'offline-markdown-editor.html',
  'index.html',
  'resources/index.html',
];

function normalize(text) {
  return text.replace(/\r\n/g, '\n');
}

const entries = [];
for (const name of files) {
  const path = fileURLToPath(new URL('../' + name, import.meta.url));
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    console.error(`check:bundles 缺少 ${name}，请先运行 npm run build:web`);
    process.exit(1);
  }
  const normalized = normalize(text);
  entries.push({
    name,
    bytes: Buffer.byteLength(text),
    hash: createHash('sha256').update(normalized).digest('hex'),
  });
}

const base = entries[0];
let failed = false;
for (const entry of entries) {
  console.log(
    `${entry.hash}  ${String(entry.bytes).padStart(9)} B  ${entry.name}`,
  );
  if (entry.hash !== base.hash) failed = true;
}

if (failed) {
  console.error('check:bundles FAIL：三份构建产物不一致');
  process.exit(1);
}

console.log(`check:bundles OK：${entries.length} 份产物一致（SHA256 ${base.hash.slice(0, 12)}…）`);
