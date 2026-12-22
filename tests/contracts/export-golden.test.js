// 导出契约：锁定 golden 哈希、样本源文件、浏览器 golden 测试内嵌 SRC 与导出模块导出面的一致性。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import './../unit/browser-env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const goldenFile = fs.readFileSync(path.join(ROOT, 'tests/fixtures/export/golden.js'), 'utf8');
const sampleMd = fs.readFileSync(path.join(ROOT, 'tests/fixtures/export/sample.md'), 'utf8').replace(/\r\n?/g, '\n');
const browserTestHtml = fs.readFileSync(path.join(ROOT, 'tests/export-golden.test.html'), 'utf8').replace(/\r\n?/g, '\n');

function loadGolden() {
  const context = { window: {} };
  vm.runInNewContext(goldenFile, context);
  return context.window.EXPORT_GOLDEN;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

test('export-golden：golden 哈希与 HTML 长度基线完整', () => {
  const golden = loadGolden();
  assert.equal(golden.htmlHash, '9476f4410356e8227d76fd17ceeaa40313c532d098af7308c305292aa799c1d2');
  assert.equal(golden.docxHash, '48ed05b7a9fe992a1d2b3ddcb6f7be1a226532ad443864c913e0e5b11e1d3012');
  assert.equal(golden.htmlLength, 3130);
  assert.match(golden.htmlHash, /^[0-9a-f]{64}$/);
  assert.match(golden.docxHash, /^[0-9a-f]{64}$/);
});

test('export-golden：sample.md 与浏览器 golden 内嵌 SRC 完全一致且样本哈希锁定', () => {
  assert.equal(sha256(sampleMd), 'e45ab226ba1d3f4c033a967eb8096b6d35580573d324d1c83e5ea462b22c8363');
  for (const token of ['# 导出验证', '**加粗**', '> 引用文字。']) {
    assert.ok(sampleMd.includes(token), `sample.md 缺少 ${token}`);
  }
  assert.ok(sampleMd.includes('| 列A | 列B |'));
  assert.ok(sampleMd.includes('const a = 1;'));
  assert.ok(sampleMd.includes('$$\nx^2 + y^2 = z^2\n$$'));

  const img = browserTestHtml.match(/const IMG='([^']+)';/);
  const srcBlock = browserTestHtml.match(/const SRC=`([\s\S]*?)`;\n/);
  assert.ok(img && srcBlock, 'export-golden.test.html 应包含 IMG 与 SRC');
  const embedded = srcBlock[1].replace('${IMG}', img[1]).replace(/\\`/g, '`').replace(/\\\$/g, '$');
  assert.equal(embedded, sampleMd, '浏览器 golden 测试的 SRC 应与 sample.md 保持同步');
});

test('export-golden：HTML 导出模块导出面与基础样式契约', async () => {
  const oldRoot = document.documentElement;
  document.documentElement = { style: { setProperty() {}, removeProperty() {} } };
  try {
    const htmlMod = await import('../../src/modules/export/html.js');
    const wordMod = await import('../../src/modules/export/word.js');
    for (const name of ['emitBlock', 'buildExportBody', 'exportDocCss', 'buildNoscriptFallback', 'sanitizeExportHtml', 'buildExportHtml', 'SANITIZE_TAGS', 'SANITIZE_EVENTS', 'cleanInlineHtml']) {
      assert.ok(name in htmlMod, `html.js 缺少导出 ${name}`);
    }
    for (const name of ['wInline', 'wordParagraphHtml', 'emitWordBlock', 'buildWordBody', 'buildWordHtml', 'captureWordExportState', 'restoreWordExportState']) {
      assert.equal(typeof wordMod[name], 'function', `word.js 应导出函数 ${name}`);
    }
    assert.equal(typeof htmlMod.buildExportHtml, 'function');
    assert.equal(typeof htmlMod.sanitizeExportHtml, 'function');
    assert.ok(htmlMod.SANITIZE_TAGS.has('SCRIPT') && htmlMod.SANITIZE_TAGS.has('IFRAME'));
    assert.equal(htmlMod.SANITIZE_EVENTS.test('onclick'), true);
    assert.equal(htmlMod.SANITIZE_EVENTS.test('onerror'), true);
    assert.equal(htmlMod.SANITIZE_EVENTS.test('href'), false);

    const { State } = await import('../../src/modules/core/state.js');
    State.settings = { export: { fontSize: 10.5 } };
    const css = htmlMod.exportDocCss();
    assert.ok(css.includes('max-width:820px'), '导出样式应保留正文宽度');
    assert.ok(css.includes('font-size:10.5pt'), '导出样式应使用设置字号');
    assert.ok(css.includes('h1,h2{border-bottom:1px solid var(--border)'));
    assert.ok(css.includes('.md-marker,.md-hidden,.md-src{display:none}'));
    assert.ok(!css.includes('<script'), '导出样式不应含脚本');
    assert.equal(typeof htmlMod.buildNoscriptFallback, 'function');
  } finally {
    document.documentElement = oldRoot;
  }
});