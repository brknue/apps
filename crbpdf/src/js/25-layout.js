'use strict';
/* PAGE LAYOUT tools */
CRB.editorTool({ id: 'crop', cat: 'layout', name: 'Crop PDF', desc: 'Trim the edges of pages — drag a box around the part to keep.', kw: 'trim cut edges margins cropbox remove white border' },
  { tools: ['crop'], tool: 'crop', noStyle: true, hint: 'Drag a box around the area to keep (tap for a default box). Move it or resize it with the blue dot.',
    onReady: function (ed, view) {
      var S = ed.sizes[0]; ed.addObj({ page: 0, type: 'crop', x: S[0] * 0.05, y: S[1] * 0.05, w: S[0] * 0.9, h: S[1] * 0.9 });
      var all = el('input', { type: 'checkbox', checked: true });
      view.body.insertBefore(el('label', { class: 'chk', style: { marginTop: '10px' } }, all, 'Use the same crop for all pages (otherwise only pages where you drew a box)'), view.body.lastChild);
      ed._all = all;
    },
    validate: function (ed) { return ed.objs.some(function (o) { return o.type === 'crop'; }) ? null : 'Draw a crop box first.'; }, action: 'Crop PDF',
    save: async function (ed, f) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), crops = ed.objs.filter(function (o) { return o.type === 'crop'; });
      var byPage = {}; crops.forEach(function (c) { byPage[c.page] = c; });
      var ref = byPage[ed.page] || crops[0];
      pages.forEach(function (p, i) {
        var c = ed._all.checked ? ref : byPage[i]; if (!c) return;
        var S = ed.sizes[i], x = clamp(c.x, 0, S[0]), y = clamp(c.y, 0, S[1]), w = Math.min(c.w, S[0] - x), h = Math.min(c.h, S[1] - y);
        if (ed._all.checked && (ed.sizes[i][0] !== ed.sizes[ref.page][0] || ed.sizes[i][1] !== ed.sizes[ref.page][1])) { var sx = S[0] / ed.sizes[ref.page][0], sy = S[1] / ed.sizes[ref.page][1]; x = c.x * sx; y = c.y * sy; w = c.w * sx; h = c.h * sy; }
        var r = Pdf.V.rectToUser(p, x, y, w, h);
        p.setCropBox(r[0], r[1], r[2] - r[0], r[3] - r[1]); p.setMediaBox(r[0], r[1], r[2] - r[0], r[3] - r[1]);
        ['BleedBox', 'TrimBox', 'ArtBox'].forEach(function (k) { p.node.delete(PN(k)); });
      });
      return [await UI.pdfOut(doc, nameOf(f, '_cropped'))];
    } });
T({ id: 'auto-crop', cat: 'layout', name: 'Auto-crop white margins', desc: 'Automatically trim empty white borders around the content of each page.', kw: 'trim whitespace margins auto crop remove border', multiple: true, action: 'Auto-crop',
  opts: [{ k: 'pad', type: 'number', label: 'Keep this much space around content (mm)', def: 5, min: 0, max: 50 }, { k: 'same', type: 'check', label: 'Same crop for every page (keeps pages the same size)', def: true }],
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) {
      var js = await Pdf.openJs(f), boxes = [];
      for (var i = 1; i <= js.numPages; i++) {
        var p = await js.getPage(i), vp = p.getViewport({ scale: 1 }), s = Math.min(2, 1200 / Math.max(vp.width, vp.height)), c = await Pdf.render(p, s);
        var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) { var k = (y * c.width + x) * 4; if (d[k] < 245 || d[k + 1] < 245 || d[k + 2] < 245) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        boxes.push(x1 < 0 ? null : [x0 / s, y0 / s, (x1 + 1) / s, (y1 + 1) / s, vp.width, vp.height]);
        freeCanvas(c); p.cleanup(); v.progress(i / js.numPages * 0.8, 'Measuring page ' + i);
      }
      var doc = await Pdf.openLib(f), pages = doc.getPages(), padPt = mm2pt(+o.pad || 0), uni = null;
      if (o.same) boxes.forEach(function (b) { if (!b) return; if (!uni) uni = b.slice(); else { uni[0] = Math.min(uni[0], b[0]); uni[1] = Math.min(uni[1], b[1]); uni[2] = Math.max(uni[2], b[2]); uni[3] = Math.max(uni[3], b[3]); } });
      pages.forEach(function (p, i) {
        var b = o.same ? uni : boxes[i]; if (!b) return;
        var S = Pdf.viewSize(p), x = Math.max(0, b[0] - padPt), y = Math.max(0, b[1] - padPt), w = Math.min(S[0], b[2] + padPt) - x, h = Math.min(S[1], b[3] + padPt) - y;
        if (w < 5 || h < 5) return;
        var r = Pdf.V.rectToUser(p, x, y, w, h); p.setCropBox(r[0], r[1], r[2] - r[0], r[3] - r[1]); p.setMediaBox(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_autocropped')));
    }
    return out;
  } });
function fitPage(p, W, H, mode) {
  var s0 = Pdf.normalize(p), w = s0[0], h = s0[1];
  var s = mode === 'center' ? 1 : mode === 'fill' ? Math.max(W / w, H / h) : Math.min(W / w, H / h);
  Pdf.transformPage(p, [s, 0, 0, s, (W - w * s) / 2, (H - h * s) / 2], W, H);
}
T({ id: 'resize', cat: 'layout', name: 'Change page size', desc: 'Convert pages to A4, Letter, A3 or any size — content is scaled to fit.', kw: 'resize paper size a4 letter a3 legal convert page format scale', multiple: true, action: 'Resize pages',
  opts: [{ k: 'size', type: 'select', label: 'New page size', def: defaultPaper(), options: pageSizeOptions([['custom', 'Custom size…']]) },
    { k: 'cw', type: 'number', label: 'Width (mm)', def: 210, min: 10, max: 5000, show: function (o) { return o.size === 'custom'; } }, { k: 'ch', type: 'number', label: 'Height (mm)', def: 297, min: 10, max: 5000, show: function (o) { return o.size === 'custom'; } },
    { k: 'orient', type: 'seg', label: 'Orientation', def: 'auto', options: [['auto', 'Match each page'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
    { k: 'mode', type: 'seg', label: 'Content', def: 'fit', options: [['fit', 'Scale to fit'], ['fill', 'Scale to fill (crop)'], ['center', 'Keep size, centre']] }],
  run: async function (files, o, v) {
    var out = [], base = o.size === 'custom' ? [mm2pt(+o.cw || 210), mm2pt(+o.ch || 297)] : PAGE_SIZES[o.size];
    for (var f of files) {
      var doc = await Pdf.openLib(f);
      doc.getPages().forEach(function (p) {
        var vs = Pdf.viewSize(p), W = Math.min(base[0], base[1]), H = Math.max(base[0], base[1]);
        var land = o.orient === 'landscape' || (o.orient === 'auto' && vs[0] > vs[1]);
        if (land) { var t = W; W = H; H = t; }
        fitPage(p, W, H, o.mode);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_' + (o.size === 'custom' ? 'resized' : o.size))));
    }
    return out;
  } });
T({ id: 'scale', cat: 'layout', name: 'Scale pages', desc: 'Enlarge or shrink pages (and their content) by a percentage.', kw: 'zoom enlarge shrink percent bigger smaller scale content', multiple: true, action: 'Scale',
  opts: [{ k: 'pct', type: 'number', label: 'Scale (%)', def: 90, min: 5, max: 1000 }, { k: 'what', type: 'seg', label: 'What to scale', def: 'content', options: [['content', 'Content only (page size stays)'], ['page', 'Page and content']] }, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    var out = [], s = Math.max(0.05, (+o.pct || 100) / 100);
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = setOf(parsePages(o.pages, pages.length));
      pages.forEach(function (p, i) {
        if (!sel[i]) return;
        var sz = Pdf.normalize(p), w = sz[0], h = sz[1];
        if (o.what === 'page') Pdf.transformPage(p, [s, 0, 0, s, 0, 0], w * s, h * s);
        else Pdf.transformPage(p, [s, 0, 0, s, (w - w * s) / 2, (h - h * s) / 2], w, h);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_scaled')));
    }
    return out;
  } });
T({ id: 'margins', cat: 'layout', name: 'Add margins', desc: 'Add white space around pages — for binding, notes or printing.', kw: 'margin padding white space binding gutter border spacing', multiple: true, action: 'Add margins',
  opts: [{ k: 't', type: 'number', label: 'Top (mm)', def: 15, min: 0, max: 200 }, { k: 'b', type: 'number', label: 'Bottom (mm)', def: 15, min: 0, max: 200 }, { k: 'l', type: 'number', label: 'Left (mm)', def: 15, min: 0, max: 200 }, { k: 'r', type: 'number', label: 'Right (mm)', def: 15, min: 0, max: 200 },
    { k: 'keep', type: 'check', label: 'Keep the original page size (shrink the content instead)', def: false }, { k: 'mirror', type: 'check', label: 'Swap left/right on even pages (book binding)', def: false }],
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f);
      doc.getPages().forEach(function (p, i) {
        var t = mm2pt(+o.t || 0), b = mm2pt(+o.b || 0), l = mm2pt(+o.l || 0), r = mm2pt(+o.r || 0);
        if (o.mirror && i % 2 === 1) { var tmp = l; l = r; r = tmp; }
        var sz = Pdf.normalize(p), w = sz[0], h = sz[1];
        if (o.keep) { var s = Math.min((w - l - r) / w, (h - t - b) / h); if (s <= 0.05) throw new Error('The margins are bigger than the page.'); Pdf.transformPage(p, [s, 0, 0, s, l + ((w - l - r) - w * s) / 2, b + ((h - t - b) - h * s) / 2], w, h); }
        else Pdf.transformPage(p, [1, 0, 0, 1, l, b], w + l + r, h + t + b);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_margins')));
    }
    return out;
  } });
/* Place pages from `src` onto sheets. cells: [{page, x, y, w, h}] per sheet (view coords, top-left origin). */
async function imposeSheets(src, sheets, W, H, opt) {
  opt = opt || {};
  var out = await Pdf.newDoc(src), pages = src.getPages();
  pages.forEach(function (p) { Pdf.normalize(p); });
  var emb = await out.embedPages(pages);
  sheets.forEach(function (cells) {
    var sheet = out.addPage([W, H]);
    cells.forEach(function (c) {
      if (c.page == null || c.page < 0 || c.page >= emb.length) return;
      var e = emb[c.page], s = Math.min(c.w / e.width, c.h / e.height);
      if (opt.noUpscale) s = Math.min(1, s);
      var dw = e.width * s, dh = e.height * s, x = c.x + (c.w - dw) / 2, y = c.y + (c.h - dh) / 2;
      sheet.drawPage(e, { x: x, y: H - y - dh, xScale: s, yScale: s });
      if (opt.border) sheet.drawRectangle({ x: x, y: H - y - dh, width: dw, height: dh, borderColor: PL.rgb(0.6, 0.6, 0.6), borderWidth: 0.5 });
    });
  });
  return out;
}
function sheetSize(o, first) {
  if (o.sheet === 'same') return first.slice();
  return (PAGE_SIZES[o.sheet] || PAGE_SIZES.A4).slice();
}
T({ id: 'nup', cat: 'layout', name: 'N-up (pages per sheet)', desc: 'Print 2, 4, 6, 8, 9 or 16 pages on one sheet to save paper.', kw: 'multiple pages per sheet 2-up 4-up handouts save paper print several', multiple: false, action: 'Create N-up PDF',
  opts: [{ k: 'n', type: 'seg', label: 'Pages per sheet', def: 4, options: [[2, '2'], [4, '4'], [6, '6'], [8, '8'], [9, '9'], [16, '16']] },
    { k: 'sheet', type: 'select', label: 'Sheet size', def: defaultPaper(), options: pageSizeOptions([['same', 'Same as original page']]) },
    { k: 'order', type: 'seg', label: 'Order', def: 'row', options: [['row', 'Left to right'], ['col', 'Top to bottom']] },
    { k: 'margin', type: 'number', label: 'Margin (mm)', def: 6, min: 0, max: 50 }, { k: 'gap', type: 'number', label: 'Gap (mm)', def: 4, min: 0, max: 50 }, { k: 'border', type: 'check', label: 'Thin border around each page', def: true }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), n = +o.n, first = Pdf.viewSize(src.getPage(0)), portrait = first[1] >= first[0];
    var grid = { 2: [2, 1], 4: [2, 2], 6: [3, 2], 8: [4, 2], 9: [3, 3], 16: [4, 4] }[n], cols = grid[0], rows = grid[1];
    var S = sheetSize(o, first), W = Math.min(S[0], S[1]), H = Math.max(S[0], S[1]);
    var landscapeSheet = (cols !== rows) ? portrait : !portrait;
    if (landscapeSheet) { var t = W; W = H; H = t; }
    if (!landscapeSheet && cols > rows) { var tt = cols; cols = rows; rows = tt; }
    var m = mm2pt(+o.margin || 0), g = mm2pt(+o.gap || 0), cw = (W - 2 * m - g * (cols - 1)) / cols, ch = (H - 2 * m - g * (rows - 1)) / rows;
    var total = src.getPageCount(), sheets = [];
    for (var s = 0; s < total; s += n) {
      var cells = [];
      for (var k = 0; k < n; k++) { var c = o.order === 'row' ? k % cols : Math.floor(k / rows), r = o.order === 'row' ? Math.floor(k / cols) : k % rows; cells.push({ page: s + k < total ? s + k : null, x: m + c * (cw + g), y: m + r * (ch + g), w: cw, h: ch }); }
      sheets.push(cells);
    }
    v.progress(0.5, 'Arranging ' + total + ' pages');
    return [await UI.pdfOut(await imposeSheets(src, sheets, W, H, { border: o.border }), nameOf(f, '_' + n + 'up'))];
  } });
T({ id: 'booklet', cat: 'layout', name: 'Make booklet', desc: 'Arrange pages for printing a folded booklet (saddle stitch). Print double-sided, fold, staple.', kw: 'booklet zine brochure fold saddle stitch imposition print book', action: 'Make booklet',
  opts: [{ k: 'sheet', type: 'select', label: 'Paper size', def: defaultPaper(), options: pageSizeOptions([['same', 'Twice the original page']]) }, { k: 'margin', type: 'number', label: 'Outer margin (mm)', def: 0, min: 0, max: 30 },
    { k: 'rtl', type: 'check', label: 'Right-to-left (Arabic, Hebrew, manga)', def: false },
    { k: 'info', type: 'info', text: 'Print the result double-sided and choose “flip on short edge”. Then fold the stack in the middle.' }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), first = Pdf.viewSize(src.getPage(0)), n = src.getPageCount();
    var N = Math.ceil(n / 4) * 4, W, H;
    if (o.sheet === 'same') { W = first[0] * 2; H = first[1]; } else { var S = PAGE_SIZES[o.sheet]; W = Math.max(S[0], S[1]); H = Math.min(S[0], S[1]); }
    var m = mm2pt(+o.margin || 0), half = W / 2, sheets = [];
    var P = function (i) { return i < n ? i : null; };
    for (var i = 0; i < N / 4; i++) {
      var fl = N - 1 - 2 * i, fr = 2 * i, bl = 2 * i + 1, br = N - 2 - 2 * i;
      if (o.rtl) { var t = fl; fl = fr; fr = t; t = bl; bl = br; br = t; }
      sheets.push([{ page: P(fl), x: m, y: m, w: half - m, h: H - 2 * m }, { page: P(fr), x: half, y: m, w: half - m, h: H - 2 * m }]);
      sheets.push([{ page: P(bl), x: m, y: m, w: half - m, h: H - 2 * m }, { page: P(br), x: half, y: m, w: half - m, h: H - 2 * m }]);
    }
    return { files: [await UI.pdfOut(await imposeSheets(src, sheets, W, H), nameOf(f, '_booklet'))], note: (N - n ? (N - n) + ' blank page(s) added so the page count is a multiple of 4. ' : '') + (N / 4) + ' sheet(s) of paper needed.' };
  } });
T({ id: 'poster', cat: 'layout', name: 'Poster / tile print', desc: 'Print one page big across several sheets, with overlap for gluing.', kw: 'poster tile large print banner enlarge multiple sheets', action: 'Create tiles',
  opts: [{ k: 'cols', type: 'number', label: 'Sheets across', def: 2, min: 1, max: 10 }, { k: 'rows', type: 'number', label: 'Sheets down', def: 2, min: 1, max: 10 },
    { k: 'sheet', type: 'select', label: 'Sheet size', def: defaultPaper(), options: pageSizeOptions() }, { k: 'overlap', type: 'number', label: 'Overlap (mm)', def: 10, min: 0, max: 50 },
    { k: 'page', type: 'number', label: 'Page to enlarge', def: 1, min: 1 }, { k: 'marks', type: 'check', label: 'Label each tile and draw glue lines', def: true }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), pi = Math.floor(+o.page || 1) - 1;
    if (pi < 0 || pi >= src.getPageCount()) throw new Error('Page ' + (pi + 1) + ' does not exist.');
    var p = src.getPage(pi), sz = Pdf.normalize(p), cols = clamp(Math.floor(+o.cols || 1), 1, 10), rows = clamp(Math.floor(+o.rows || 1), 1, 10), ov = mm2pt(+o.overlap || 0);
    var S = PAGE_SIZES[o.sheet], W = S[0], H = S[1];
    if ((sz[0] > sz[1]) !== (W > H) && cols >= rows) { W = S[1]; H = S[0]; }
    var areaW = cols * W - (cols - 1) * ov, areaH = rows * H - (rows - 1) * ov, s = Math.min(areaW / sz[0], areaH / sz[1]);
    var offX = (areaW - sz[0] * s) / 2, offY = (areaH - sz[1] * s) / 2;
    var out = await Pdf.newDoc(src), e = await out.embedPage(p), font = await out.embedFont(PL.StandardFonts.Helvetica);
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var pg = out.addPage([W, H]), x0 = c * (W - ov), y0 = r * (H - ov);
      pg.drawPage(e, { x: offX - x0, y: H - (offY - y0) - sz[1] * s, xScale: s, yScale: s });
      if (o.marks) {
        pg.drawText('Row ' + (r + 1) + ' / Col ' + (c + 1), { x: 6, y: 6, size: 7, font: font, color: PL.rgb(0.5, 0.5, 0.5) });
        if (c > 0 && ov) pg.drawLine({ start: { x: ov, y: 0 }, end: { x: ov, y: H }, thickness: 0.4, color: PL.rgb(0.6, 0.6, 0.6), dashArray: [3, 3] });
        if (r > 0 && ov) pg.drawLine({ start: { x: 0, y: H - ov }, end: { x: W, y: H - ov }, thickness: 0.4, color: PL.rgb(0.6, 0.6, 0.6), dashArray: [3, 3] });
      }
    }
    return { files: [await UI.pdfOut(out, nameOf(f, '_poster_' + cols + 'x' + rows))], note: 'Final poster size: about ' + Math.round(pt2mm(sz[0] * s) / 10) + ' × ' + Math.round(pt2mm(sz[1] * s) / 10) + ' cm.' };
  } });
/* Duplicate pages and crop them into pieces (keeps vector text). pieces: [[x,y,w,h] fractions in view space] */
async function cutPages(doc, piecesFor, skip) {
  var n = doc.getPageCount(), out = await Pdf.newDoc(doc);
  for (var i = 0; i < n; i++) {
    var pieces = skip && skip(i, n) ? [[0, 0, 1, 1]] : piecesFor(i);
    var copies = await out.copyPages(doc, pieces.map(function () { return i; }));
    copies.forEach(function (p, k) {
      out.addPage(p);
      var S = Pdf.normalize(p), q = pieces[k];
      var x = q[0] * S[0], w = q[2] * S[0], h = q[3] * S[1], yTop = q[1] * S[1];
      var y = S[1] - yTop - h;
      p.setMediaBox(x, y, w, h); p.setCropBox(x, y, w, h);
    });
  }
  return out;
}
T({ id: 'split-half', cat: 'layout', name: 'Split double pages', desc: 'Cut scanned two-page spreads into separate single pages.', kw: 'split half spread scan book two pages left right divide', action: 'Split pages',
  opts: [{ k: 'dir', type: 'seg', label: 'Cut', def: 'v', options: [['v', 'Down the middle (left | right)'], ['h', 'Across the middle (top / bottom)']] },
    { k: 'rtl', type: 'check', label: 'Right page first (right-to-left books)', def: false, show: function (o) { return o.dir === 'v'; } },
    { k: 'covers', type: 'check', label: 'Keep first and last page whole (covers)', def: false }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f);
    var pieces = o.dir === 'v' ? (o.rtl ? [[0.5, 0, 0.5, 1], [0, 0, 0.5, 1]] : [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]]) : [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]];
    var out = await cutPages(doc, function () { return pieces; }, o.covers ? function (i, n) { return i === 0 || i === n - 1; } : null);
    return [await UI.pdfOut(out, nameOf(f, '_split_pages'))];
  } });
T({ id: 'grid-split', cat: 'layout', name: 'Cut pages into a grid', desc: 'Divide every page into 2, 4, 6 or more equal parts, each on its own page.', kw: 'cut divide grid pieces quarters tiles slice', action: 'Cut pages',
  opts: [{ k: 'cols', type: 'number', label: 'Columns', def: 2, min: 1, max: 10 }, { k: 'rows', type: 'number', label: 'Rows', def: 2, min: 1, max: 10 }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), c = clamp(Math.floor(+o.cols || 1), 1, 10), r = clamp(Math.floor(+o.rows || 1), 1, 10), pieces = [];
    for (var y = 0; y < r; y++) for (var x = 0; x < c; x++) pieces.push([x / c, y / r, 1 / c, 1 / r]);
    return [await UI.pdfOut(await cutPages(doc, function () { return pieces; }), nameOf(f, '_' + c + 'x' + r))];
  } });
T({ id: 'join-pages', cat: 'layout', name: 'Join pages into one', desc: 'Stack pages into one long page (or side by side) — like a single scrolling sheet.', kw: 'combine pages single page long page stitch vertical horizontal merge pages', action: 'Join pages',
  opts: [{ k: 'dir', type: 'seg', label: 'Direction', def: 'v', options: [['v', 'Top to bottom'], ['h', 'Side by side']] }, { k: 'per', type: 'number', label: 'Pages per joined page (0 = all)', def: 0, min: 0 }, { k: 'gap', type: 'number', label: 'Gap (mm)', def: 0, min: 0, max: 50 }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), pages = src.getPages(), n = pages.length, per = Math.floor(+o.per || 0) || n, g = mm2pt(+o.gap || 0);
    pages.forEach(function (p) { Pdf.normalize(p); });
    var out = await Pdf.newDoc(src), emb = await out.embedPages(pages);
    for (var s = 0; s < n; s += per) {
      var group = emb.slice(s, s + per), W, H;
      if (o.dir === 'v') { W = Math.max.apply(0, group.map(function (e) { return e.width; })); H = group.reduce(function (a, e) { return a + e.height * (W / e.width); }, 0) + g * (group.length - 1); }
      else { H = Math.max.apply(0, group.map(function (e) { return e.height; })); W = group.reduce(function (a, e) { return a + e.width * (H / e.height); }, 0) + g * (group.length - 1); }
      if (W > 14400 || H > 14400) throw new Error('The joined page would be larger than the PDF limit (200 inches). Join fewer pages at a time.');
      var pg = out.addPage([W, H]), pos = 0;
      group.forEach(function (e) {
        if (o.dir === 'v') { var sc = W / e.width, h = e.height * sc; pg.drawPage(e, { x: 0, y: H - pos - h, xScale: sc, yScale: sc }); pos += h + g; }
        else { var sc2 = H / e.height, w = e.width * sc2; pg.drawPage(e, { x: pos, y: 0, xScale: sc2, yScale: sc2 }); pos += w + g; }
      });
    }
    return [await UI.pdfOut(out, nameOf(f, '_joined'))];
  } });
T({ id: 'mirror', cat: 'layout', name: 'Mirror / flip pages', desc: 'Flip pages horizontally or vertically (for transfers, T-shirt printing, overhead projectors).', kw: 'mirror flip reverse horizontal vertical transfer iron-on', multiple: true, action: 'Flip pages',
  opts: [{ k: 'dir', type: 'seg', label: 'Flip', def: 'h', options: [['h', 'Horizontally (left ↔ right)'], ['v', 'Vertically (top ↕ bottom)']] }, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = setOf(parsePages(o.pages, pages.length));
      pages.forEach(function (p, i) { if (!sel[i]) return; var s = Pdf.normalize(p); Pdf.transformPage(p, o.dir === 'h' ? [-1, 0, 0, 1, s[0], 0] : [1, 0, 0, -1, 0, s[1]], s[0], s[1]); });
      out.push(await UI.pdfOut(doc, nameOf(f, '_mirrored')));
    }
    return out;
  } });
function drawPaper(page, kind, W, H, col) {
  var c = PL.rgb(col[0], col[1], col[2]), m = mm2pt(12);
  if (kind === 'lined') { for (var y = H - m - mm2pt(8); y > m; y -= mm2pt(8)) page.drawLine({ start: { x: m, y: y }, end: { x: W - m, y: y }, thickness: 0.5, color: c }); }
  else if (kind === 'grid') { var s = mm2pt(5); for (var x = m; x <= W - m + 0.1; x += s) page.drawLine({ start: { x: x, y: m }, end: { x: x, y: H - m }, thickness: 0.35, color: c }); for (var y2 = m; y2 <= H - m + 0.1; y2 += s) page.drawLine({ start: { x: m, y: y2 }, end: { x: W - m, y: y2 }, thickness: 0.35, color: c }); }
  else if (kind === 'dots') { var d = mm2pt(5); for (var x3 = m; x3 <= W - m + 0.1; x3 += d) for (var y3 = m; y3 <= H - m + 0.1; y3 += d) page.drawCircle({ x: x3, y: y3, size: 0.6, color: c }); }
}
CRB.drawPaper = drawPaper;
T({ id: 'interleave-blank', cat: 'layout', name: 'Add note pages', desc: 'Insert a blank, lined or grid page after every page — for notes or study.', kw: 'notes interleave blank lined page after every page study annotate handout', action: 'Add note pages',
  opts: [{ k: 'kind', type: 'seg', label: 'Note page style', def: 'lined', options: [['blank', 'Blank'], ['lined', 'Lined'], ['grid', 'Grid'], ['dots', 'Dots']] }, { k: 'every', type: 'number', label: 'After every … page(s)', def: 1, min: 1 }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), n = doc.getPageCount(), e = Math.max(1, Math.floor(+o.every || 1));
    for (var i = n; i >= 1; i--) { if (i % e && i !== n) continue; if (i % e && i === n) continue; var S = Pdf.viewSize(doc.getPage(i - 1)); var p = doc.insertPage(i, S); drawPaper(p, o.kind, S[0], S[1], [0.75, 0.8, 0.88]); }
    return [await UI.pdfOut(doc, nameOf(f, '_notes'))];
  } });
T({ id: 'view-settings', cat: 'layout', name: 'Set opening view', desc: 'Choose how the PDF opens: page layout, zoom, sidebar, full screen and start page.', kw: 'initial view open settings zoom layout full screen two page viewer preferences', action: 'Save settings',
  opts: [{ k: 'layout', type: 'select', label: 'Page layout', def: 'keep', options: [['keep', 'Keep current'], ['SinglePage', 'Single page'], ['OneColumn', 'Continuous scrolling'], ['TwoPageLeft', 'Two pages (book)'], ['TwoPageRight', 'Two pages, cover separate'], ['TwoColumnLeft', 'Two columns scrolling']] },
    { k: 'mode', type: 'select', label: 'Sidebar', def: 'keep', options: [['keep', 'Keep current'], ['UseNone', 'Closed'], ['UseOutlines', 'Bookmarks'], ['UseThumbs', 'Page thumbnails'], ['UseAttachments', 'Attachments'], ['FullScreen', 'Full screen']] },
    { k: 'zoom', type: 'select', label: 'Zoom', def: 'keep', options: [['keep', 'Keep current'], ['Fit', 'Fit page'], ['FitH', 'Fit width'], ['100', '100%'], ['75', '75%'], ['150', '150%']] },
    { k: 'page', type: 'number', label: 'Open at page', def: 1, min: 1 }, { k: 'title', type: 'check', label: 'Show document title in the window', def: true },
    { k: 'hideTool', type: 'check', label: 'Hide toolbar', def: false }, { k: 'hideMenu', type: 'check', label: 'Hide menu bar', def: false }, { k: 'fit', type: 'check', label: 'Resize window to fit the page', def: false }, { k: 'center', type: 'check', label: 'Centre window on screen', def: false }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), ctx = doc.context, n = doc.getPageCount(), pi = clamp(Math.floor(+o.page || 1), 1, n) - 1;
    if (o.layout !== 'keep') doc.catalog.set(PN('PageLayout'), PN(o.layout));
    if (o.mode !== 'keep') doc.catalog.set(PN('PageMode'), PN(o.mode));
    if (o.zoom !== 'keep' || pi > 0) {
      var ref = doc.getPage(pi).ref, dest = o.zoom === 'Fit' || o.zoom === 'keep' ? [ref, 'Fit'] : o.zoom === 'FitH' ? [ref, 'FitH', null] : [ref, 'XYZ', null, null, (+o.zoom) / 100];
      doc.catalog.set(PN('OpenAction'), ctx.obj(dest));
    }
    var vp = doc.catalog.getOrCreateViewerPreferences();
    vp.setDisplayDocTitle(!!o.title); vp.setHideToolbar(!!o.hideTool); vp.setHideMenubar(!!o.hideMenu); vp.setFitWindow(!!o.fit); vp.setCenterWindow(!!o.center);
    return { files: [await UI.pdfOut(doc, nameOf(f, ''))], note: 'Most desktop PDF readers (Acrobat, Foxit, Edge, Chrome) follow these settings; some mobile apps ignore them.' };
  } });
T({ id: 'page-labels', cat: 'layout', name: 'Page labels', desc: 'Number pages like a book: i, ii, iii for the front matter, then 1, 2, 3.', kw: 'page labels roman numerals numbering logical page numbers front matter', action: 'Set page labels',
  opts: [{ k: 'front', type: 'number', label: 'Front-matter pages (0 = none)', def: 0, min: 0 }, { k: 'fstyle', type: 'seg', label: 'Front-matter style', def: 'r', options: [['r', 'i, ii, iii'], ['R', 'I, II, III'], ['a', 'a, b, c'], ['D', '1, 2, 3']], show: function (o) { return +o.front > 0; } },
    { k: 'style', type: 'seg', label: 'Main style', def: 'D', options: [['D', '1, 2, 3'], ['r', 'i, ii, iii'], ['R', 'I, II, III'], ['a', 'a, b, c'], ['A', 'A, B, C']] }, { k: 'prefix', type: 'text', label: 'Prefix (e.g. “A-”)', def: '' }, { k: 'start', type: 'number', label: 'Main numbering starts at', def: 1, min: 1 }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), ctx = doc.context, nums = [], fr = Math.floor(+o.front || 0);
    if (fr >= doc.getPageCount()) throw new Error('There are only ' + doc.getPageCount() + ' pages.');
    var lab = function (s, p, st) { var d = ctx.obj({ S: s }); if (p) d.set(PN('P'), PL.PDFHexString.fromText(p)); if (st && st !== 1) d.set(PN('St'), PL.PDFNumber.of(st)); return d; };
    if (fr > 0) { nums.push(0, lab(o.fstyle, '', 1)); nums.push(fr, lab(o.style, o.prefix, +o.start || 1)); } else nums.push(0, lab(o.style, o.prefix, +o.start || 1));
    doc.catalog.set(PN('PageLabels'), ctx.obj({ Nums: nums }));
    return { files: [await UI.pdfOut(doc, nameOf(f, '_labeled'))], note: 'PDF readers will now show these labels in the page number box.' };
  } });
