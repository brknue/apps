'use strict';
/* CREATE tools */
function sizeFrom(o) { var s = (PAGE_SIZES[o.size] || PAGE_SIZES.A4).slice(); if (o.orient === 'landscape') s = [s[1], s[0]]; return s; }
var sizeOpts = [{ k: 'size', type: 'select', label: 'Page size', def: defaultPaper(), options: pageSizeOptions() }, { k: 'orient', type: 'seg', label: 'Orientation', def: 'portrait', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] }];
T({ id: 'blank', cat: 'create', name: 'Create blank PDF', desc: 'Make an empty PDF with any number of pages, size and colour.', kw: 'new empty blank document pages create', noFile: true, action: 'Create PDF',
  opts: [{ k: 'n', type: 'number', label: 'Number of pages', def: 1, min: 1, max: 2000 }].concat(sizeOpts, [{ k: 'bg', type: 'color', label: 'Page colour', def: '#ffffff' }]),
  run: async function (files, o, v) {
    var doc = await Pdf.newDoc(), s = sizeFrom(o), n = clamp(Math.floor(+o.n || 1), 1, 2000);
    for (var i = 0; i < n; i++) { var p = doc.addPage(s); if (o.bg && o.bg.toLowerCase() !== '#ffffff') p.drawRectangle({ x: 0, y: 0, width: s[0], height: s[1], color: pdfColor(o.bg) }); }
    return [await UI.pdfOut(doc, 'blank_' + n + 'p.pdf')];
  } });
T({ id: 'paper', cat: 'create', name: 'Printable paper', desc: 'Lined, grid, dot, graph, music and Cornell-notes paper — ready to print.', kw: 'lined paper grid graph dotted music staff notebook cornell notes print template', noFile: true, action: 'Create paper',
  opts: [{ k: 'kind', type: 'select', label: 'Paper type', def: 'lined', options: [['lined', 'Lined (ruled)'], ['grid', 'Grid / squared'], ['dots', 'Dot grid'], ['graph', 'Graph paper (1 mm + 5 mm)'], ['music', 'Music staff'], ['cornell', 'Cornell notes'], ['iso', 'Isometric dots']] },
    { k: 'space', type: 'number', label: 'Spacing (mm)', def: 7, min: 2, max: 30, show: function (o) { return o.kind !== 'graph' && o.kind !== 'music'; } }, { k: 'color', type: 'color', label: 'Line colour', def: '#9fb6d6' },
    { k: 'margin', type: 'check', label: 'Red margin line (lined paper)', def: true, show: function (o) { return o.kind === 'lined' || o.kind === 'cornell'; } }, { k: 'n', type: 'number', label: 'Pages', def: 1, min: 1, max: 500 }].concat(sizeOpts),
  run: async function (files, o, v) {
    var doc = await Pdf.newDoc(), S = sizeFrom(o), W = S[0], H = S[1], c = pdfColor(o.color), sp = mm2pt(+o.space || 7), m = mm2pt(10), n = clamp(Math.floor(+o.n || 1), 1, 500);
    var line = function (p, x1, y1, x2, y2, t, col) { p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t || 0.5, color: col || c }); };
    for (var i = 0; i < n; i++) {
      var p = doc.addPage([W, H]);
      if (o.kind === 'lined') { for (var y = H - m - sp * 2; y > m; y -= sp) line(p, m, y, W - m, y); if (o.margin) line(p, m + mm2pt(20), m, m + mm2pt(20), H - m, 0.8, PL.rgb(0.9, 0.4, 0.4)); }
      else if (o.kind === 'grid') { for (var x = m; x <= W - m + 0.1; x += sp) line(p, x, m, x, m + Math.floor((H - 2 * m) / sp) * sp, 0.35); for (var y2 = m; y2 <= H - m + 0.1; y2 += sp) line(p, m, y2, m + Math.floor((W - 2 * m) / sp) * sp, y2, 0.35); }
      else if (o.kind === 'dots') { for (var x3 = m; x3 <= W - m + 0.1; x3 += sp) for (var y3 = m; y3 <= H - m + 0.1; y3 += sp) p.drawCircle({ x: x3, y: y3, size: 0.7, color: c }); }
      else if (o.kind === 'iso') { var dx = sp * Math.cos(Math.PI / 6), row = 0; for (var y4 = m; y4 <= H - m; y4 += sp / 2, row++) for (var x4 = m + (row % 2 ? dx : 0); x4 <= W - m; x4 += dx * 2) p.drawCircle({ x: x4, y: y4, size: 0.7, color: c }); }
      else if (o.kind === 'graph') { var mm = mm2pt(1), cols = Math.floor((W - 2 * m) / mm), rows = Math.floor((H - 2 * m) / mm); for (var a = 0; a <= cols; a++) line(p, m + a * mm, m, m + a * mm, m + rows * mm, a % 10 === 0 ? 0.6 : a % 5 === 0 ? 0.35 : 0.15); for (var b = 0; b <= rows; b++) line(p, m, m + b * mm, m + cols * mm, m + b * mm, b % 10 === 0 ? 0.6 : b % 5 === 0 ? 0.35 : 0.15); }
      else if (o.kind === 'music') { var gap = mm2pt(2), staffH = gap * 4, block = staffH + mm2pt(12); for (var top = H - m - mm2pt(8); top - staffH > m; top -= block) for (var l = 0; l < 5; l++) line(p, m, top - l * gap, W - m, top - l * gap, 0.6, PL.rgb(0.2, 0.2, 0.2)); }
      else if (o.kind === 'cornell') { var cue = W * 0.3, sum = H * 0.2, head = H - m - mm2pt(18); line(p, m, head, W - m, head, 1); line(p, m + cue, sum, m + cue, head, 1); line(p, m, sum, W - m, sum, 1); for (var y5 = head - sp; y5 > sum + 4; y5 -= sp) line(p, m + cue + 6, y5, W - m, y5, 0.4); for (var y6 = sum - sp; y6 > m; y6 -= sp) line(p, m, y6, W - m, y6, 0.4); }
      if (i % 20 === 0) { v.progress(i / n); await tick(); }
    }
    return [await UI.pdfOut(doc, o.kind + '_paper.pdf')];
  } });
T({ id: 'calendar', cat: 'create', name: 'Calendar maker', desc: 'Create a printable monthly calendar for any year in your language.', kw: 'calendar year month planner printable dates schedule', noFile: true, action: 'Create calendar',
  opts: [{ k: 'year', type: 'number', label: 'Year', def: new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0), min: 1900, max: 2200 }, { k: 'from', type: 'select', label: 'First month', def: '0', options: range(0, 12).map(function (m) { return [String(m), new Date(2000, m, 1).toLocaleDateString(undefined, { month: 'long' })]; }) },
    { k: 'months', type: 'number', label: 'Number of months', def: 12, min: 1, max: 36 }, { k: 'mon', type: 'seg', label: 'Week starts on', def: 'mon', options: [['mon', 'Monday'], ['sun', 'Sunday']] },
    { k: 'size', type: 'select', label: 'Page size', def: defaultPaper(), options: pageSizeOptions() }, { k: 'orient', type: 'seg', label: 'Orientation', def: 'landscape', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
    { k: 'color', type: 'color', label: 'Accent colour', def: '#222222' }, { k: 'weekend', type: 'check', label: 'Shade weekends', def: true }],
  run: async function (files, o, v) {
    var doc = await Pdf.newDoc(), S = sizeFrom(o), W = S[0], H = S[1], y0 = +o.year, m0 = +o.from, n = clamp(Math.floor(+o.months || 12), 1, 36), monFirst = o.mon === 'mon';
    var names = range(0, 7).map(function (i) { return new Date(2023, 0, (monFirst ? 2 : 1) + i).toLocaleDateString(undefined, { weekday: 'short' }); });
    var sample = names.join('') + range(0, 12).map(function (m) { return new Date(2000, m, 1).toLocaleDateString(undefined, { month: 'long' }); }).join('');
    var F = await Pdf.fonts(doc, sample + '0123456789'), acc = pdfColor(o.color), m = mm2pt(12);
    for (var k = 0; k < n; k++) {
      var d = new Date(y0, m0 + k, 1), yr = d.getFullYear(), mo = d.getMonth(), p = doc.addPage([W, H]);
      var title = Pdf.clean(d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), F), ts = Math.min(30, H * 0.05);
      p.drawText(title, { x: m, y: H - m - ts, size: ts, font: F.bold, color: acc });
      var gridTop = H - m - ts * 1.9, hdr = 16, gridH = gridTop - hdr - m, days = new Date(yr, mo + 1, 0).getDate(), first = (new Date(yr, mo, 1).getDay() + (monFirst ? 6 : 0)) % 7, rows = Math.ceil((first + days) / 7), cw = (W - 2 * m) / 7, ch = gridH / rows;
      names.forEach(function (nm, i) { var t = Pdf.clean(nm, F); p.drawText(t, { x: m + i * cw + (cw - F.bold.widthOfTextAtSize(t, 10)) / 2, y: gridTop - 12, size: 10, font: F.bold, color: acc }); });
      for (var r = 0; r < rows; r++) for (var c = 0; c < 7; c++) {
        var x = m + c * cw, y = gridTop - hdr - (r + 1) * ch, dn = r * 7 + c - first + 1, wk = monFirst ? c >= 5 : (c === 0 || c === 6);
        p.drawRectangle({ x: x, y: y, width: cw, height: ch, borderColor: PL.rgb(0.7, 0.7, 0.7), borderWidth: 0.6, color: o.weekend && wk ? PL.rgb(0.95, 0.95, 0.95) : undefined });
        if (dn >= 1 && dn <= days) p.drawText(String(dn), { x: x + 5, y: y + ch - 5 - Math.min(14, ch * 0.22), size: Math.min(14, ch * 0.22), font: F.bold, color: PL.rgb(0.15, 0.15, 0.15) });
      }
    }
    return [await UI.pdfOut(doc, 'calendar_' + y0 + '.pdf')];
  } });
T({ id: 'contact-sheet', cat: 'create', name: 'Photo contact sheet', desc: 'Lay out many photos in a neat grid on printable pages, with file names.', kw: 'photo grid collage thumbnails contact sheet print album overview', accept: IMG_ACCEPT, multiple: true, action: 'Create contact sheet',
  opts: [{ k: 'cols', type: 'number', label: 'Columns', def: 3, min: 1, max: 10 }, { k: 'rows', type: 'number', label: 'Rows per page', def: 4, min: 1, max: 12 }, { k: 'names', type: 'check', label: 'Show file names', def: true }, { k: 'title', type: 'text', label: 'Title (optional)', def: '' }].concat(sizeOpts),
  run: async function (files, o, v) {
    var doc = await Pdf.newDoc(), S = sizeFrom(o), W = S[0], H = S[1], cols = clamp(Math.floor(+o.cols || 3), 1, 10), rows = clamp(Math.floor(+o.rows || 4), 1, 12), m = mm2pt(10), gap = mm2pt(4);
    var F = await Pdf.fonts(doc, files.map(function (f) { return f.name; }).join('') + (o.title || '')), tH = o.title ? 26 : 0, capH = o.names ? 11 : 0;
    var cw = (W - 2 * m - gap * (cols - 1)) / cols, chh = (H - 2 * m - tH - gap * (rows - 1)) / rows, per = cols * rows, page = null;
    for (var i = 0; i < files.length; i++) {
      v.progress(i / files.length, 'Adding ' + files[i].name);
      if (i % per === 0) { page = doc.addPage([W, H]); if (o.title) page.drawText(Pdf.clean(o.title, F), { x: m, y: H - m - 16, size: 16, font: F.bold }); }
      var k = i % per, c = k % cols, r = Math.floor(k / cols), x = m + c * (cw + gap), yTop = m + tH + r * (chh + gap);
      try {
        var e = await embedAnyImage(doc, files[i].bytes, files[i].name, { jpeg: true, quality: 0.85, maxScale: Math.min(1, 1200 / 1000) });
        var ih = chh - capH, s = Math.min(cw / e.width, ih / e.height), dw = e.width * s, dh = e.height * s;
        page.drawImage(e.img, { x: x + (cw - dw) / 2, y: H - yTop - (ih - dh) / 2 - dh, width: dw, height: dh });
      } catch (err) { page.drawRectangle({ x: x, y: H - yTop - chh + capH, width: cw, height: chh - capH, borderColor: PL.rgb(0.7, 0.7, 0.7), borderWidth: 0.5 }); }
      if (o.names) { var nm = Pdf.clean(files[i].name, F); while (nm.length > 4 && F.reg.widthOfTextAtSize(nm, 8) > cw) nm = nm.slice(0, -2); page.drawText(nm, { x: x + (cw - F.reg.widthOfTextAtSize(nm, 8)) / 2, y: H - yTop - chh + 2, size: 8, font: F.reg, color: PL.rgb(0.3, 0.3, 0.3) }); }
      await tick();
    }
    return [await UI.pdfOut(doc, 'contact_sheet.pdf')];
  } });
T({ id: 'write-pdf', cat: 'create', name: 'Write a PDF', desc: 'Type or paste text and save it straight to a clean PDF (Markdown formatting supported).', kw: 'write type notepad new document text editor letter note compose', noFile: true, action: 'Create PDF',
  opts: [{ k: 'title', type: 'text', label: 'Title (optional)', def: '' }, { k: 'text', type: 'textarea', label: 'Your text', def: '', rows: 12, spell: true, placeholder: 'Start typing…  Use # for headings, **bold**, *italic*, - for lists.' },
    { k: 'md', type: 'check', label: 'Use Markdown formatting', def: true }, { k: 'font', type: 'seg', label: 'Font', def: 'sans', options: [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Monospace']] }].concat(CRB.flowOpts()),
  run: async function (files, o, v) {
    if (!String(o.text || '').trim() && !String(o.title || '').trim()) throw new Error('Type some text first.');
    var blocks = o.md ? await Flow.fromHtml(Flow.mdToHtml(o.text || '')) : Flow.fromText(o.text || '', { mono: o.font === 'mono' });
    if (o.title) blocks.unshift({ type: 'h', level: 1, runs: [{ t: o.title }] });
    var opt = CRB.flowPage(o); opt.serif = o.font === 'serif'; opt.title = o.title || 'Document';
    return [await UI.pdfOut(await Flow.render(blocks, opt, v.progress), safeName(o.title || 'document') + '.pdf')];
  } });
T({ id: 'add-cover', cat: 'create', name: 'Add cover page', desc: 'Create a clean title page and put it in front of your PDF (or save it alone).', kw: 'cover title page front page report thesis assignment', min: 0, action: 'Create cover',
  opts: [{ k: 'title', type: 'text', label: 'Title', def: '' }, { k: 'subtitle', type: 'text', label: 'Subtitle', def: '' }, { k: 'author', type: 'text', label: 'Author / organisation', def: '' }, { k: 'date', type: 'text', label: 'Date', def: new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) },
    { k: 'style', type: 'seg', label: 'Style', def: 'band', options: [['band', 'Colour band'], ['line', 'Simple line'], ['center', 'Centred']] }, { k: 'color', type: 'color', label: 'Accent colour', def: '#1f3a5f' },
    { k: 'info', type: 'info', text: 'Add a PDF to put the cover in front of it, or leave it empty to save the cover page on its own.' }],
  onFiles: async function (files, view) { if (files[0] && !view.opts.title) { try { var d = await Pdf.openLib(files[0]); view.opts.title = d.getTitle() || baseName(files[0].name); view.opts.author = view.opts.author || d.getAuthor() || ''; } catch (e) { } } },
  run: async function (files, o, v) {
    if (!String(o.title || '').trim()) throw new Error('Type a title.');
    var doc = files[0] ? await Pdf.openLib(files[0]) : await Pdf.newDoc(), S = files[0] ? Pdf.viewSize(doc.getPage(0)) : PAGE_SIZES[defaultPaper()], W = S[0], H = S[1];
    var p = doc.insertPage(0, [W, H]), F = await Pdf.fonts(doc, [o.title, o.subtitle, o.author, o.date].join(' ')), acc = pdfColor(o.color), m = W * 0.1;
    function wrap(text, font, size, maxW) { var words = Pdf.clean(text, F).split(/\s+/), lines = [], cur = ''; words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (font.widthOfTextAtSize(t, size) > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }); if (cur) lines.push(cur); return lines; }
    var ts = Math.min(40, W / 14), lines = wrap(o.title, F.bold, ts, W - 2 * m), y = H * 0.62;
    if (o.style === 'band') { p.drawRectangle({ x: 0, y: H * 0.45, width: W, height: H * 0.3, color: acc }); }
    var col = o.style === 'band' ? PL.rgb(1, 1, 1) : acc, center = o.style === 'center';
    lines.forEach(function (l, i) { var w = F.bold.widthOfTextAtSize(l, ts); p.drawText(l, { x: center ? (W - w) / 2 : m, y: y - i * ts * 1.2, size: ts, font: F.bold, color: col }); });
    var yy = y - lines.length * ts * 1.2 - ts * 0.2;
    if (o.subtitle) wrap(o.subtitle, F.reg, ts * 0.5, W - 2 * m).forEach(function (l) { var w = F.reg.widthOfTextAtSize(l, ts * 0.5); p.drawText(l, { x: center ? (W - w) / 2 : m, y: yy, size: ts * 0.5, font: F.reg, color: col }); yy -= ts * 0.65; });
    if (o.style === 'line') p.drawLine({ start: { x: m, y: y + ts * 1.1 }, end: { x: W - m, y: y + ts * 1.1 }, thickness: 2, color: acc });
    var by = H * 0.18;
    [o.author, o.date].filter(Boolean).forEach(function (t) { var s = Pdf.clean(t, F), w = F.reg.widthOfTextAtSize(s, 13); p.drawText(s, { x: center ? (W - w) / 2 : m, y: by, size: 13, font: F.reg, color: PL.rgb(0.2, 0.2, 0.2) }); by -= 20; });
    if (!files[0]) doc.setTitle(o.title);
    return [await UI.pdfOut(doc, files[0] ? nameOf(files[0], '_with_cover') : safeName(o.title) + '_cover.pdf')];
  } });
