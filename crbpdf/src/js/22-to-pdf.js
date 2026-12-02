'use strict';
/* CONVERT TO PDF tools */
function defaultPaper() { var l = (navigator.language || '').toLowerCase(); return /^(en-us|en-ca|es-mx|fil|en-ph)/.test(l) ? 'Letter' : 'A4'; }
CRB.defaultPaper = defaultPaper;
function flowOpts(extra, o2) {
  o2 = o2 || {};
  return [{ k: 'size', type: 'select', label: 'Page size', def: o2.docSize ? 'doc' : defaultPaper(), options: pageSizeOptions(o2.docSize ? [['doc', 'Same as the document']] : []) },
    { k: 'orient', type: 'seg', label: 'Orientation', def: o2.orient || 'portrait', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']].concat(o2.auto ? [['auto', 'Automatic']] : []), show: function (o) { return o.size !== 'doc'; } },
    { k: 'margin', type: 'number', label: 'Margins (mm)', def: o2.margin != null ? o2.margin : 20, min: 0, max: 80, show: function (o) { return o.size !== 'doc'; } },
    { k: 'fs', type: 'number', label: 'Font size (pt)', def: o2.fs || 11, min: 5, max: 40 },
    { k: 'nums', type: 'check', label: 'Add page numbers', def: false }].concat(extra || []);
}
function flowPage(o, landscapeHint) {
  var s = (PAGE_SIZES[o.size] || PAGE_SIZES.A4).slice();
  var land = o.orient === 'landscape' || (o.orient === 'auto' && landscapeHint);
  if (land) s = [s[1], s[0]];
  return { size: s, margin: mm2pt(o.margin == null ? 20 : +o.margin), fontSize: +o.fs || 11, pageNumbers: !!o.nums };
}
CRB.flowOpts = flowOpts; CRB.flowPage = flowPage;
async function eachFile(files, v, fn) {
  var out = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i];
    var sub = function (p, m) { v.progress((i + clamp(p, 0, 1)) / files.length, (files.length > 1 ? f.name + ': ' : '') + (m || '')); };
    sub(0, 'Reading');
    var doc = await fn(f, sub);
    out.push(await UI.pdfOut(doc, nameOf(f, '', 'pdf')));
  }
  return out;
}

/* ---- images ---- */
async function imagesToPdf(entries, o, v, filterFn) {
  var doc = await Pdf.newDoc(), docs = [], outs = [];
  var marginPt = { none: 0, small: mm2pt(8), big: mm2pt(20) }[o.margin] || 0;
  for (var i = 0; i < entries.length; i++) {
    var f = entries[i];
    v.progress(i / entries.length, 'Adding ' + f.name);
    if (!o.merge && i > 0) { docs.push(doc); doc = await Pdf.newDoc(); }
    var e;
    try { e = await embedAnyImage(doc, f.bytes, f.name, { filter: filterFn, jpeg: o.jpeg, quality: o.quality, svgScale: 4, maxScale: 1 }); }
    catch (err) { throw new Error('“' + f.name + '” could not be read' + (/heic|heif/i.test(f.name) ? ' — HEIC photos only open in Safari. On other devices convert them to JPG first.' : '.')); }
    var iw = e.width * 0.75, ih = e.height * 0.75, W, H;
    if (o.size === 'fit') { W = iw + marginPt * 2; H = ih + marginPt * 2; }
    else {
      var s = PAGE_SIZES[o.size] || PAGE_SIZES.A4; W = s[0]; H = s[1];
      var land = o.orient === 'landscape' || (o.orient === 'auto' && e.width > e.height);
      if (land) { W = s[1]; H = s[0]; }
    }
    var aw = W - marginPt * 2, ah = H - marginPt * 2, sc = o.size === 'fit' ? 1 : (o.fill ? Math.max(aw / iw, ah / ih) : Math.min(aw / iw, ah / ih));
    if (o.size !== 'fit' && !o.fill && !o.enlarge) sc = Math.min(sc, 1 / 0.75 * 0.75 * Math.max(1, sc)); // allow enlarging small images to fit
    var dw = iw * sc, dh = ih * sc;
    var page = doc.addPage([W, H]);
    page.drawImage(e.img, { x: (W - dw) / 2, y: (H - dh) / 2, width: dw, height: dh });
    await tick();
  }
  docs.push(doc);
  for (var d = 0; d < docs.length; d++) outs.push(await UI.pdfOut(docs[d], o.merge ? (entries.length > 1 ? 'images.pdf' : nameOf(entries[0], '')) : nameOf(entries[d], '')));
  return outs;
}
T({ id: 'jpg-to-pdf', cat: 'to', name: 'JPG to PDF', desc: 'Turn photos and images (JPG, PNG, WEBP, GIF, BMP, SVG) into a PDF.', kw: 'image picture photo png webp gif bmp svg heic convert images to pdf', accept: IMG_ACCEPT, multiple: true, action: 'Convert to PDF',
  opts: [{ k: 'size', type: 'select', label: 'Page size', def: 'A4', options: pageSizeOptions([['fit', 'Same as image']]) },
    { k: 'orient', type: 'seg', label: 'Orientation', def: 'auto', options: [['auto', 'Automatic'], ['portrait', 'Portrait'], ['landscape', 'Landscape']], show: function (o) { return o.size !== 'fit'; } },
    { k: 'margin', type: 'seg', label: 'Margin', def: 'small', options: [['none', 'None'], ['small', 'Small'], ['big', 'Big']] },
    { k: 'fill', type: 'check', label: 'Fill the whole page (crop edges)', def: false, show: function (o) { return o.size !== 'fit'; } },
    { k: 'merge', type: 'check', label: 'Put all images in one PDF', def: true }],
  run: function (files, o, v) { return imagesToPdf(files, o, v); } });
T({ id: 'scan-to-pdf', cat: 'to', name: 'Scan to PDF', desc: 'Use your phone or tablet camera to scan paper documents into a clean PDF.', kw: 'camera photo document scanner capture paper receipt', accept: IMG_ACCEPT, multiple: true, camera: true, action: 'Create PDF',
  opts: [{ k: 'filter', type: 'seg', label: 'Look', def: 'scan', options: [['scan', 'Document (whiter paper)'], ['enhance', 'Enhanced colour'], ['gray', 'Grayscale'], ['bw', 'Black & white'], ['none', 'Original']] },
    { k: 'size', type: 'select', label: 'Page size', def: defaultPaper(), options: pageSizeOptions([['fit', 'Same as photo']]) },
    { k: 'quality', type: 'range', label: 'Quality', def: 80, min: 40, max: 95, unit: '%' }],
  run: function (files, o, v) {
    var fl = { scan: function (g, w, h) { applyFilter(g, w, h, Px.scan); }, enhance: function (g, w, h) { applyFilter(g, w, h, Px.autoContrast); }, gray: function (g, w, h) { applyFilter(g, w, h, function (d) { Px.gray(d); Px.autoContrast(d); }); }, bw: function (g, w, h) { applyFilter(g, w, h, function (d) { Px.threshold(d, Px.otsu(d)); }); }, none: null }[o.filter];
    return imagesToPdf(files, { size: o.size, orient: 'auto', margin: 'none', merge: true, jpeg: true, quality: (+o.quality) / 100 }, v, fl).then(function (r) { r[0].name = 'scan_' + dateStr() + '.pdf'; return r; });
  } });
T({ id: 'svg-to-pdf', cat: 'to', name: 'SVG to PDF', desc: 'Convert SVG vector graphics to sharp, print-ready PDF pages.', kw: 'vector graphic logo illustration', accept: '.svg,image/svg+xml', multiple: true, action: 'Convert',
  opts: [{ k: 'merge', type: 'check', label: 'Put all files in one PDF', def: false }],
  run: function (files, o, v) { return imagesToPdf(files, { size: 'fit', margin: 'none', merge: o.merge }, v); } });

/* ---- documents ---- */
T({ id: 'word-to-pdf', cat: 'to', name: 'Word to PDF', desc: 'Convert DOCX documents to PDF — headings, lists, tables, images and page size are kept.', kw: 'docx doc microsoft office document convert', accept: '.docx', multiple: true, action: 'Convert to PDF',
  long: 'Convert Word (.docx) documents to PDF on your device. Text, headings, bold/italic, lists, tables, images, colours and page size are kept. Very complex layouts (text boxes, columns, footnotes) are simplified.',
  opts: flowOpts([], { docSize: true }),
  run: function (files, o, v) {
    return eachFile(files, v, async function (f, p) {
      var r = await Office.docxToBlocks(f.bytes);
      var opt = flowPage(o);
      if (o.size === 'doc') { if (r.page.size) opt.size = r.page.size; else opt.size = PAGE_SIZES[defaultPaper()]; if (r.page.margin) { opt.marginTop = r.page.margin.t; opt.marginBottom = r.page.margin.b; opt.marginLeft = r.page.margin.l; opt.marginRight = r.page.margin.r; } else opt.margin = 72; }
      opt.fontSize = +o.fs || r.fontSize || 11;
      opt.title = baseName(f.name);
      return Flow.render(r.blocks, opt, p);
    });
  } });
T({ id: 'excel-to-pdf', cat: 'to', name: 'Excel to PDF', desc: 'Convert XLSX spreadsheets to neat PDF tables, one section per sheet.', kw: 'xlsx xls spreadsheet sheet table microsoft office', accept: '.xlsx,.xlsm', multiple: true, action: 'Convert to PDF',
  opts: flowOpts([{ k: 'header', type: 'check', label: 'First row is a header', def: true }, { k: 'hidden', type: 'check', label: 'Include hidden sheets', def: false }, { k: 'names', type: 'check', label: 'Show sheet names', def: true }], { orient: 'auto', auto: true, margin: 12, fs: 9 }),
  run: function (files, o, v) {
    return eachFile(files, v, async function (f, p) {
      var sheets = (await Office.readXlsx(f.bytes)).filter(function (s) { return o.hidden || !s.state || s.state === 'visible'; });
      var blocks = [], wide = false;
      sheets.forEach(function (s, i) {
        if (i > 0) blocks.push({ type: 'pb' });
        if (o.names) blocks.push({ type: 'h', level: 3, runs: [{ t: s.name }] });
        if (!s.rows.length) { blocks.push({ type: 'p', runs: [{ t: '(empty sheet)', i: true, c: '#777777' }] }); return; }
        if (s.rows[0].length > 6) wide = true;
        blocks.push({ type: 'table', header: o.header ? 1 : 0, rows: s.rows.map(function (r) { return r.map(function (c) { return { runs: [{ t: c.v }], num: c.num }; }); }) });
      });
      if (!blocks.length) throw new Error('No visible sheets with data.');
      var opt = flowPage(o, wide); opt.title = baseName(f.name);
      return Flow.render(blocks, opt, p);
    });
  } });
T({ id: 'ppt-to-pdf', cat: 'to', name: 'PowerPoint to PDF', desc: 'Convert PPTX presentations to PDF, one slide per page with text, shapes and pictures.', kw: 'pptx ppt slides presentation deck microsoft office keynote', accept: '.pptx', multiple: true, action: 'Convert to PDF',
  long: 'Convert PowerPoint (.pptx) slides to PDF on your device. Text, pictures, shapes, tables and backgrounds are placed where they are on the slide. Charts, SmartArt, animations and special fonts are simplified.',
  run: function (files, o, v) { return eachFile(files, v, function (f, p) { return Office.pptxToPdf(f.bytes, p); }); } });
T({ id: 'html-to-pdf', cat: 'to', name: 'HTML to PDF', desc: 'Convert an HTML file — or HTML you paste — into a clean PDF document.', kw: 'web page website html htm code', accept: '.html,.htm,.xhtml', multiple: true, min: 0, action: 'Convert to PDF',
  long: 'Convert .html files or pasted HTML into a PDF. Headings, paragraphs, lists, tables, links and embedded images are kept. For privacy, nothing is downloaded from the internet, so pictures must be embedded in the HTML.',
  opts: flowOpts([{ k: 'html', type: 'textarea', label: 'Or paste HTML here', def: '', placeholder: '<h1>Title</h1><p>Hello…</p>' }]),
  run: async function (files, o, v) {
    if (!files.length && !String(o.html || '').trim()) throw new Error('Choose an HTML file or paste some HTML.');
    if (!files.length) { var b = await Flow.fromHtml(o.html); var doc = await Flow.render(b, flowPage(o), v.progress); return [await UI.pdfOut(doc, 'html.pdf')]; }
    return eachFile(files, v, async function (f, p) { var dom = new DOMParser().parseFromString(decodeText(f.bytes), 'text/html'); var opt = flowPage(o); opt.title = (dom.title || baseName(f.name)); return Flow.render(await Flow.fromHtml(dom), opt, p); });
  } });
T({ id: 'txt-to-pdf', cat: 'to', name: 'Text to PDF', desc: 'Convert plain .txt files to PDF with the font and layout you like.', kw: 'txt plain text notepad log convert', accept: '.txt,.text,.log,text/plain', multiple: true, action: 'Convert to PDF',
  opts: flowOpts([{ k: 'font', type: 'seg', label: 'Font', def: 'sans', options: [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Monospace']] }]),
  run: function (files, o, v) {
    return eachFile(files, v, async function (f, p) { var opt = flowPage(o); opt.serif = o.font === 'serif'; opt.title = baseName(f.name); return Flow.render(Flow.fromText(decodeText(f.bytes), { mono: o.font === 'mono' }), opt, p); });
  } });
T({ id: 'md-to-pdf', cat: 'to', name: 'Markdown to PDF', desc: 'Turn Markdown (.md) notes and READMEs into nicely formatted PDFs.', kw: 'markdown md readme notes github', accept: '.md,.markdown,.mdown,text/markdown', multiple: true, min: 0, action: 'Convert to PDF',
  opts: flowOpts([{ k: 'md', type: 'textarea', label: 'Or paste Markdown here', def: '', placeholder: '# Title\n\nSome **bold** text…' }]),
  run: async function (files, o, v) {
    if (!files.length && !String(o.md || '').trim()) throw new Error('Choose a Markdown file or paste some Markdown.');
    if (!files.length) return [await UI.pdfOut(await Flow.render(await Flow.fromHtml(Flow.mdToHtml(o.md)), flowPage(o), v.progress), 'markdown.pdf')];
    return eachFile(files, v, async function (f, p) { var opt = flowPage(o); opt.title = baseName(f.name); return Flow.render(await Flow.fromHtml(Flow.mdToHtml(decodeText(f.bytes))), opt, p); });
  } });
T({ id: 'csv-to-pdf', cat: 'to', name: 'CSV to PDF', desc: 'Turn CSV / TSV data into a readable PDF table.', kw: 'csv tsv table data comma separated spreadsheet', accept: '.csv,.tsv,text/csv', multiple: true, action: 'Convert to PDF',
  opts: flowOpts([{ k: 'header', type: 'check', label: 'First row is a header', def: true }], { orient: 'auto', auto: true, margin: 12, fs: 9 }),
  run: function (files, o, v) {
    return eachFile(files, v, async function (f, p) { var b = Flow.fromCsv(decodeText(f.bytes), { header: o.header }); var wide = b[0].rows[0] && b[0].rows[0].length > 6; if (!b[0].rows.length) throw new Error(f.name + ' is empty.'); var opt = flowPage(o, wide); opt.title = baseName(f.name); return Flow.render(b, opt, p); });
  } });
T({ id: 'rtf-to-pdf', cat: 'to', name: 'RTF to PDF', desc: 'Convert Rich Text Format (.rtf) documents to PDF.', kw: 'rtf rich text wordpad', accept: '.rtf,application/rtf,text/rtf', multiple: true, action: 'Convert to PDF',
  opts: flowOpts(),
  run: function (files, o, v) { return eachFile(files, v, async function (f, p) { var opt = flowPage(o); opt.title = baseName(f.name); return Flow.render(Flow.fromRtf(new TextDecoder('latin1').decode(f.bytes)), opt, p); }); } });
var CODE_EXT = '.js,.mjs,.ts,.tsx,.jsx,.py,.java,.c,.h,.cpp,.hpp,.cc,.cs,.go,.rs,.rb,.php,.swift,.kt,.kts,.scala,.sh,.bash,.ps1,.bat,.cmd,.sql,.css,.scss,.less,.html,.htm,.xml,.json,.yaml,.yml,.toml,.ini,.cfg,.conf,.lua,.luau,.r,.m,.pl,.dart,.vue,.svelte,.ino,.gradle,.dockerfile,.makefile,.txt,.md,.log,.env.example';
T({ id: 'code-to-pdf', cat: 'to', name: 'Code to PDF', desc: 'Print source code files to PDF in a monospace font with line numbers.', kw: 'source code programming print listing javascript python java c', accept: CODE_EXT, acceptLabel: 'source code & text files', multiple: true, action: 'Convert to PDF',
  opts: flowOpts([{ k: 'ln', type: 'check', label: 'Line numbers', def: true }, { k: 'head', type: 'check', label: 'File name at the top of each page', def: true }], { fs: 8.5, margin: 12, orient: 'portrait' }),
  run: function (files, o, v) { return eachFile(files, v, async function (f, p) { var opt = flowPage(o); opt.lineHeight = 1.25; if (o.head) opt.headerText = f.name; opt.title = f.name; return Flow.render(Flow.fromText(decodeText(f.bytes), { mono: true, lineNumbers: o.ln }), opt, p); }); } });
T({ id: 'epub-to-pdf', cat: 'to', name: 'EPUB to PDF', desc: 'Convert e-books (.epub) to PDF with chapters, text and pictures.', kw: 'ebook e-book book kindle reader epub', accept: '.epub,application/epub+zip', multiple: true, action: 'Convert to PDF',
  opts: flowOpts([], { fs: 11 }),
  run: function (files, o, v) { return eachFile(files, v, async function (f, p) { var r = await Office.epubToBlocks(f.bytes, p); var opt = flowPage(o); opt.serif = true; opt.title = r.title || baseName(f.name); return Flow.render(r.blocks, opt, function (x, m) { p(0.5 + x / 2, m); }); }); } });
T({ id: 'eml-to-pdf', cat: 'to', name: 'Email to PDF', desc: 'Save .eml email messages as PDF, with sender, date, subject and body.', kw: 'email eml mail message outlook gmail thunderbird', accept: '.eml,message/rfc822', multiple: true, action: 'Convert to PDF',
  opts: flowOpts(),
  run: function (files, o, v) { return eachFile(files, v, async function (f, p) { var opt = flowPage(o); opt.title = baseName(f.name); return Flow.render(await Flow.fromEml(f.bytes), opt, p); }); } });
function prettyXml(s) {
  var d = new DOMParser().parseFromString(s, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) return s;
  var out = '';
  (function walk(n, ind) {
    if (n.nodeType === 3) { var t = n.nodeValue.trim(); if (t) out += ind + t + '\n'; return; }
    if (n.nodeType === 8) { out += ind + '<' + '!--' + n.nodeValue + '--' + '>\n'; return; }
    if (n.nodeType !== 1) return;
    var attrs = Array.prototype.map.call(n.attributes, function (a) { return ' ' + a.name + '="' + a.value + '"'; }).join('');
    var kids = Array.prototype.filter.call(n.childNodes, function (c) { return c.nodeType === 1 || (c.nodeType === 3 && c.nodeValue.trim()) || c.nodeType === 8; });
    if (!kids.length) { out += ind + '<' + n.nodeName + attrs + '/>\n'; return; }
    if (kids.length === 1 && kids[0].nodeType === 3) { out += ind + '<' + n.nodeName + attrs + '>' + kids[0].nodeValue.trim() + '</' + n.nodeName + '>\n'; return; }
    out += ind + '<' + n.nodeName + attrs + '>\n'; kids.forEach(function (c) { walk(c, ind + '  '); }); out += ind + '</' + n.nodeName + '>\n';
  })(d.documentElement, '');
  return out;
}
T({ id: 'json-to-pdf', cat: 'to', name: 'JSON / XML to PDF', desc: 'Pretty-print JSON or XML data into a readable PDF.', kw: 'json xml data api config pretty print', accept: '.json,.xml,.geojson,.svg,application/json,application/xml,text/xml', multiple: true, action: 'Convert to PDF',
  opts: flowOpts([{ k: 'ln', type: 'check', label: 'Line numbers', def: false }], { fs: 9, margin: 14 }),
  run: function (files, o, v) {
    return eachFile(files, v, async function (f, p) {
      var t = decodeText(f.bytes), pretty = t;
      if (/json$/i.test(extOf(f.name)) || /^\s*[\[{]/.test(t)) { try { pretty = JSON.stringify(JSON.parse(t), null, 2); } catch (e) { throw new Error(f.name + ' is not valid JSON: ' + e.message); } }
      else pretty = prettyXml(t);
      var opt = flowPage(o); opt.lineHeight = 1.25; opt.headerText = f.name; opt.title = f.name;
      return Flow.render(Flow.fromText(pretty, { mono: true, lineNumbers: o.ln }), opt, p);
    });
  } });
