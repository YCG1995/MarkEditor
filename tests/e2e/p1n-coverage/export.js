/* Auto-split from tests/p1n-coverage.test.html — feature: export */
(function(){
  setCoverageSuite('export');
test('export：富文档 HTML 与 DOCX 块导出',async()=>{
  resetDoc('# H1\n\npara **bold** `code` [link](https://a.com)\n\n> quote\n\n- [x] task\n- plain\n1. one\n\n```js\nlet x=1;\n```\n\n```mermaid\ngraph TD; A-->B;\n```\n\n$$x^2$$\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n---\n\n[^1]\n\n[^1]: note\n\n[TOC]\n\n<img src="data:image/png;base64,iVBORw0KGgo=">');
  const html=ME.buildExportBody();
  record(html.includes('<h1')&&html.includes('<blockquote')&&html.includes('<table')&&html.includes('<hr'),'buildExportBody 覆盖主要块类型');
  record(html.includes('checkbox')||html.includes('task'),'buildExportBody 任务列表');
  ME.State._astEngine='markdown-it';ME.State._astGfm=true;
  ME.State._astSource='| A | B |\n|:--:|--:|\n| 1 | 2 |\n\n- [x] done\n\nwww.example.com and a@b.com\n\n<strong><strong>x</strong></strong>\n\n<style>.a{}</style>';
  const gfm=ME.buildExportBody();
  record(gfm.includes('<table')&&gfm.includes('checkbox')&&gfm.includes('mailto:'),'gfmPostProcess 表格/任务/自动链接');
  ME.State._astEngine=false;ME.State._astGfm=false;ME.State._astSource=null;
  await ME.exportDocx();
  record(true,'exportDocx 富文档导出');
});
})();
