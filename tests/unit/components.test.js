import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMarkmap, layoutMarkmap, markmapHtml, renderMarkmap,
} from '../../src/modules/components/markmap.js';
import {
  parseWavedrom, wavedromHtml, renderWavedrom,
} from '../../src/modules/components/wavedrom.js';
import { installBuiltinComponents, resetBuiltinComponentsForTest } from '../../src/modules/components/index.js';
import { listFenceRenderers, resetFenceRenderersForTest } from '../../src/modules/plugins/fence-registry.js';

test('markmap：标题层级与列表缩进生成树', () => {
  const root = parseMarkmap([
    '# 根主题',
    '## 分支 A',
    '- 子项 1',
    '  - 孙项',
    '- 子项 2',
    '### 深一层',
    '## 分支 B',
    '普通段落',
  ].join('\n'));
  assert.equal(root.text, '根主题');
  assert.equal(root.children.length, 2);
  assert.equal(root.children[0].text, '分支 A');
  assert.equal(root.children[0].children[0].text, '子项 1');
  assert.equal(root.children[0].children[0].children[0].text, '孙项');
  assert.equal(root.children[0].children[1].text, '子项 2');
  assert.equal(root.children[0].children[2].text, '深一层');
  assert.equal(root.children[1].text, '分支 B');
  assert.equal(root.children[1].children[0].text, '普通段落');
});

test('markmap：跳过 frontmatter 与围栏代码', () => {
  const root = parseMarkmap([
    '---',
    'title: 不渲染',
    '---',
    '# 主体',
    '```js',
    '## 不应出现',
    '```',
    '- 可见项',
  ].join('\n'));
  assert.equal(root.text, '主体');
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0].text, '可见项');
});

test('markmap：无标题时以列表为根', () => {
  const root = parseMarkmap('- A\n  - B\n- C');
  assert.equal(root.text, 'Markmap');
  assert.deepEqual(root.children.map(n => n.text), ['A', 'C']);
  assert.equal(root.children[0].children[0].text, 'B');
});

test('markmap：行内标记被清理，空内容返回 null', () => {
  const root = parseMarkmap('# **加粗** 与 `代码`\n- [x] 完成');
  assert.equal(root.text, '加粗 与 代码');
  assert.equal(root.children[0].text, '完成');
  assert.equal(parseMarkmap('   \n\n'), null);
});

test('markmap：布局按层级增加 x，边连接父子', () => {
  const root = parseMarkmap('# A\n## B\n### C\n## D');
  const layout = layoutMarkmap(root);
  assert.equal(layout.nodes.length, 4);
  assert.equal(layout.edges.length, 3);
  const byText = Object.fromEntries(layout.nodes.map(n => [n.text, n]));
  assert.ok(byText.B.x > byText.A.x);
  assert.ok(byText.C.x > byText.B.x);
  assert.equal(byText.D.x, byText.B.x);
  assert.ok(layout.width > 0 && layout.height > 0);
  for (const edge of layout.edges) assert.ok(edge.x1 < edge.x2);
});

test('markmap：SVG 输出包含节点、边、转义与暗色主题', () => {
  const html = markmapHtml('# A & B\n## 子节点', { theme: 'github-dark' });
  assert.match(html, /class="me-markmap"/);
  assert.match(html, /<svg[^>]+class="me-markmap-svg"/);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /#58a6ff/);
  const root = parseMarkmap('# A\n## B');
  const layout = layoutMarkmap(root);
  assert.match(html, new RegExp('data-markmap-nodes="' + layout.nodes.length + '"'));
});

test('markmap：空内容抛错，render 返回 HTML', () => {
  assert.throws(() => markmapHtml(''), /没有可渲染/);
  let message = 'rendering';
  const html = renderMarkmap('# A', null, { theme: 'github-light', message: text => { message = text; } });
  assert.match(html, /me-markmap/);
  assert.equal(message, '');
});

test('wavedrom：解析对象/数组与数据标签', () => {
  const parsed = parseWavedrom(JSON.stringify({
    head: { text: '总线' },
    signal: [
      { name: 'clk', wave: 'p...' },
      { name: 'data', wave: 'x==x', data: ['head', 'body'] },
    ],
    foot: { text: 'foot' },
  }));
  assert.equal(parsed.head, '总线');
  assert.equal(parsed.foot, 'foot');
  assert.equal(parsed.signals.length, 2);
  assert.equal(parsed.signals[0].wave, 'p...');
  assert.deepEqual(parsed.signals[1].data, ['head', 'body']);
  const arrayForm = parseWavedrom('[{"name":"a","wave":"10"}]');
  assert.equal(arrayForm.signals[0].wave, '10');
});

test('wavedrom：非法 JSON、空 signal 与缺 wave 抛错', () => {
  assert.throws(() => parseWavedrom('{'), /JSON 解析失败/);
  assert.throws(() => parseWavedrom('{}'), /signal 必须是非空数组/);
  assert.throws(() => parseWavedrom('{"signal":[{"name":"x"}]}'), /缺少 wave/);
});

test('wavedrom：SVG 包含车道、数据框、未知态与头尾文字', () => {
  const html = wavedromHtml(JSON.stringify({
    head: { text: '标题' },
    signal: [
      { name: 'clk', wave: 'p...' },
      { name: 'bus', wave: 'x=zx', data: ['A'] },
    ],
    foot: { text: '尾注' },
  }), { theme: 'github-dark' });
  assert.match(html, /class="me-wavedrom"/);
  assert.match(html, /data-wavedrom-lanes="2"/);
  assert.equal((html.match(/class="wd-lane"/g) || []).length, 2);
  assert.match(html, />A</);
  assert.match(html, /stroke-dasharray/);
  assert.match(html, />标题</);
  assert.match(html, />尾注</);
  assert.match(html, /#58a6ff/);
});

test('wavedrom：render 返回 HTML 并清理提示', () => {
  let message = 'rendering';
  const html = renderWavedrom('{"signal":[{"name":"a","wave":"01"}]}', null, {
    theme: 'github-light', message: text => { message = text; },
  });
  assert.match(html, /me-wavedrom/);
  assert.equal(message, '');
});


test('内置组件：安装注册四个围栏语言且可重复安装', () => {
  resetFenceRenderersForTest();
  resetBuiltinComponentsForTest();
  assert.equal(installBuiltinComponents(), true);
  const langs = listFenceRenderers().map(item => item.lang).sort();
  assert.deepEqual(langs, ['chart', 'function_plot', 'markmap', 'wavedrom']);
  assert.equal(installBuiltinComponents(), false);
  resetFenceRenderersForTest();
  assert.equal(installBuiltinComponents(), true);
  assert.equal(listFenceRenderers().length, 4);
});


test('markmap：边界输入与浅色主题', () => {
  assert.equal(parseMarkmap(null), null);
  assert.equal(parseMarkmap('#\n##   \n- [ ] \n'), null);
  assert.throws(() => layoutMarkmap(null), /根节点为空/);
  const layout = layoutMarkmap({ text: '只有根', children: undefined });
  assert.equal(layout.nodes.length, 1);
  const light = markmapHtml('# 浅色', {});
  assert.match(light, /#1f6feb/);
  assert.doesNotMatch(light, /#58a6ff/);
  assert.match(renderMarkmap('# 无 ctx'), /me-markmap/);
  const long = markmapHtml('# 这是一个非常非常非常长的根节点标题用于触发省略号逻辑');
  assert.match(long, /…/);
});

test('wavedrom：缺省名称/数据、全部波形字符与浅色主题', () => {
  const short = parseWavedrom('[{"wave":"01"}]');
  assert.equal(short.signals[0].name, 'signal 1');
  assert.deepEqual(short.signals[0].data, []);
  const all = parseWavedrom(JSON.stringify({
    signal: [{
      name: '很长的信号名称用于触发省略号显示',
      wave: 'pnpn0lL1hHuUdzx=2345',
      data: [1, 2, 3],
    }],
  }));
  const html = wavedromHtml(JSON.stringify({
    signal: [{
      name: '很长的信号名称用于触发省略号显示',
      wave: 'pnpn0lL1hHuUdzx=2345',
      data: [1, 2, 3],
    }],
  }), {});
  assert.match(html, /me-wavedrom/);
  assert.match(html, /…/);
  assert.match(html, /#0969da/);
  assert.doesNotMatch(html, /#58a6ff/);
  assert.match(renderWavedrom('{"signal":[{"name":"a","wave":"01"}]}'), /me-wavedrom/);
  assert.equal(all.signals[0].wave, 'pnpn0lL1hHuUdzx=2345');
});


test('markmap：text 为空时回退到最小节点宽度', () => {
  const layout = layoutMarkmap({ text: null });
  assert.equal(layout.nodes.length, 1);
  assert.equal(layout.nodes[0].w, 52);
  assert.equal(layout.edges.length, 0);
});

test('wavedrom：首尾时钟、无 data 的 = 与首个 . 保持', () => {
  const html = wavedromHtml(JSON.stringify({ signal: [{ name: 'a', wave: 'ppnn=.' }] }));
  assert.match(html, /me-wavedrom/);
  assert.throws(() => parseWavedrom(), /JSON 解析失败/);
  assert.throws(() => parseWavedrom('[null]'), /必须是对象/);
});
