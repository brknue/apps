'use strict';
/* CONVERT FROM PDF tools */
var pageOpt = { k: 'pages', type: 'pages', label: 'Pages', def: '' };
async function pagesToImages(f, o, v, mime, ext) {
  var d = await Pdf.openJs(f), idx = parsePages(o.pages, d.numPages, { unique: true }), out = [];
  for (var k = 0; k < idx.length; k++) {
    var i = idx[k], p = await d.getPage(i + 1), vp = p.getViewport({ scale: 1 });
    v.progress(k / idx.length, 'Rendering page ' + (i + 1));
    var c = await Pdf.render(p, safeScale(vp.width, vp.height, (+o.dpi || 150) / 72), { background: mime === 'image/png' && o.transparent ? 'rgba(0,0,0,0)' : '#ffffff', intent: 'print' });
    var blob = await canvasToBlob(c, mime, (+o.q || 90) / 100);
    if (mime === 'image/webp' && blob.type !== 'image/webp') { blob = await canvasToBlob(c, 'image/png'); ext = 'png'; }
    out.push(outFile(nameOf(f, '_p' + pad(i + 1, String(d.numPages).length), ext), blob));
    freeCanvas(c); p.cleanup(); await tick();
  }
  return { files: out, zipName: baseName(f.name) + '_' + ext };
}
var dpiOpt = { k: 'dpi', type: 'seg', label: 'Resolution', def: 150, options: [[72, '72 dpi (screen)'], [150, '150 dpi (normal)'], [220, '220 dpi (sharp)'], [300, '300 dpi (print)']] };
T({ id: 'pdf-to-jpg', cat: 'from', name: 'PDF to JPG', desc: 'Save every page (or chosen pages) as a JPG image.', kw: 'image picture photo convert pages export jpeg', action: 'Convert to JPG',
  opts: [pageOpt, dpiOpt, { k: 'q', type: 'range', label: 'Quality', def: 90, min: 30, max: 100, unit: '%' }],
  run: function (files, o, v) { return pagesToImages(files[0], o, v, 'image/jpeg', 'jpg'); } });
T({ id: 'pdf-to-png', cat: 'from', name: 'PDF to PNG', desc: 'Save pages as lossless PNG images, optionally with a transparent background.', kw: 'image picture lossless transparent export', action: 'Convert to PNG',
  opts: [pageOpt, dpiOpt, { k: 'transparent', type: 'check', label: 'Transparent background (where the page is empty)', def: false }],
  run: function (files, o, v) { return pagesToImages(files[0], o, v, 'image/png', 'png'); } });
T({ id: 'pdf-to-webp', cat: 'from', name: 'PDF to WEBP', desc: 'Save pages as small, modern WEBP images for websites.', kw: 'image web picture export small', action: 'Convert to WEBP',
  opts: [pageOpt, dpiOpt, { k: 'q', type: 'range', label: 'Quality', def: 85, min: 30, max: 100, unit: '%' }],
  run: function (files, o, v) { return pagesToImages(files[0], o, v, 'image/webp', 'webp'); } });

async function readParas(f, v, o) {
  var pages = await Pdf.allText(f, function (p, m) { v.progress(p * 0.6, m); }, { fonts: true });
  var all = []; pages.forEach(function (pg) { all = all.concat(pg.lines); });
  var body = Pdf.bodySize(all);
  return pages.map(function (pg) { return { index: pg.index, width: pg.width, height: pg.height, lines: pg.lines, paras: Pdf.toParagraphs(pg.lines, body) }; });
}
async function pageJpeg(f, i, dpi, q) {
  var d = await Pdf.openJs(f), p = await d.getPage(i + 1), vp = p.getViewport({ scale: 1 });
  var c = await Pdf.render(p, safeScale(vp.width, vp.height, dpi / 72), { intent: 'print' });
  var b = await canvasToBytes(c, 'image/jpeg', q || 0.85); freeCanvas(c); p.cleanup();
  return { bytes: b, w: vp.width, h: vp.height };
}
T({ id: 'pdf-to-word', cat: 'from', name: 'PDF to Word', desc: 'Convert a PDF into an editable Word (.docx) document.', kw: 'docx doc editable microsoft office convert edit text', action: 'Convert to Word',
  long: 'Turn a PDF into an editable Word document. Text, paragraphs, headings and bold text are rebuilt so you can edit them. Scanned pages (pictures of text) are added as images — CrbPDF does not use AI text recognition.',
  opts: [{ k: 'mode', type: 'seg', label: 'Result', def: 'text', options: [['text', 'Editable text'], ['layout', 'Exact look (page pictures)']] }, pageOpt],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = setOf(parsePages(o.pages, d.numPages)), paras = [];
    var vp1 = (await d.getPage(1)).getViewport({ scale: 1 });
    if (o.mode === 'layout') {
      var keys = Object.keys(idx).map(Number).sort(function (a, b) { return a - b; });
      for (var k = 0; k < keys.length; k++) { v.progress(k / keys.length, 'Page ' + (keys[k] + 1)); var im = await pageJpeg(f, keys[k], 150); paras.push({ image: { bytes: im.bytes, ext: 'jpeg', w: im.w, h: im.h }, pageBreakBefore: k > 0 }); }
      return [outFile(nameOf(f, '', 'docx'), await Office.writeDocx(paras, { pageW: vp1.width, pageH: vp1.height, margin: 0, title: baseName(f.name) }))];
    }
    var pages = await readParas(f, v), first = true;
    for (var pi = 0; pi < pages.length; pi++) {
      var pg = pages[pi]; if (!idx[pg.index]) continue;
      if (!pg.paras.length) { v.progress(0.6 + 0.3 * pi / pages.length, 'Adding scanned page ' + (pg.index + 1)); var img = await pageJpeg(f, pg.index, 150); var s = Math.min(1, 480 / img.w); paras.push({ image: { bytes: img.bytes, ext: 'jpeg', w: img.w * s, h: img.h * s }, pageBreakBefore: !first }); first = false; continue; }
      pg.paras.forEach(function (p, i) { paras.push({ text: p.bullet ? p.text.replace(/^([•●▪■◦\-–*·])\s+/, '') : p.text, level: p.level, bold: p.bold && !p.level, italic: p.italic, bullet: /^[•●▪■◦\-–*·]\s/.test(p.text), mono: p.mono, size: p.level ? null : (Math.abs(p.size - 11) > 1.5 ? Math.round(p.size) : null), pageBreakBefore: i === 0 && !first }); });
      first = false;
    }
    if (!paras.length) throw new Error('No pages selected.');
    v.progress(0.95, 'Writing .docx');
    return { files: [outFile(nameOf(f, '', 'docx'), await Office.writeDocx(paras, { pageW: vp1.width, pageH: vp1.height, title: baseName(f.name) }))], note: 'Tip: for a pixel-perfect copy choose “Exact look”.' };
  } });
T({ id: 'pdf-to-ppt', cat: 'from', name: 'PDF to PowerPoint', desc: 'Turn each PDF page into a PowerPoint (.pptx) slide.', kw: 'pptx slides presentation deck microsoft office keynote', action: 'Convert to PowerPoint',
  opts: [pageOpt, { k: 'dpi', type: 'seg', label: 'Slide quality', def: 150, options: [[110, 'Smaller file'], [150, 'Normal'], [220, 'Sharp']] }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = parsePages(o.pages, d.numPages), slides = [];
    for (var k = 0; k < idx.length; k++) { v.progress(k / idx.length, 'Slide ' + (k + 1) + ' of ' + idx.length); var im = await pageJpeg(f, idx[k], +o.dpi, 0.88); slides.push({ bytes: im.bytes, ext: 'jpeg', w: im.w, h: im.h }); }
    return [outFile(nameOf(f, '', 'pptx'), await Office.writePptx(slides, { title: baseName(f.name) }))];
  } });
T({ id: 'pdf-to-excel', cat: 'from', name: 'PDF to Excel', desc: 'Pull tables out of a PDF into an Excel (.xlsx) spreadsheet.', kw: 'xlsx spreadsheet table data extract sheet microsoft office', action: 'Convert to Excel',
  long: 'Rebuild tables from a PDF into an Excel workbook. Columns are detected from the position of the text. Works best on PDFs that were created digitally (not scans).',
  opts: [pageOpt, { k: 'sheets', type: 'seg', label: 'Sheets', def: 'page', options: [['page', 'One sheet per page'], ['one', 'Everything on one sheet']] }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = setOf(parsePages(o.pages, d.numPages));
    var pages = await Pdf.allText(f, function (p, m) { v.progress(p * 0.8, m); });
    var sheets = [], all = [];
    pages.forEach(function (pg) { if (!idx[pg.index]) return; var rows = Pdf.toTable(pg.lines, pg.width); if (o.sheets === 'one') { if (all.length) all.push([]); all = all.concat(rows); } else sheets.push({ name: 'Page ' + (pg.index + 1), rows: rows.length ? rows : [['(no text on this page)']] }); });
    if (o.sheets === 'one') sheets = [{ name: 'Data', rows: all.length ? all : [['(no text found)']] }];
    return { files: [outFile(nameOf(f, '', 'xlsx'), await Office.writeXlsx(sheets))], note: pages.every(function (p) { return !p.lines.length; }) ? 'No text was found — this looks like a scanned PDF. CrbPDF does not use AI text recognition.' : null };
  } });
T({ id: 'pdf-to-text', cat: 'from', name: 'PDF to Text', desc: 'Extract all the text from a PDF into a .txt file.', kw: 'txt extract copy text plain words content', action: 'Extract text',
  opts: [pageOpt, { k: 'layout', type: 'seg', label: 'Format', def: 'para', options: [['para', 'Paragraphs'], ['lines', 'Keep line breaks']] }, { k: 'sep', type: 'check', label: 'Mark page breaks', def: true }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = setOf(parsePages(o.pages, d.numPages)), pages = await readParas(f, v), txt = [];
    pages.forEach(function (pg) { if (!idx[pg.index]) return; var t = o.layout === 'lines' ? pg.lines.map(function (l) { return l.text; }).join('\n') : pg.paras.map(function (p) { return p.text; }).join('\n\n'); txt.push((o.sep ? '--- Page ' + (pg.index + 1) + ' ---\n' : '') + t); });
    var s = txt.join('\n\n');
    var pre = el('pre', { class: 'text' }, s.slice(0, 20000) + (s.length > 20000 ? '\n…' : ''));
    var copy = el('button', { class: 'btn sm', type: 'button', onclick: function () { navigator.clipboard.writeText(s).then(function () { UI.toast('Copied to clipboard'); }); } }, 'Copy all text');
    return { files: [outFile(nameOf(f, '', 'txt'), new Blob([s], { type: 'text/plain;charset=utf-8' }))], el: el('div', null, copy, pre), note: s.trim() ? s.split(/\s+/).filter(Boolean).length + ' words.' : 'No text found — this may be a scanned PDF (images only).' };
  } });
function parasToHtml(pages, idx) {
  var h = '';
  pages.forEach(function (pg) {
    if (idx && !idx[pg.index]) return;
    var inList = false;
    pg.paras.forEach(function (p) {
      var t = esc(p.text);
      if (p.bullet) { if (!inList) { h += '<ul>\n'; inList = true; } h += '<li>' + t.replace(/^([•●▪■◦\-–*·]|\d{1,3}[.)])\s+/, '') + '</li>\n'; return; }
      if (inList) { h += '</ul>\n'; inList = false; }
      if (p.level) h += '<h' + p.level + '>' + t + '</h' + p.level + '>\n';
      else h += '<p>' + (p.bold ? '<b>' + t + '</b>' : p.italic ? '<i>' + t + '</i>' : t) + '</p>\n';
    });
    if (inList) h += '</ul>\n';
    h += '<hr>\n';
  });
  return h;
}
T({ id: 'pdf-to-html', cat: 'from', name: 'PDF to HTML', desc: 'Convert a PDF into a single web page (.html) you can open in any browser.', kw: 'web page website html convert', action: 'Convert to HTML',
  opts: [pageOpt, { k: 'mode', type: 'seg', label: 'Content', def: 'text', options: [['text', 'Text (reflows on phones)'], ['images', 'Page pictures (exact look)'], ['both', 'Both']] }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), list = parsePages(o.pages, d.numPages), idx = setOf(list), body = '';
    if (o.mode !== 'images') body += parasToHtml(await readParas(f, v), idx);
    if (o.mode !== 'text') for (var k = 0; k < list.length; k++) { v.progress(0.6 + 0.4 * k / list.length, 'Page ' + (list[k] + 1)); var im = await pageJpeg(f, list[k], 130, 0.8); body += '<figure><img alt="Page ' + (list[k] + 1) + '" src="data:image/jpeg;base64,' + bytesToB64(im.bytes) + '"></figure>\n'; }
    var html = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(baseName(f.name)) + '</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:820px;margin:0 auto;padding:16px;color:#111}img{max-width:100%;box-shadow:0 1px 4px rgba(0,0,0,.2)}figure{margin:16px 0}hr{border:0;border-top:1px solid #ddd;margin:24px 0}</style></head><body>\n' + body + '</body></html>';
    return [outFile(nameOf(f, '', 'html'), new Blob([html], { type: 'text/html;charset=utf-8' }))];
  } });
function bytesToB64(b) { var s = ''; for (var i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); }
CRB.bytesToB64 = bytesToB64;
T({ id: 'pdf-to-md', cat: 'from', name: 'PDF to Markdown', desc: 'Convert a PDF to Markdown (.md) with headings and lists.', kw: 'markdown md notes obsidian github readme', action: 'Convert to Markdown',
  opts: [pageOpt],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = setOf(parsePages(o.pages, d.numPages)), pages = await readParas(f, v), md = [];
    pages.forEach(function (pg) { if (!idx[pg.index]) return; pg.paras.forEach(function (p) { var t = p.text.replace(/([*_`\\])/g, '\\$1'); if (p.level) md.push('#'.repeat(p.level) + ' ' + t); else if (p.bullet) md.push('- ' + t.replace(/^([•●▪■◦\-–*·]|\\[*-])\s+/, '')); else md.push(p.bold ? '**' + t + '**' : t); }); md.push('---'); });
    return [outFile(nameOf(f, '', 'md'), new Blob([md.join('\n\n')], { type: 'text/markdown;charset=utf-8' }))];
  } });
T({ id: 'pdf-to-csv', cat: 'from', name: 'PDF to CSV', desc: 'Extract table data from a PDF as CSV (comma-separated values).', kw: 'csv table data extract comma spreadsheet', action: 'Convert to CSV',
  opts: [pageOpt, { k: 'delim', type: 'seg', label: 'Separator', def: ',', options: [[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab']] }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = setOf(parsePages(o.pages, d.numPages)), pages = await Pdf.allText(f, v.progress), rows = [];
    pages.forEach(function (pg) { if (idx[pg.index]) rows = rows.concat(Pdf.toTable(pg.lines, pg.width)); });
    var q = function (c) { c = String(c); return /["\n\r,;\t]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
    var csv = '\ufeff' + rows.map(function (r) { return r.map(q).join(o.delim); }).join('\r\n');
    return [outFile(nameOf(f, '', 'csv'), new Blob([csv], { type: 'text/csv;charset=utf-8' }))];
  } });
T({ id: 'pdf-to-json', cat: 'from', name: 'PDF to JSON', desc: 'Export text, positions, fonts and document info as structured JSON — handy for developers.', kw: 'json data developer api structure export metadata', action: 'Export JSON',
  opts: [pageOpt, { k: 'detail', type: 'seg', label: 'Detail', def: 'lines', options: [['text', 'Text per page'], ['lines', 'Lines with positions'], ['words', 'Every text item']] }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = setOf(parsePages(o.pages, d.numPages)), md = await d.getMetadata(), out = { file: f.name, pageCount: d.numPages, info: md.info, pages: [] };
    for (var i = 1; i <= d.numPages; i++) {
      if (!idx[i - 1]) continue;
      var p = await d.getPage(i), t = await Pdf.textItems(p, { fonts: o.detail !== 'text' }), lines = Pdf.toLines(t.items);
      var pg = { number: i, width: Math.round(t.width * 100) / 100, height: Math.round(t.height * 100) / 100, text: lines.map(function (l) { return l.text; }).join('\n') };
      if (o.detail === 'lines') pg.lines = lines.map(function (l) { return { text: l.text, x: +l.x0.toFixed(2), y: +l.y.toFixed(2), size: +l.size.toFixed(2), bold: l.bold }; });
      if (o.detail === 'words') pg.items = t.items.map(function (it) { return { text: it.str, x: +it.x.toFixed(2), y: +it.y.toFixed(2), width: +it.w.toFixed(2), size: +it.size.toFixed(2), bold: it.bold, italic: it.italic }; });
      out.pages.push(pg); p.cleanup(); v.progress(i / d.numPages, 'Page ' + i);
    }
    return [outFile(nameOf(f, '', 'json'), new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }))];
  } });
T({ id: 'pdf-to-long-image', cat: 'from', name: 'PDF to long image', desc: 'Stitch all pages into one tall image — perfect for sharing in chats.', kw: 'stitch combine pages one image tall screenshot scroll', action: 'Create image',
  opts: [pageOpt, { k: 'width', type: 'seg', label: 'Image width', def: 1080, options: [[800, '800 px'], [1080, '1080 px'], [1600, '1600 px']] }, { k: 'gap', type: 'number', label: 'Gap between pages (px)', def: 12, min: 0, max: 200 }, { k: 'fmt', type: 'seg', label: 'Format', def: 'jpg', options: [['jpg', 'JPG'], ['png', 'PNG']] }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), idx = parsePages(o.pages, d.numPages), W = +o.width, gap = Math.max(0, +o.gap || 0), sizes = [];
    for (var k = 0; k < idx.length; k++) { var vp = (await d.getPage(idx[k] + 1)).getViewport({ scale: 1 }); sizes.push([vp.width, vp.height]); }
    var H = sizes.reduce(function (a, s) { return a + s[1] * W / s[0]; }, 0) + gap * (idx.length - 1), scale = 1;
    if (H > MAX_CANVAS_DIM || W * H > MAX_CANVAS_AREA) scale = Math.min(MAX_CANVAS_DIM / H, Math.sqrt(MAX_CANVAS_AREA / (W * H)));
    var c = newCanvas(W * scale, H * scale), g = c.getContext('2d'), y = 0;
    g.fillStyle = gap ? '#d9d9d9' : '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    for (var j = 0; j < idx.length; j++) {
      v.progress(j / idx.length, 'Page ' + (idx[j] + 1));
      var p = await d.getPage(idx[j] + 1), pc = await Pdf.render(p, (W * scale) / sizes[j][0]);
      g.drawImage(pc, 0, Math.round(y)); y += pc.height + gap * scale; freeCanvas(pc); p.cleanup();
    }
    var blob = await canvasToBlob(c, o.fmt === 'png' ? 'image/png' : 'image/jpeg', 0.88); freeCanvas(c);
    return { files: [outFile(nameOf(f, '_long', o.fmt), blob)], note: scale < 1 ? 'The image was made ' + Math.round(scale * 100) + '% smaller to stay within this device’s limits.' : null };
  } });

/* ---- PDF/A ---- */
function makeSrgbIcc() {
  var tags = [], s15 = function (v) { var n = Math.round(v * 65536); return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; };
  var u32 = function (n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; };
  var str = function (s) { return s.split('').map(function (c) { return c.charCodeAt(0); }); };
  var desc = (function () { var t = 'sRGB IEC61966-2.1'; var b = str('desc').concat([0, 0, 0, 0], u32(t.length + 1), str(t), [0], u32(0), u32(0), [0, 0, 0]); while (b.length < 8 + 4 + t.length + 1 + 8 + 3 + 67) b.push(0); return b; })();
  var text = str('text').concat([0, 0, 0, 0], str('No copyright, use freely'), [0]);
  var xyz = function (x, y, z) { return str('XYZ ').concat([0, 0, 0, 0], s15(x), s15(y), s15(z)); };
  var curv = str('curv').concat([0, 0, 0, 0], u32(1), [0x02, 0x33]);
  tags.push(['desc', desc], ['cprt', text], ['wtpt', xyz(0.9642, 1.0, 0.8249)], ['rXYZ', xyz(0.4361, 0.2225, 0.0139)], ['gXYZ', xyz(0.3851, 0.7169, 0.0971)], ['bXYZ', xyz(0.1431, 0.0606, 0.7141)], ['rTRC', curv], ['gTRC', curv], ['bTRC', curv]);
  var off = 128 + 4 + tags.length * 12, table = u32(tags.length), data = [];
  var shared = {};
  tags.forEach(function (t) {
    var key = t[1].join(',');
    if (shared[key] == null) { while ((off + data.length) % 4) data.push(0); shared[key] = off + data.length; data = data.concat(t[1]); }
    table = table.concat(str(t[0]), u32(shared[key]), u32(t[1].length));
  });
  while (data.length % 4) data.push(0);
  var size = 128 + table.length + data.length;
  var hdr = u32(size).concat(u32(0), [0x02, 0x10, 0, 0], str('mntr'), str('RGB '), str('XYZ '), [0x07, 0xE6, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0], str('acsp'), u32(0), u32(0), u32(0), u32(0), [0, 0, 0, 0, 0, 0, 0, 0], u32(0), s15(0.9642), s15(1.0), s15(0.8249), u32(0));
  while (hdr.length < 128) hdr.push(0);
  return new Uint8Array(hdr.concat(table, data));
}
function xmpDate(d) { return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
CRB.makePdfA = function (doc, part) {
  var ctx = doc.context, now = new Date(Math.floor(Date.now() / 1000) * 1000);
  removeJs(doc); removeAttachments(doc);
  var title = doc.getTitle() || 'Document', author = doc.getAuthor() || '';
  doc.setProducer('CrbPDF'); doc.setCreator('CrbPDF'); doc.setTitle(title); doc.setModificationDate(now);
  var created = doc.getCreationDate() || now; created = new Date(Math.floor(created.getTime() / 1000) * 1000); doc.setCreationDate(created);
  var x = function (s) { return CRB.xesc(s); };
  var xmp = '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdfaid:part>' + part + '</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance><dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">' + x(title) + '</rdf:li></rdf:Alt></dc:title>' + (author ? '<dc:creator><rdf:Seq><rdf:li>' + x(author) + '</rdf:li></rdf:Seq></dc:creator>' : '') + '<xmp:CreateDate>' + xmpDate(created) + '</xmp:CreateDate><xmp:ModifyDate>' + xmpDate(now) + '</xmp:ModifyDate><xmp:MetadataDate>' + xmpDate(now) + '</xmp:MetadataDate><xmp:CreatorTool>CrbPDF</xmp:CreatorTool><pdf:Producer>CrbPDF</pdf:Producer></rdf:Description></rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>';
  var meta = ctx.stream(new TextEncoder().encode(xmp), { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PN('Metadata'), ctx.register(meta));
  var icc = ctx.flateStream(makeSrgbIcc(), { N: 3 });
  var oi = ctx.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', RegistryName: PL.PDFString.of('http://www.color.org'), Info: PL.PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: ctx.register(icc) });
  oi.set(PN('OutputConditionIdentifier'), PL.PDFString.of('sRGB IEC61966-2.1'));
  doc.catalog.set(PN('OutputIntents'), ctx.obj([ctx.register(oi)]));
  // annotations must be printable and not hidden
  doc.getPages().forEach(function (p) {
    var a = p.node.lookup(PN('Annots')); if (!(a instanceof PL.PDFArray)) return;
    a.asArray().forEach(function (r) { var d = ctx.lookup(r); if (d instanceof PL.PDFDict) { var f = numOf(d.lookup(PN('F')), 0); d.set(PN('F'), PL.PDFNumber.of((f | 4) & ~(1 | 2 | 32 | 256))); } });
    p.node.delete(PN('AA'));
  });
  var af = doc.catalog.lookup(PN('AcroForm')); if (af instanceof PL.PDFDict) af.delete(PN('NeedAppearances'));
  var id = bytesHex(randomBytes(16)); ctx.trailerInfo.ID = ctx.obj([PL.PDFHexString.of(id), PL.PDFHexString.of(id)]);
};
async function unembeddedFonts(doc) {
  var ctx = doc.context, bad = {};
  ctx.enumerateIndirectObjects().forEach(function (p) {
    var d = p[1]; if (!(d instanceof PL.PDFDict) || d.lookup(PN('Type')) !== PN('Font')) return;
    var st = d.lookup(PN('Subtype')); if (st === PN('Type3')) return;
    var fd = d.lookup(PN('FontDescriptor'));
    if (st === PN('Type0')) { var df = d.lookup(PN('DescendantFonts')); var d0 = df instanceof PL.PDFArray ? df.lookup(0) : null; fd = d0 instanceof PL.PDFDict ? d0.lookup(PN('FontDescriptor')) : null; }
    var emb = fd instanceof PL.PDFDict && (fd.get(PN('FontFile')) || fd.get(PN('FontFile2')) || fd.get(PN('FontFile3')));
    if (!emb) { var bn = d.lookup(PN('BaseFont')); bad[bn ? bn.asString().slice(1) : 'unknown'] = 1; }
  });
  return Object.keys(bad);
}
T({ id: 'pdf-to-pdfa', cat: 'from', name: 'PDF to PDF/A', desc: 'Convert to PDF/A for long-term archiving (ISO 19005).', kw: 'archive archival iso 19005 pdfa long term preservation government', action: 'Convert to PDF/A',
  long: 'Create a PDF/A-2b file for long-term archiving: colour profile, archive metadata and ID are added, scripts and attachments are removed. If the PDF uses fonts that are not embedded, choose “Strict” so every page is preserved exactly.',
  opts: [{ k: 'mode', type: 'seg', label: 'Method', def: 'keep', options: [['keep', 'Keep text (PDF/A-2b)'], ['strict', 'Strict — pages as images (always compliant)']] }, { k: 'dpi', type: 'range', label: 'Image resolution', def: 200, min: 100, max: 300, step: 10, unit: ' dpi', show: function (o) { return o.mode === 'strict'; } }],
  run: async function (files, o, v) {
    var f = files[0], doc, note = 'PDF/A-2b metadata, sRGB output intent and document ID added.';
    if (o.mode === 'strict') { doc = await Pdf.rasterize(f, { dpi: +o.dpi, quality: 0.9 }, function (p, m) { v.progress(p * 0.9, m); }); var src = await Pdf.openLib(f); Pdf.copyInfo(src, doc); }
    else {
      doc = await Pdf.openLib(f);
      var missing = await unembeddedFonts(doc);
      if (missing.length) note += ' Warning: ' + missing.length + ' font(s) are not embedded (' + missing.slice(0, 4).join(', ') + (missing.length > 4 ? '…' : '') + '), which PDF/A does not allow — use the Strict method for a fully compliant file.';
    }
    CRB.makePdfA(doc, 2);
    await Pdf.gc(doc);
    return { files: [outFile(nameOf(f, '_pdfa'), await Pdf.save(doc, { updateFieldAppearances: false }))], note: note };
  } });

/* ---- extract images ---- */
T({ id: 'extract-images', cat: 'from', name: 'Extract images', desc: 'Save every picture embedded in a PDF as separate image files.', kw: 'pictures photos images export save get embedded graphics', action: 'Extract images',
  opts: [pageOpt, { k: 'fmt', type: 'seg', label: 'Save as', def: 'png', options: [['png', 'PNG (lossless)'], ['jpg', 'JPG (smaller)']] }, { k: 'min', type: 'number', label: 'Skip images smaller than (px)', def: 40, min: 0 }],
  run: async function (files, o, v) {
    var f = files[0], lib = await Pdf.lib(), d = await Pdf.openJs(f), idx = parsePages(o.pages, d.numPages, { unique: true }), out = [], seen = {}, n = 0;
    var OPS = lib.OPS;
    for (var k = 0; k < idx.length; k++) {
      var p = await d.getPage(idx[k] + 1); v.progress(k / idx.length, 'Scanning page ' + (idx[k] + 1));
      var ops = await p.getOperatorList();
      for (var i = 0; i < ops.fnArray.length; i++) {
        var fn = ops.fnArray[i], img = null, id = null;
        if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) {
          id = ops.argsArray[i][0]; if (seen[id]) continue; seen[id] = 1;
          var store = id.indexOf('g_') === 0 ? p.commonObjs : p.objs;
          img = await new Promise(function (res) { try { store.get(id, res); } catch (e) { res(null); } setTimeout(function () { res(null); }, 5000); });
        } else if (fn === OPS.paintInlineImageXObject) img = ops.argsArray[i][0];
        if (!img) continue;
        var w = img.width, h = img.height; if (!w || !h || Math.max(w, h) < (+o.min || 0)) continue;
        var c = newCanvas(w, h), g = c.getContext('2d');
        if (img.bitmap) g.drawImage(img.bitmap, 0, 0);
        else if (img.data) {
          var id2 = g.createImageData(w, h), px = id2.data, src = img.data;
          if (img.kind === 3) px.set(src.subarray(0, px.length));
          else if (img.kind === 2) { for (var a = 0, b = 0; a < w * h; a++, b += 3) { px[a * 4] = src[b]; px[a * 4 + 1] = src[b + 1]; px[a * 4 + 2] = src[b + 2]; px[a * 4 + 3] = 255; } }
          else if (img.kind === 1) { var rowB = (w + 7) >> 3; for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var bit = (src[y * rowB + (x >> 3)] >> (7 - (x & 7))) & 1, q = (y * w + x) * 4, val = bit ? 255 : 0; px[q] = px[q + 1] = px[q + 2] = val; px[q + 3] = 255; } }
          else continue;
          g.putImageData(id2, 0, 0);
        } else continue;
        if (o.fmt === 'jpg') { var c2 = newCanvas(w, h), g2 = c2.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, w, h); g2.drawImage(c, 0, 0); freeCanvas(c); c = c2; }
        n++;
        out.push(outFile(nameOf(f, '_p' + (idx[k] + 1) + '_img' + n, o.fmt), await canvasToBlob(c, o.fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.92)));
        freeCanvas(c);
      }
      p.cleanup();
    }
    if (!out.length) return { title: 'No images found', note: 'This PDF has no embedded pictures' + (+o.min ? ' larger than ' + o.min + ' px' : '') + '.', files: [] };
    return { files: out, zipName: baseName(f.name) + '_images', note: out.length + ' image(s) found.' };
  } });
T({ id: 'pdf-to-epub', cat: 'from', name: 'PDF to EPUB', desc: 'Turn a PDF into a reflowable e-book for phones and e-readers.', kw: 'ebook e-book kindle kobo reader epub convert', action: 'Convert to EPUB',
  opts: [{ k: 'title', type: 'text', label: 'Book title', def: '', placeholder: 'Uses the PDF title if empty' }, { k: 'author', type: 'text', label: 'Author', def: '' }],
  run: async function (files, o, v) {
    var f = files[0], pages = await readParas(f, v), src = await Pdf.openLib(f);
    var title = (o.title || src.getTitle() || baseName(f.name)).trim(), chapters = [], cur = null;
    pages.forEach(function (pg) {
      pg.paras.forEach(function (p) {
        if (p.level === 1 || !cur || (cur.count > 60 && p.level)) { cur = { title: p.level ? p.text.slice(0, 80) : (chapters.length ? 'Part ' + (chapters.length + 1) : title), html: '', count: 0 }; chapters.push(cur); }
        cur.html += p.level ? '<h' + Math.min(3, p.level) + '>' + CRB.xesc(p.text) + '</h' + Math.min(3, p.level) + '>' : '<p>' + CRB.xesc(p.text) + '</p>';
        cur.count++;
      });
    });
    if (!chapters.length) throw new Error('No text found in this PDF (it may be scanned images).');
    return [outFile(safeName(title) + '.epub', await Office.writeEpub(chapters, { title: title, author: o.author || src.getAuthor() || '' }))];
  } });
