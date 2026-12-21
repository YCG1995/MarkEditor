// 命令与菜单契约：静态校验命令快照基线与菜单基线引用一致；运行时顺序由 commands.test.html 校验。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const baseline = JSON.parse(fs.readFileSync(path.join(HERE, 'baselines/commands.json'), 'utf8'));
const menu = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/menu-density-baseline.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('命令快照版本与 package.json 一致', () => {
  assert.equal(baseline.version, pkg.version);
  assert.equal(menu.version, pkg.version);
});

test('命令基线包含完整字段且命令 ID 唯一', () => {
  assert.ok(Array.isArray(baseline.commands) && baseline.commands.length === 143);
  const ids = baseline.commands.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, '命令 ID 不能重复');
  for (const c of baseline.commands) {
    assert.equal(typeof c.id, 'string');
    assert.ok(c.id.length > 0);
    assert.equal(typeof c.title, 'string');
    assert.ok(c.title.length > 0, `命令 ${c.id} 缺少标题`);
    assert.equal(typeof c.hot, 'string');
  }
});

test('菜单可点项、叶级条目与表面按钮数量锁定基线', () => {
  assert.deepEqual(baseline.menuSurfaceCounts, {
    topMenus: Object.keys(menu.menus).length,
    leafEntries: Object.values(menu.leaves).flat().length,
    contextMenuCommands: menu.surfaces.contextMenu.items.filter((i) => i !== '-' && i !== '|').length,
    selectionToolbarButtons: menu.surfaces.selectionToolbar.items.filter((i) => i !== '-' && i !== '|').length,
  });
  assert.equal(baseline.menuSurfaceCounts.topMenus, 7);
  assert.equal(baseline.menuSurfaceCounts.leafEntries, 129);
  assert.equal(baseline.menuSurfaceCounts.contextMenuCommands, 14);
  assert.equal(baseline.menuSurfaceCounts.selectionToolbarButtons, 8);
});

test('菜单与表面引用的命令 ID 都存在于命令快照', () => {
  const ids = new Set(baseline.commands.map((c) => c.id));
  for (const [menuName, entries] of Object.entries(menu.leaves)) {
    for (const id of entries) {
      if (String(id).startsWith('theme:')) continue;
      assert.ok(ids.has(id), `菜单 ${menuName} 引用了不存在的命令 ${id}`);
    }
  }
  for (const [surfaceName, surface] of Object.entries(menu.surfaces)) {
    for (const id of surface.items) {
      if (id === '-' || id === '|') continue;
      assert.ok(ids.has(id), `表面 ${surfaceName} 引用了不存在的命令 ${id}`);
    }
  }
});