import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMarkdownName, isImageName, workspaceFileKind, workspaceFileIcon } from '../../src/modules/p1e-utils.js';

test('P1-E 文件类型识别覆盖 Markdown、图片与附件', () => {
  for (const name of ['a.md', 'a.markdown', 'a.txt', 'A.MD']) assert.equal(isMarkdownName(name), true, name);
  for (const name of ['a.png', 'a.JPG', 'a.jpeg', 'a.svg', 'a.webp', 'a.avif']) assert.equal(isImageName(name), true, name);
  assert.equal(isMarkdownName('a.png'), false);
  assert.equal(isImageName('a.md'), false);
  assert.equal(isMarkdownName(null), false);
  assert.equal(isImageName(''), false);
});

test('P1-E 工作区文件分类与图标', () => {
  assert.equal(workspaceFileKind('notes/a.md'), 'markdown');
  assert.equal(workspaceFileKind('assets/pic.png'), 'image');
  assert.equal(workspaceFileKind('docs/report.pdf'), 'asset');
  assert.equal(workspaceFileIcon('directory'), '▱');
  assert.equal(workspaceFileIcon('markdown'), '·');
  assert.equal(workspaceFileIcon('image'), '▧');
  assert.equal(workspaceFileIcon('asset'), '▫');
  assert.equal(workspaceFileIcon('unknown'), '·');
});
