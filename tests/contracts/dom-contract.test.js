// 稳定 DOM 契约：锁定脚本/测试依赖的稳定选择器、角色与关键无障碍属性。
// 模板结构调整若触及这些 id/role/aria 必须显式更新基线并验证调用方。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const html = fs.readFileSync(path.join(ROOT, 'src/template.html'), 'utf8');
const baseline = JSON.parse(fs.readFileSync(path.join(HERE, 'baselines/dom.json'), 'utf8'));

function openingTagOf(id) {
  const m = html.match(new RegExp('<[^>]*\\bid="' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*>'));
  return m ? m[0] : null;
}

test('稳定 DOM：id 清单全部存在且不重复', () => {
  assert.ok(Array.isArray(baseline.stableIds) && baseline.stableIds.length >= 50);
  assert.equal(new Set(baseline.stableIds).size, baseline.stableIds.length, '基线 id 不能重复');
  for (const id of baseline.stableIds) {
    const count = (html.match(new RegExp('\\bid="' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"', 'g')) || []).length;
    assert.equal(count, 1, `#${id} 应恰好出现一次`);
  }
});

test('稳定 DOM：角色与 aria-label 保持不变', () => {
  assert.ok(baseline.roles.length >= 10);
  for (const item of baseline.roles) {
    const tag = openingTagOf(item.id);
    assert.ok(tag, `缺少 #${item.id}`);
    assert.ok(tag.includes(`role="${item.role}"`), `#${item.id} 的 role 应为 ${item.role}`);
    assert.ok(tag.includes(`aria-label="${item.ariaLabel}"`), `#${item.id} 的 aria-label 应为 ${item.ariaLabel}`);
  }
  assert.ok(html.includes('id="menubar"') && html.includes('role="menubar"'));
  assert.ok(html.includes('id="editor"') && html.includes('role="textbox"'));
  assert.ok(html.includes('id="sidebar"') && html.includes('role="complementary"'));
  assert.ok(html.includes('id="tab-list"'));
  assert.ok(html.includes('id="outline"'));
  assert.ok(html.includes('id="file-tree"'));
  assert.ok(html.includes('id="statusbar"'));
  assert.ok(html.includes('id="mobile-bar"'));
  assert.ok(html.includes('id="menu-slot"'));
});

test('稳定 DOM：关键编辑/弹窗属性保持不变', () => {
  for (const item of baseline.attrs) {
    const tag = openingTagOf(item.id);
    assert.ok(tag, `缺少 #${item.id}`);
    assert.ok(tag.includes(`${item.name}="${item.value}"`), `#${item.id} 的 ${item.name} 应为 ${item.value}`);
  }
  const editorTag = openingTagOf('editor');
  assert.ok(editorTag.includes('contenteditable="true"'));
  assert.ok(editorTag.includes('aria-multiline="true"'));
  assert.ok(editorTag.includes('aria-label="Markdown 编辑区域"'));
});

test('稳定 DOM：模板中所有 id 唯一', () => {
  const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const dup = allIds.filter((id, i) => allIds.indexOf(id) !== i);
  assert.deepEqual(dup, [], `模板存在重复 id：${dup.join(', ')}`);
});