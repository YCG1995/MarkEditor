// 真 .docx 导出：用 fflate 在浏览器内组装 OOXML（WordprocessingML）。
// 产物可被 Word / WPS / LibreOffice 直接打开，不再是 HTML 改后缀的 .doc。
import { zipSync, strToU8 } from 'fflate';
import { State, $, $$ } from './core.js';
import { topBlocks } from './serialize.js';
import { blockSource } from './caret.js';
import { detectLine } from './line-type.js';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xmlEsc(s){
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/* ---------- 行内 run 收集 ---------- */
const SKIP_CLASSES = ['md-marker', 'md-hidden', 'md-src', 'md-back', 'math-src', 'math-src-edit', 'col-resizer', 'code-copy', 'code-lang', 'toc-list'];

function isSkipped(n){
  if(n.nodeType !== 1) return false;
  return SKIP_CLASSES.some(c => n.classList && n.classList.contains(c)) ||
    (n.tagName && /^(script|style)$/i.test(n.tagName));
}

function run(text, fmt = {}){
  if (text == null || text === '') return '';
  const rPr = [];
  // 顺序遵循 OOXML schema（rFonts → b → i → strike → color → sz → highlight → u → vertAlign），
  // 顺序错乱时 Word 可能忽略格式甚至提示修复。
  if (fmt.mono) rPr.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Microsoft YaHei"/>');
  if (fmt.bold) rPr.push('<w:b/><w:bCs/>');
  if (fmt.italic) rPr.push('<w:i/><w:iCs/>');
  if (fmt.strike) rPr.push('<w:strike/>');
  if (fmt.color) rPr.push('<w:color w:val="' + fmt.color + '"/>');
  if (fmt.size) rPr.push('<w:sz w:val="' + fmt.size + '"/><w:szCs w:val="' + fmt.size + '"/>');
  if (fmt.highlight) rPr.push('<w:highlight w:val="yellow"/>');
  if (fmt.underline) rPr.push('<w:u w:val="single"/>');
  if (fmt.sub) rPr.push('<w:vertAlign w:val="subscript"/>');
  if (fmt.sup) rPr.push('<w:vertAlign w:val="superscript"/>');
  const space = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return '<w:r>' + (rPr.length ? '<w:rPr>' + rPr.join('') + '</w:rPr>' : '') +
    '<w:t' + space + '>' + xmlEsc(text) + '</w:t></w:r>';
}

function drawingRun(imgInfo, idCounter){
  const cx = Math.max(1, Math.round(imgInfo.cx)), cy = Math.max(1, Math.round(imgInfo.cy));
  const id = idCounter.n++;
  return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
    '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
    '<wp:docPr id="' + id + '" name="Picture ' + id + '"/>' +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + xmlEsc(imgInfo.file) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="' + imgInfo.relId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
    '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

function collectRuns(node, fmt, ctx){
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += run(n.nodeValue, fmt); continue; }
    if (n.nodeType !== 1) continue;
    if (isSkipped(n)) continue;
    const tag = n.tagName.toLowerCase();
    if (tag === 'br') { out += '<w:r><w:br/></w:r>'; continue; }
    if (tag === 'img') {
      const src = n.getAttribute('src') || '';
      const info = ctx.images.get(src);
      if (info) out += drawingRun(info, ctx.idCounter);
      else out += run('[图片' + (n.getAttribute('alt') ? ': ' + n.getAttribute('alt') : '') + ']', fmt);
      continue;
    }
    if (n.classList && n.classList.contains('math-inline')) {
      out += run('$' + (n.dataset.tex || '') + '$', Object.assign({}, fmt, { italic: false }));
      continue;
    }
    if (n.classList && n.classList.contains('md-img')) {
      const im = $('img', n);
      const src = im && (im.getAttribute('src') || '');
      const info = src && ctx.images.get(src);
      out += info ? drawingRun(info, ctx.idCounter) : run('[图片]', fmt);
      continue;
    }
    const f = Object.assign({}, fmt);
    if (tag === 'strong' || tag === 'b') f.bold = true;
    if (tag === 'em' || tag === 'i') f.italic = true;
    if (tag === 'del' || tag === 's' || tag === 'strike') f.strike = true;
    if (tag === 'u') f.underline = true;
    if (tag === 'mark') f.highlight = true;
    if (tag === 'code') f.mono = true;
    if (tag === 'a') { f.underline = true; f.color = '0563C1'; }
    if (tag === 'sub') f.sub = true;
    if (tag === 'sup') f.sup = true;
    out += collectRuns(n, f, ctx);
  }
  return out;
}

function plainText(node){
  const clone = node.cloneNode(true);
  clone.querySelectorAll('.md-marker,.md-hidden,.md-src,.md-back,.math-src,.math-src-edit,.col-resizer,.code-copy,.code-lang').forEach(x => x.remove());
  return clone.textContent || '';
}

function paragraph(inner, pPr = ''){
  return '<w:p>' + (pPr ? '<w:pPr>' + pPr + '</w:pPr>' : '') + inner + '</w:p>';
}

function blockToXml(b, ctx){
  const t = b.dataset.type;
  if (t === 'heading') {
    const level = +b.dataset.level || 1;
    return paragraph(collectRuns(b, { bold: true }, ctx), '<w:pStyle w:val="Heading' + Math.min(6, Math.max(1, level)) + '"/><w:outlineLvl w:val="' + (level - 1) + '"/>');
  }
  if (t === 'paragraph' || t === 'html-p') return paragraph(collectRuns(b, {}, ctx));
  if (t === 'quote') return paragraph(collectRuns(b, {}, ctx), '<w:pStyle w:val="Quote"/>');
  if (t === 'list') {
    const info = detectLine(blockSource(b));
    const indent = Math.max(0, info.indent || 0);
    const body = $('.li-body', b) || b;
    let prefix = '';
    if (info.task) prefix = (info.checked ? '☑ ' : '☐ ');
    else if (info.ordered) prefix = (info.order || 1) + '. ';
    else prefix = '• ';
    return paragraph(run(prefix, { bold: !!info.task }) + collectRuns(body, {}, ctx),
      '<w:ind w:left="' + (360 + indent * 360) + '" w:hanging="240"/>');
  }
  if (t === 'codeblock') {
    const code = $('code', b) ? $('code', b).textContent : '';
    return code.split('\n').map(line =>
      paragraph(run(line === '' ? ' ' : line, { mono: true }), '<w:pStyle w:val="Code"/>')).join('');
  }
  if (t === 'math') return paragraph(run('$$' + (b.dataset.tex || '') + '$$', {}), '<w:jc w:val="center"/>');
  if (t === 'mermaid') {
    return (b.dataset.code || '').split('\n').map(line =>
      paragraph(run(line === '' ? ' ' : line, { mono: true }), '<w:pStyle w:val="Code"/>')).join('');
  }
  if (t === 'hr') {
    return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D0D7DE"/></w:pBdr></w:pPr></w:p>';
  }
  if (t === 'table') return tableXml(b, ctx);
  if (t === 'callout') {
    const title = $('.callout-title', b) ? $('.callout-title', b).textContent : '';
    const body = $('.callout-body', b);
    let inner = title ? paragraph(run(title, { bold: true, color: '0969DA' }), '<w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>') : '';
    if (body) $$('.md-block', body).forEach(sb => { inner += blockToXml(sb, ctx); });
    return inner;
  }
  if (t === 'toc') {
    let inner = paragraph(run('目录', { bold: true }));
    $$('.toc-list a', b).forEach(a => { inner += paragraph(run(a.textContent, {})); });
    return inner;
  }
  if (t === 'frontmatter') return State.settings.export.frontMatter ? paragraph(run(b.dataset.src || '', { mono: true })) : '';
  if (t === 'footnote') {
    return paragraph(run('[' + (b.dataset.footnote || '') + '] ', { sup: true }) + collectRuns($('.block-content', b) || b, {}, ctx));
  }
  return paragraph(collectRuns(b, {}, ctx));
}

function tableXml(b, ctx){
  const table = $('table', b);
  if (!table) return '';
  const rows = $$('tr', table);
  if (!rows.length) return '';
  const cols = Math.max(1, $$('th,td', rows[0]).length);
  const colW = Math.floor(ctx.contentWidth / cols);
  const grid = '<w:tblGrid>' + Array(cols).fill('<w:gridCol w:w="' + colW + '"/>').join('') + '</w:tblGrid>';
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map(s => '<w:' + s + ' w:val="single" w:sz="4" w:space="0" w:color="D0D7DE"/>').join('');
  const trs = rows.map(tr => {
    const cells = $$('th,td', tr);
    const isHead = tr.parentElement && tr.parentElement.tagName === 'THEAD';
    return '<w:tr>' + cells.map(c => {
      const align = c.dataset.align || 'left';
      const shade = isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : '';
      return '<w:tc><w:tcPr><w:tcW w:w="' + colW + '" w:type="dxa"/>' + shade + '</w:tcPr>' +
        paragraph(collectRuns(c, { bold: isHead }, ctx), '<w:jc w:val="' + (align === 'center' ? 'center' : align === 'right' ? 'right' : 'left') + '"/>') +
        '</w:tc>';
    }).join('') + '</w:tr>';
  }).join('');
  return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>' + borders + '</w:tblBorders></w:tblPr>' + grid + trs + '</w:tbl>';
}

/* ---------- 图片收集：优先保留 PNG/JPEG/GIF 原始格式；WebP/SVG 等转 PNG ---------- */
const DOCX_IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif' };
function canvasToPng(img) {
  if (!(img.complete && img.naturalWidth > 0)) return Promise.resolve(null);
  try {
    // 超大图先等比缩到 4096px 内，避免 canvas 占用几十 MB 内存
    const maxPx = 4096;
    const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
    cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return new Promise(res => cv.toBlob(res, 'image/png'));
  } catch (e) { return Promise.resolve(null); }
}
function dataUrlBytes(src) {
  const m = /^data:(image\/(?:png|jpeg|jpg|gif));base64,([\s\S]+)$/i.exec(src);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { buf: u, type: m[1].toLowerCase() };
  } catch (e) { return null; }
}
async function imageToBlob(img) {
  const src = img.getAttribute('src') || '';
  const outW = img.naturalWidth || img.width || 800;
  const outH = img.naturalHeight || img.height || 600;
  let buf = null, type = '';
  const d = dataUrlBytes(src);
  if (d) { buf = d.buf; type = d.type; }
  if (!buf && /^blob:|^https?:/.test(src)) {
    try {
      const r = await fetch(src);
      if (r.ok) { const b = await r.blob(); buf = new Uint8Array(await b.arrayBuffer()); type = (b.type || '').toLowerCase(); }
    } catch (e) {}
  }
  if (!buf) {
    const b = await canvasToPng(img);
    if (!b) return null;
    buf = new Uint8Array(await b.arrayBuffer()); type = 'image/png';
  }
  let ext = DOCX_IMAGE_EXT[type];
  if (!ext) {
    const b = await canvasToPng(img);
    if (!b) return null;
    buf = new Uint8Array(await b.arrayBuffer()); ext = 'png'; type = 'image/png';
  }
  return { buf, ext, width: outW, height: outH };
}

async function collectImages(maxWidthEmu){
  const map = new Map();
  const idCounter = { n: 1 };
  let n = 0;
  for (const img of $$('#editor img')) {
    const src = img.getAttribute('src') || '';
    if (!src || map.has(src)) continue;
    const info = await imageToBlob(img);
    if (!info) continue;
    const nw = info.width || 800;
    const nh = info.height || 600;
    const zoom = (() => {
      const z = img.style.zoom;
      if (!z) return 1;
      const v = parseFloat(z);
      return Number.isFinite(v) ? (z.includes('%') ? v / 100 : v) : 1;
    })();
    let cx = nw * 9525 * zoom, cy = nh * 9525 * zoom;
    if (cx > maxWidthEmu) { cy = cy * (maxWidthEmu / cx); cx = maxWidthEmu; }
    n++;
    map.set(src, { relId: 'rIdImg' + n, file: 'image' + n + '.' + info.ext, buf: info.buf, cx, cy, id: idCounter.n });
  }
  return { map, idCounter };
}

/* ---------- 包装 ---------- */
function contentTypes(hasHeader, hasFooter){
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
    '<Default Extension="gif" ContentType="image/gif"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    (hasHeader ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') +
    (hasFooter ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') +
    '</Types>';
}

function rootRels(){
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
}

function docRels(images, hasHeader, hasFooter){
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    (hasHeader ? '<Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : '') +
    (hasFooter ? '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : '') +
    '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    Array.from(images.values()).map(i =>
      '<Relationship Id="' + i.relId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + i.file.replace(/^media\//, '') + '"/>'
    ).join('') +
    '</Relationships>';
}

function stylesXml(bodySize){
  const sz = Math.max(14, Math.min(48, Math.round(bodySize || 21)));
  const h = [];
  const sizes = { 1: 40, 2: 32, 3: 26, 4: 24, 5: 21, 6: 20 };
  for (let i = 1; i <= 6; i++) {
    h.push('<w:style w:type="paragraph" w:styleId="Heading' + i + '"><w:name w:val="heading ' + i + '"/>' +
      '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:outlineLvl w:val="' + (i - 1) + '"/></w:pPr>' +
      '<w:rPr><w:b/><w:bCs/><w:sz w:val="' + sizes[i] + '"/><w:szCs w:val="' + sizes[i] + '"/></w:rPr></w:style>');
  }
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:styles xmlns:w="' + W_NS + '">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/>' +
    '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    h.join('') +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D0D7DE"/></w:pBdr><w:spacing w:before="120" w:after="120"/><w:ind w:left="360"/></w:pPr>' +
    '<w:rPr><w:i/><w:iCs/><w:color w:val="57606A"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas"/><w:sz w:val="19"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:color w:val="808080"/><w:sz w:val="18"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:color w:val="808080"/><w:sz w:val="18"/></w:rPr></w:style>' +
    '</w:styles>';
}

function pageField(instr){
  const code = ' ' + instr + '  \\* MERGEFORMAT ';
  return '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
    '<w:r><w:instrText xml:space="preserve">' + code + '</w:instrText></w:r>' +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
    '<w:r><w:t>1</w:t></w:r>' +
    '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
}

// 页眉/页脚：支持 {page} / {pages} 占位，写成 Word 域，打印时会自动更新。
function hfXml(kind, text){
  const parts = String(text || '').split(/(\{page\}|\{pages\})/g);
  let runs = '';
  for (const p of parts) {
    if (p === '{page}') runs += pageField('PAGE');
    else if (p === '{pages}') runs += pageField('NUMPAGES');
    else if (p) runs += run(p, { size: 18, color: '808080' });
  }
  const jc = kind === 'hdr' ? 'right' : 'center';
  const style = kind === 'hdr' ? 'Header' : 'Footer';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:' + kind + ' xmlns:w="' + W_NS + '" xmlns:r="' + R_NS + '">' +
    paragraph(runs, '<w:pStyle w:val="' + style + '"/><w:jc w:val="' + jc + '"/>') + '</w:' + kind + '>';
}

function settingsXml(){
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:settings xmlns:w="' + W_NS + '">' +
    '<w:defaultTabStop w:val="420"/>' +
    '<w:updateFields w:val="true"/>' +
    '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
    '</w:settings>';
}

function pageSetup(){
  const paper = (State.settings.export.paper || 'A4').toUpperCase();
  const portrait = (State.settings.export.orientation || 'portrait') !== 'landscape';
  let w = 11906, h = 16838; // A4 twips
  if (paper === 'A3') { w = 16838; h = 23810; }
  else if (paper === 'LETTER') { w = 12240; h = 15840; }
  if (!portrait) { const t = w; w = h; h = t; }
  const margin = Math.max(20, Math.min(144, Number(State.settings.export.margin) || 64));
  const m = Math.round(margin * 20); // pt -> twips
  const bodySize = Math.max(14, Math.min(48, Math.round((Number(State.settings.export.fontSize) || 10.5) * 2)));
  const imgPct = Math.max(10, Math.min(100, Number(State.settings.export.imageWidth) || 100));
  return {
    w, h, m,
    contentWidth: w - m * 2,
    contentWidthEmu: (w - m * 2) * 635,
    imgMaxEmu: Math.round((w - m * 2) * 635 * imgPct / 100),
    bodySize,
    header: String(State.settings.export.header || '').trim(),
    footer: String(State.settings.export.footer || '').trim(),
  };
}

export async function buildDocx(){
  const page = pageSetup();
  const { map, idCounter } = await collectImages(page.imgMaxEmu);
  const ctx = { images: map, idCounter, contentWidth: page.contentWidth };
  let body = '';
  for (const b of topBlocks()) {
    try { body += blockToXml(b, ctx); } catch (e) { console.warn('[MarkEditor] docx 块导出跳过:', b.dataset.type, e); }
  }
  if (!body) body = paragraph('');
  const hasHeader = !!page.header, hasFooter = !!page.footer;
  const sect = '<w:sectPr>' +
    (hasHeader ? '<w:headerReference w:type="default" r:id="rIdHeader1"/>' : '') +
    (hasFooter ? '<w:footerReference w:type="default" r:id="rIdFooter1"/>' : '') +
    '<w:pgSz w:w="' + page.w + '" w:h="' + page.h + '"/>' +
    '<w:pgMar w:top="' + page.m + '" w:right="' + page.m + '" w:bottom="' + page.m + '" w:left="' + page.m + '" w:header="720" w:footer="720" w:gutter="0"/>' +
    '<w:cols w:space="720"/><w:docGrid w:linePitch="312"/></w:sectPr>';
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:document xmlns:w="' + W_NS + '" xmlns:r="' + R_NS + '" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
    '<w:body>' + body + sect + '</w:body></w:document>';
  const files = {
    '[Content_Types].xml': strToU8(contentTypes(hasHeader, hasFooter)),
    '_rels/.rels': strToU8(rootRels()),
    'word/document.xml': strToU8(doc),
    'word/styles.xml': strToU8(stylesXml(page.bodySize)),
    'word/settings.xml': strToU8(settingsXml()),
    'word/_rels/document.xml.rels': strToU8(docRels(map, hasHeader, hasFooter)),
  };
  if (hasHeader) files['word/header1.xml'] = strToU8(hfXml('hdr', page.header));
  if (hasFooter) files['word/footer1.xml'] = strToU8(hfXml('ftr', page.footer));
  for (const info of map.values()) files['word/media/' + info.file] = info.buf;
  return zipSync(files, { level: 6 });
}

export function docxFilename(){
  return (State.filename || 'untitled').replace(/\.(md|markdown|txt)$/i, '') + '.docx';
}
