import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PALETTE_RECENT_MAX,
  parsePaletteRecent,
  touchPaletteRecent,
  paletteMatchScore,
  rankPaletteCommands,
} from '../../src/modules/commands/palette-rank.js';

const C = (id, title, hot, extra = {}) => ({ id, title, hot, palette: true, ...extra });

test('parsePaletteRecent 容错非法 JSON/非数组/非字符串并去重', () => {
  assert.deepEqual(parsePaletteRecent(null), []);
  assert.deepEqual(parsePaletteRecent('not json'), []);
  assert.deepEqual(parsePaletteRecent('{"a":1}'), []);
  assert.deepEqual(parsePaletteRecent('["a",1,"","a","b"]'), ['a', 'b']);
  const many = JSON.stringify(Array.from({ length: 80 }, (_, i) => 'id' + i));
  assert.equal(parsePaletteRecent(many).length, 50);
});

test('touchPaletteRecent 置顶、去重并截断到 5 个', () => {
  assert.equal(PALETTE_RECENT_MAX, 5);
  assert.deepEqual(touchPaletteRecent(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.deepEqual(touchPaletteRecent(['a', 'b', 'c', 'd', 'e'], 'f'), ['f', 'a', 'b', 'c', 'd']);
  assert.deepEqual(touchPaletteRecent(null, 'x'), ['x']);
  assert.deepEqual(touchPaletteRecent(['a'], ''), ['a']);
});

test('paletteMatchScore 分档：完全 > 前缀 > 包含 > 快捷键 > 不匹配', () => {
  const c = C('save', '保存文件', 'Ctrl+S');
  assert.equal(paletteMatchScore(c, ''), 0);
  assert.equal(paletteMatchScore(c, '保存文件'), 0);
  assert.equal(paletteMatchScore(c, '保存'), 1);
  assert.equal(paletteMatchScore(c, '文件'), 2);
  assert.equal(paletteMatchScore(c, 'ctrl+s'), 3);
  assert.equal(paletteMatchScore(c, 'ctrl+s', '⌘+S'), 3);
  assert.equal(paletteMatchScore(c, '⌘+s', '⌘+S'), 3);
  assert.equal(paletteMatchScore(c, 'zzz'), -1);
});

test('rankPaletteCommands 空查询：最近使用置顶，其余按注册顺序，隐藏命令排除', () => {
  const cmds = [C('a', '甲'), C('hidden', '隐藏', '', { palette: false }), C('b', '乙'), C('c', '丙')];
  const rows = rankPaletteCommands(cmds, '', ['c', 'a']);
  assert.deepEqual(rows.map(r => r.cmd.id), ['c', 'a', 'b']);
  assert.deepEqual(rows.map(r => r.recent), [true, true, false]);
});

test('rankPaletteCommands 查询：按匹配档位排序，同档最近优先、再按注册顺序', () => {
  const cmds = [
    C('contains1', '全部保存'),
    C('prefix1', '保存设置'),
    C('exact', '保存'),
    C('contains2', '另存并保存'),
    C('hot', '导出', 'Ctrl+S'),
  ];
  const rows = rankPaletteCommands(cmds, '保存', ['contains2', 'exact']);
  assert.deepEqual(rows.map(r => r.cmd.id), ['exact', 'prefix1', 'contains2', 'contains1']);
  assert.deepEqual(rows.map(r => r.recent), [true, false, true, false]);
  const rows2 = rankPaletteCommands(cmds, 'ctrl+s', []);
  assert.deepEqual(rows2.map(r => r.cmd.id), ['hot']);
});

test('rankPaletteCommands 快捷键同时匹配原始 hot 与本地化显示文案', () => {
  const cmds = [C('bold', '加粗', 'Ctrl+B'), C('other', '其他', 'Ctrl+I')];
  const rows = rankPaletteCommands(cmds, '⌘+b', [], h => h.replace('Ctrl', '⌘'));
  assert.deepEqual(rows.map(r => r.cmd.id), ['bold']);
  const rows2 = rankPaletteCommands(cmds, 'ctrl+b', [], h => h.replace('Ctrl', '⌘'));
  assert.deepEqual(rows2.map(r => r.cmd.id), ['bold']);
});

test('rankPaletteCommands 未传 hotLabelFn 时仍按原始快捷键匹配', () => {
  const cmds = [C('plain', '普通'), C('bold', '加粗', 'Ctrl+B')];
  const rows = rankPaletteCommands(cmds, 'ctrl+b');
  assert.deepEqual(rows.map(r => r.cmd.id), ['bold']);
  assert.deepEqual(rankPaletteCommands(null, ''), []);
  assert.deepEqual(rankPaletteCommands([C('y', '乙'), C('x', '甲')], '', []).map(r => r.cmd.id), ['y', 'x']);
});
