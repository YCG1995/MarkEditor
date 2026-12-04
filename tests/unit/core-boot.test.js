import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEl } from './browser-env.mjs';

test('core 启动：无 userAgentData 与已有 #editor 父节点', async () => {
  Object.defineProperty(navigator, 'userAgentData', { value: undefined, configurable: true });
  const editor = makeEl();
  editor.id = 'editor';
  editor.parentNode = { insertBefore() {} };
  const oldQ = document.querySelector;
  document.querySelector = (sel) => sel === '#editor' ? editor : makeEl();
  try {
    const core = await import('../../src/modules/core.js?boot-branch');
    assert.equal(core.isMac, false);
    assert.notEqual(core.editorHost, editor);
    assert.equal(core.editor, editor);
  } finally { document.querySelector = oldQ; }
});
