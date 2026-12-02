'use strict';
/* EDIT & ANNOTATE tools */
/* Tools built on the visual page editor. */
function editorTool(def, cfg) {
  T(Object.assign({ cat: 'edit', ui: function (view) {
    view.tool.onFiles = async function (files) {
      view.body.innerHTML = ''; view.out.innerHTML = '';
      if (!files.length) return;
      var ed = CRB.Editor(view.body, files[0], cfg);
      var btn = el('button', { class: 'btn pri big', type: 'button' }, cfg.action || 'Save PDF');
      view.body.appendChild(el('div', { class: 'run' }, btn));
      try { await ed.ready; } catch (e) { UI.showError(view.out, e); return; }
      if (cfg.onReady) cfg.onReady(ed, view);
      btn.onclick = async function () {
        if (cfg.validate) { var msg = cfg.validate(ed); if (msg) { UI.toast(msg); return; } }
        btn.disabled = true; view.out.innerHTML = ''; view.progress(0.3, 'Applying changes');
        try {
          var res = await cfg.save(ed, files[0], view);
          view.done(); view.showResults(res);
        } catch (e) { view.done(); if (!e.cancel) UI.showError(view.out, e); }
        btn.disabled = false;
      };
    };
  } }, def));
}
CRB.editorTool = editorTool;
async function simpleSave(ed, f, suffix) { var doc = await Pdf.openLib(f); await ed.apply(doc); return [await UI.pdfOut(doc, nameOf(f, suffix))]; }
function needObjs(msg) { return function (ed) { return ed.objs.length ? null : msg; }; }

editorTool({ id: 'edit', name: 'Edit PDF', desc: 'Add text, images, shapes, drawings, highlights, links and notes anywhere on the page.', kw: 'editor write type add text annotate draw modify change' },
  { tools: ['select', 'text', 'image', 'rect', 'ellipse', 'line', 'arrow', 'pen', 'highlight', 'whiteout', 'link', 'note', 'check', 'cross', 'date'], tool: 'text', action: 'Save PDF', validate: needObjs('Add something to the page first.'), save: function (ed, f) { return simpleSave(ed, f, '_edited'); } });
editorTool({ id: 'add-text', name: 'Add text', desc: 'Type text anywhere on your PDF — choose font, size and colour.', kw: 'type write words typewriter fill in text box' },
  { tools: ['select', 'text', 'date'], tool: 'text', hint: 'Tap where you want the text, then type. Drag text to move it; double-tap to edit.', validate: needObjs('Tap on the page and type some text first.'), save: function (ed, f) { return simpleSave(ed, f, '_text'); } });
editorTool({ id: 'add-image', name: 'Add image', desc: 'Place a picture or logo on any page and size it exactly.', kw: 'picture logo photo insert png jpg place' },
  { tools: ['select', 'image'], tool: 'select', noStyle: true, hint: 'Press “Image” to pick a picture. Drag to move, use the blue dot to resize, or put it on all pages.', onReady: function (ed) { ed.setTool('image'); }, validate: needObjs('Add an image first.'), save: function (ed, f) { return simpleSave(ed, f, '_image'); } });
editorTool({ id: 'sign', name: 'Sign PDF', desc: 'Draw, type or upload your signature and place it on the document.', kw: 'signature e-sign esign autograph initials sign document' },
  { tools: ['select', 'signature', 'text', 'date', 'check'], tool: 'select', hint: 'Create your signature, then drag it into place and resize it. Add your name, date or a check mark too.', onReady: function (ed) { ed.setTool('signature'); }, validate: needObjs('Add your signature first.'), action: 'Sign & save', save: function (ed, f) { return simpleSave(ed, f, '_signed'); } });
editorTool({ id: 'annotate', name: 'Highlight & annotate', desc: 'Highlight, underline, draw, add arrows, boxes and comments.', kw: 'highlight markup comment review draw pen marker annotate' },
  { tools: ['select', 'highlight', 'pen', 'rect', 'ellipse', 'arrow', 'line', 'note', 'text'], tool: 'highlight', color: '#ffe600', hint: 'Drag over text to highlight it. Use Draw for freehand, Note for comments.', validate: needObjs('Add a highlight or drawing first.'), save: function (ed, f) { return simpleSave(ed, f, '_annotated'); } });
editorTool({ id: 'whiteout', name: 'White-out', desc: 'Cover text or images with white boxes, then type new text on top.', kw: 'erase hide cover correction fluid blank out remove text' },
  { tools: ['select', 'whiteout', 'text'], tool: 'whiteout', noStyle: false, hint: 'Drag over what you want to cover. Then use Text to write something new on top. (To remove content permanently, use Redact PDF.)', validate: needObjs('Drag a white box over something first.'), save: function (ed, f) { return simpleSave(ed, f, '_whiteout'); } });
editorTool({ id: 'add-links', name: 'Add links', desc: 'Make areas of a page clickable — open a website, an email or jump to a page.', kw: 'hyperlink url clickable website link page jump mailto' },
  { tools: ['select', 'link'], tool: 'link', noStyle: true, hint: 'Drag a box over the area to make clickable, then type a web address, email or page number.', validate: function (ed) { if (!ed.objs.length) return 'Draw a link area first.'; if (ed.objs.some(function (o) { return !o.url; })) return 'Every link needs a web address or page number.'; return null; }, save: function (ed, f) { return simpleSave(ed, f, '_links'); } });
editorTool({ id: 'sticky-notes', name: 'Add sticky notes', desc: 'Pin comment notes to the page that open when clicked in any PDF reader.', kw: 'comment note annotation review feedback post-it' },
  { tools: ['select', 'note'], tool: 'note', noStyle: true, hint: 'Tap where the note should go and type your comment.', validate: needObjs('Add a note first.'), save: function (ed, f) { return simpleSave(ed, f, '_notes'); } });
editorTool({ id: 'create-forms', name: 'Create fillable form', desc: 'Add text fields, checkboxes and date fields so others can fill in the PDF.', kw: 'form fields fillable interactive input checkbox acroform create' },
  { tools: ['select', 'field-text', 'field-check', 'field-date'], tool: 'field-text', noStyle: true, hint: 'Drag boxes where people should type or tick. Rename fields in the bar above the page.', validate: needObjs('Add a field first.'), action: 'Save fillable PDF', save: function (ed, f) { return simpleSave(ed, f, '_form'); } });

/* ---------- text-based stamps ---------- */
async function textWidth(doc, text, size, bold) { var f = await Pdf.font(doc, text, bold); return { font: f, w: f.widthOfTextAtSize(Pdf.clean(text, doc._crbFonts), size) }; }
/* Draw text so that its visual centre is at (cx, cy) in view space, rotated `deg` degrees counter-clockwise. */
function drawCentered(page, text, font, size, cx, cy, deg, o) {
  var t = deg * Math.PI / 180, w = font.widthOfTextAtSize(text, size), ch = size * 0.7;
  // baseline start = centre − (w/2)·x̂ − (ch/2)·ŷup, with x̂ = (cos t, −sin t) and ŷup = (−sin t, −cos t) in view space
  var x = cx - (w / 2) * Math.cos(t) + (ch / 2) * Math.sin(t);
  var y = cy + (w / 2) * Math.sin(t) + (ch / 2) * Math.cos(t);
  Pdf.V.text(page, text, x, y, Object.assign({ font: font, size: size, rotateDeg: deg }, o));
}
CRB.drawCentered = drawCentered;
function pagesSel(o, n) { return setOf(o.pages ? parsePages(o.pages, n, { unique: true }) : range(0, n)); }
var layerOpt = { k: 'layer', type: 'seg', label: 'Layer', def: 'over', options: [['over', 'On top of content'], ['under', 'Behind content']] };
T({ id: 'watermark', cat: 'edit', name: 'Add watermark', desc: 'Stamp text like CONFIDENTIAL or DRAFT across your pages.', kw: 'watermark text confidential draft copy stamp overlay transparent', multiple: true, action: 'Add watermark',
  opts: [{ k: 'text', type: 'text', label: 'Watermark text', def: 'CONFIDENTIAL' }, { k: 'size', type: 'number', label: 'Font size', def: 60, min: 6, max: 400 }, { k: 'color', type: 'color', label: 'Colour', def: '#cc0000' },
    { k: 'opacity', type: 'range', label: 'Opacity', def: 25, min: 5, max: 100, unit: '%' }, { k: 'rot', type: 'seg', label: 'Angle', def: 45, options: [[45, 'Diagonal ↗'], [0, 'Horizontal'], [-45, 'Diagonal ↘'], [90, 'Vertical']] },
    { k: 'pos', type: 'seg', label: 'Placement', def: 'center', options: [['center', 'Centre'], ['tile', 'Repeat (tiled)'], ['top', 'Top'], ['bottom', 'Bottom']] },
    { k: 'bold', type: 'check', label: 'Bold', def: true }, layerOpt, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    if (!String(o.text || '').trim()) throw new Error('Type the watermark text.');
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = pagesSel(o, pages.length), size = +o.size || 60, tw = await textWidth(doc, o.text, size, o.bold);
      var txt = Pdf.clean(o.text, doc._crbFonts);
      pages.forEach(function (p, i) {
        if (!sel[i]) return;
        var S = Pdf.viewSize(p), W = S[0], H = S[1], op = { color: pdfColor(o.color), opacity: (+o.opacity) / 100 }, deg = +o.rot;
        if (o.pos === 'tile') {
          var stepX = tw.w + size * 2, stepY = size * 3.2;
          for (var yy = -H; yy < H * 2; yy += stepY) for (var xx = -W; xx < W * 2; xx += stepX) drawCentered(p, txt, tw.font, size, xx + ((yy / stepY) % 2 ? stepX / 2 : 0), yy, deg, op);
        } else {
          var cy = o.pos === 'top' ? size * 1.2 : o.pos === 'bottom' ? H - size * 1.2 : H / 2;
          var fit = Math.min(size, (Math.min(W, H) * 1.25) / Math.max(1, tw.w / size) * (deg % 90 ? 1 : 0.8));
          if (o.pos !== 'center') fit = Math.min(size, (W * 0.9) / Math.max(1, tw.w / size));
          drawCentered(p, txt, tw.font, fit, W / 2, cy, o.pos === 'center' ? deg : 0, op);
        }
        if (o.layer === 'under') Pdf.toBack(p);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_watermarked')));
    }
    return out;
  } });
T({ id: 'image-watermark', cat: 'edit', name: 'Image watermark', desc: 'Place a logo or image watermark on every page, faded or tiled.', kw: 'logo watermark picture brand overlay', multiple: true, action: 'Add watermark',
  opts: [{ k: 'img', type: 'file', label: 'Image (PNG with transparency works best)', accept: IMG_ACCEPT }, { k: 'scale', type: 'range', label: 'Size (% of page width)', def: 40, min: 5, max: 100, unit: '%' },
    { k: 'opacity', type: 'range', label: 'Opacity', def: 30, min: 5, max: 100, unit: '%' }, { k: 'pos', type: 'select', label: 'Position', def: 'middle-center', options: CRB.POS9.concat([['tile', 'Repeat (tiled)']]) },
    { k: 'margin', type: 'number', label: 'Margin from edge (mm)', def: 10, min: 0, max: 100, show: function (o) { return o.pos !== 'middle-center' && o.pos !== 'tile'; } }, layerOpt, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    if (!o.img) throw new Error('Choose the watermark image.');
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), e = await embedAnyImage(doc, o.img.bytes, o.img.name), pages = doc.getPages(), sel = pagesSel(o, pages.length);
      pages.forEach(function (p, i) {
        if (!sel[i]) return;
        var S = Pdf.viewSize(p), w = S[0] * (+o.scale) / 100, h = w * e.height / e.width, op = { opacity: (+o.opacity) / 100 };
        if (h > S[1]) { h = S[1]; w = h * e.width / e.height; }
        if (o.pos === 'tile') { for (var y = mm2pt(8); y < S[1]; y += h * 1.5) for (var x = mm2pt(8); x < S[0]; x += w * 1.5) Pdf.V.image(p, e.img, x, y, w, h, op); }
        else { var a = Pdf.anchor(o.pos, S[0], S[1], w, h, mm2pt(+o.margin || 0)); Pdf.V.image(p, e.img, a[0], a[1], w, h, op); }
        if (o.layer === 'under') Pdf.toBack(p);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_watermarked')));
    }
    return out;
  } });
var POS6 = [['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['top-left', 'Top left']];
function numberText(fmt, n, total) {
  return fmt.replace('{roman}', CRB.roman(n).toLowerCase()).replace('{ROMAN}', CRB.roman(n)).replace(/\{n\}/g, n).replace(/\{total\}/g, total);
}
T({ id: 'page-numbers', cat: 'edit', name: 'Add page numbers', desc: 'Number your pages — pick position, style, start number and which pages.', kw: 'numbering paginate page count footer numbers', multiple: true, action: 'Add page numbers',
  opts: [{ k: 'pos', type: 'select', label: 'Position', def: 'bottom-center', options: POS6 }, { k: 'fmt', type: 'select', label: 'Style', def: '{n}', options: [['{n}', '1'], ['Page {n}', 'Page 1'], ['Page {n} of {total}', 'Page 1 of 10'], ['{n} / {total}', '1 / 10'], ['- {n} -', '- 1 -'], ['{roman}', 'i, ii, iii'], ['{ROMAN}', 'I, II, III'], ['custom', 'Custom…']] },
    { k: 'custom', type: 'text', label: 'Custom format', def: 'p. {n}', help: 'Use {n} for the number and {total} for the page count.', show: function (o) { return o.fmt === 'custom'; } },
    { k: 'start', type: 'number', label: 'First number', def: 1, min: 0 }, { k: 'skip', type: 'number', label: 'Skip first pages (e.g. cover)', def: 0, min: 0 },
    { k: 'size', type: 'number', label: 'Font size', def: 11, min: 5, max: 72 }, { k: 'color', type: 'color', label: 'Colour', def: '#000000' }, { k: 'margin', type: 'number', label: 'Distance from edge (mm)', def: 10, min: 2, max: 60 },
    { k: 'mirror', type: 'check', label: 'Mirror left/right on even pages (books)', def: false }, { k: 'countSkipped', type: 'check', label: 'Count skipped pages in the numbering', def: false }],
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), n = pages.length, skip = Math.floor(+o.skip || 0), start = Math.floor(+o.start || 0), fmt = o.fmt === 'custom' ? (o.custom || '{n}') : o.fmt;
      var total = o.countSkipped ? n + start - 1 : n - skip + start - 1;
      var font = await Pdf.font(doc, numberText(fmt, 8888, 8888));
      pages.forEach(function (p, i) {
        if (i < skip) return;
        var num = o.countSkipped ? i + start : i - skip + start;
        var s = Pdf.clean(numberText(fmt, num, total), doc._crbFonts), size = +o.size || 11, w = font.widthOfTextAtSize(s, size), S = Pdf.viewSize(p), m = mm2pt(+o.margin || 10);
        var pos = o.pos; if (o.mirror && i % 2 === 1) pos = pos.replace('right', 'TMP').replace('left', 'right').replace('TMP', 'left');
        var a = Pdf.anchor(pos, S[0], S[1], w, size * 0.72, m);
        Pdf.V.text(p, s, a[0], a[1] + size * 0.72, { font: font, size: size, color: pdfColor(o.color) });
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_numbered')));
    }
    return out;
  } });
function tokens(s, ctx) { return String(s || '').replace(/\{n\}/g, ctx.n).replace(/\{total\}/g, ctx.total).replace(/\{date\}/g, ctx.date).replace(/\{file\}/g, ctx.file).replace(/\{title\}/g, ctx.title).replace(/\{time\}/g, ctx.time); }
T({ id: 'header-footer', cat: 'edit', name: 'Header & footer', desc: 'Add text to the top and bottom of pages — with page numbers, date and file name.', kw: 'header footer running head title date top bottom', multiple: true, action: 'Add header & footer',
  opts: [{ k: 'hl', type: 'text', label: 'Header left', def: '' }, { k: 'hc', type: 'text', label: 'Header centre', def: '{title}' }, { k: 'hr', type: 'text', label: 'Header right', def: '{date}' },
    { k: 'fl', type: 'text', label: 'Footer left', def: '{file}' }, { k: 'fc', type: 'text', label: 'Footer centre', def: '' }, { k: 'fr', type: 'text', label: 'Footer right', def: 'Page {n} of {total}' },
    { k: 'info', type: 'info', text: 'Placeholders: {n} page number · {total} page count · {date} today · {time} · {file} file name · {title} document title' },
    { k: 'size', type: 'number', label: 'Font size', def: 9, min: 5, max: 40 }, { k: 'color', type: 'color', label: 'Colour', def: '#444444' }, { k: 'margin', type: 'number', label: 'Distance from edge (mm)', def: 8, min: 2, max: 50 },
    { k: 'line', type: 'check', label: 'Draw a separator line', def: false }, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    var out = [], now = new Date();
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = pagesSel(o, pages.length), size = +o.size || 9, m = mm2pt(+o.margin || 8);
      var all = [o.hl, o.hc, o.hr, o.fl, o.fc, o.fr].join(' ') + f.name + (doc.getTitle() || '');
      var font = await Pdf.font(doc, all + '0123456789');
      pages.forEach(function (p, i) {
        if (!sel[i]) return;
        var S = Pdf.viewSize(p), ctx = { n: i + 1, total: pages.length, date: now.toLocaleDateString(), time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), file: baseName(f.name), title: doc.getTitle() || baseName(f.name) };
        [['hl', 'top-left'], ['hc', 'top-center'], ['hr', 'top-right'], ['fl', 'bottom-left'], ['fc', 'bottom-center'], ['fr', 'bottom-right']].forEach(function (k) {
          var s = Pdf.clean(tokens(o[k[0]], ctx), doc._crbFonts); if (!s.trim()) return;
          var w = font.widthOfTextAtSize(s, size), maxW = S[0] / 3 - m; if (w > maxW * 1.4) { while (s.length > 3 && font.widthOfTextAtSize(s + '…', size) > maxW * 1.4) s = s.slice(0, -1); s += '…'; w = font.widthOfTextAtSize(s, size); }
          var a = Pdf.anchor(k[1], S[0], S[1], w, size * 0.72, m);
          Pdf.V.text(p, s, a[0], a[1] + size * 0.72, { font: font, size: size, color: pdfColor(o.color) });
        });
        if (o.line) {
          var ly = m + size * 0.72 + 4, fy = S[1] - m - size * 0.72 - 4;
          if (o.hl || o.hc || o.hr) Pdf.V.path(p, [[m, ly], [S[0] - m, ly]], { borderColor: pdfColor(o.color), borderWidth: 0.5 });
          if (o.fl || o.fc || o.fr) Pdf.V.path(p, [[m, fy], [S[0] - m, fy]], { borderColor: pdfColor(o.color), borderWidth: 0.5 });
        }
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_header_footer')));
    }
    return out;
  } });
T({ id: 'bates', cat: 'edit', name: 'Bates numbering', desc: 'Add legal Bates numbers (e.g. ABC000001) across one or many documents.', kw: 'legal law discovery bates stamp sequential numbering identifier', multiple: true, action: 'Add Bates numbers',
  opts: [{ k: 'prefix', type: 'text', label: 'Prefix', def: 'DOC' }, { k: 'start', type: 'number', label: 'Start number', def: 1, min: 0 }, { k: 'digits', type: 'number', label: 'Digits', def: 6, min: 1, max: 12 }, { k: 'suffix', type: 'text', label: 'Suffix', def: '' },
    { k: 'pos', type: 'select', label: 'Position', def: 'bottom-right', options: POS6 }, { k: 'size', type: 'number', label: 'Font size', def: 10, min: 5, max: 40 }, { k: 'margin', type: 'number', label: 'Distance from edge (mm)', def: 8, min: 2, max: 50 },
    { k: 'box', type: 'check', label: 'White box behind the number', def: true }],
  run: async function (files, o, v) {
    var out = [], num = Math.floor(+o.start || 0), notes = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), first = num, font = await Pdf.font(doc, (o.prefix || '') + (o.suffix || '') + '0123456789', true);
      pages.forEach(function (p) {
        var s = Pdf.clean((o.prefix || '') + pad(num, Math.floor(+o.digits || 6)) + (o.suffix || ''), doc._crbFonts), size = +o.size || 10, w = font.widthOfTextAtSize(s, size), S = Pdf.viewSize(p);
        var a = Pdf.anchor(o.pos, S[0], S[1], w, size * 0.72, mm2pt(+o.margin || 8));
        if (o.box) Pdf.V.rect(p, a[0] - 3, a[1] - 3, w + 6, size * 0.72 + 6, { color: PL.rgb(1, 1, 1) });
        Pdf.V.text(p, s, a[0], a[1] + size * 0.72, { font: font, size: size, color: PL.rgb(0, 0, 0) });
        num++;
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_bates')));
      notes.push(f.name + ': ' + (o.prefix || '') + pad(first, +o.digits) + ' – ' + (o.prefix || '') + pad(num - 1, +o.digits));
    }
    return { files: out, note: notes.join(' · ') };
  } });
var STAMPS = [['APPROVED', '#1a7f37'], ['REJECTED', '#c62828'], ['DRAFT', '#555555'], ['CONFIDENTIAL', '#c62828'], ['PAID', '#1a7f37'], ['RECEIVED', '#1f4fbf'], ['COPY', '#555555'], ['VOID', '#c62828'], ['URGENT', '#c62828'], ['FINAL', '#1f4fbf'], ['REVIEWED', '#1f4fbf'], ['NOT APPROVED', '#c62828'], ['custom', '#c62828']];
T({ id: 'stamp', cat: 'edit', name: 'Add stamp', desc: 'Rubber-stamp pages with APPROVED, PAID, RECEIVED, DRAFT and more — with the date.', kw: 'rubber stamp approved paid received draft void seal', multiple: true, action: 'Stamp',
  opts: [{ k: 'kind', type: 'select', label: 'Stamp', def: 'APPROVED', options: STAMPS.map(function (s) { return [s[0], s[0] === 'custom' ? 'Custom text…' : s[0]]; }), onChange: function (v, o) { var s = STAMPS.find(function (x) { return x[0] === v; }); if (s) o.color = s[1]; } },
    { k: 'custom', type: 'text', label: 'Custom text', def: 'CHECKED', show: function (o) { return o.kind === 'custom'; } }, { k: 'date', type: 'check', label: 'Add today’s date', def: true }, { k: 'by', type: 'text', label: 'Extra line (e.g. name)', def: '' },
    { k: 'color', type: 'color', label: 'Colour', def: '#1a7f37' }, { k: 'pos', type: 'select', label: 'Position', def: 'top-right', options: CRB.POS9 }, { k: 'size', type: 'number', label: 'Size', def: 26, min: 8, max: 120 },
    { k: 'rot', type: 'number', label: 'Tilt (degrees)', def: 12, min: -90, max: 90 }, { k: 'opacity', type: 'range', label: 'Opacity', def: 85, min: 10, max: 100, unit: '%' }, { k: 'pages', type: 'pages', label: 'Pages', def: '1' }],
  run: async function (files, o, v) {
    var out = [], title = o.kind === 'custom' ? (o.custom || 'STAMP') : o.kind, lines = [title];
    if (o.date) lines.push(new Date().toLocaleDateString()); if (o.by) lines.push(o.by);
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = pagesSel(o, pages.length), size = +o.size || 26;
      var F = await Pdf.fonts(doc, lines.join(' ')), col = pdfColor(o.color), op = (+o.opacity) / 100;
      var widths = lines.map(function (l, i) { return (i ? F.bold : F.bold).widthOfTextAtSize(Pdf.clean(l, F), i ? size * 0.45 : size); });
      var bw = Math.max.apply(0, widths) + size * 0.8, bh = size * 1.1 + (lines.length - 1) * size * 0.6 + size * 0.2;
      pages.forEach(function (p, i) {
        if (!sel[i]) return;
        var S = Pdf.viewSize(p), deg = +o.rot || 0, t = deg * Math.PI / 180;
        var ext = [Math.abs(bw * Math.cos(t)) + Math.abs(bh * Math.sin(t)), Math.abs(bw * Math.sin(t)) + Math.abs(bh * Math.cos(t))];
        var a = Pdf.anchor(o.pos, S[0], S[1], ext[0], ext[1], mm2pt(10)), cx = a[0] + ext[0] / 2, cy = a[1] + ext[1] / 2;
        // rectangle corners rotated around centre (view space, y down, CCW visual)
        var rot = function (x, y) { return [cx + x * Math.cos(t) + y * Math.sin(t), cy - x * Math.sin(t) + y * Math.cos(t)]; };
        var pts = [[-bw / 2, -bh / 2], [bw / 2, -bh / 2], [bw / 2, bh / 2], [-bw / 2, bh / 2]].map(function (q) { return rot(q[0], q[1]); });
        Pdf.V.path(p, pts, { borderColor: col, borderWidth: Math.max(1.5, size / 9), borderOpacity: op }, true);
        var pts2 = [[-bw / 2 + size * 0.15, -bh / 2 + size * 0.15], [bw / 2 - size * 0.15, -bh / 2 + size * 0.15], [bw / 2 - size * 0.15, bh / 2 - size * 0.15], [-bw / 2 + size * 0.15, bh / 2 - size * 0.15]].map(function (q) { return rot(q[0], q[1]); });
        Pdf.V.path(p, pts2, { borderColor: col, borderWidth: Math.max(0.6, size / 30), borderOpacity: op }, true);
        var yOff = -bh / 2 + size * 0.2 + size * 0.55;
        lines.forEach(function (l, k) {
          var sz = k ? size * 0.45 : size, c = rot(0, yOff);
          drawCentered(p, Pdf.clean(l, F), F.bold, sz, c[0], c[1], deg, { color: col, opacity: op });
          yOff += k ? size * 0.6 : size * 0.55 + size * 0.45;
        });
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_stamped')));
    }
    return out;
  } });

/* ---------- forms ---------- */
function fieldKind(f) { var n = f.constructor && f.constructor.name; if (f instanceof PL.PDFTextField) return 'text'; if (f instanceof PL.PDFCheckBox) return 'check'; if (f instanceof PL.PDFRadioGroup) return 'radio'; if (f instanceof PL.PDFDropdown) return 'dropdown'; if (f instanceof PL.PDFOptionList) return 'list'; if (f instanceof PL.PDFButton) return 'button'; if (f instanceof PL.PDFSignature) return 'signature'; return n || 'other'; }
function fieldValue(f) { var k = fieldKind(f); try { if (k === 'text') return f.getText() || ''; if (k === 'check') return f.isChecked(); if (k === 'radio') return f.getSelected() || ''; if (k === 'dropdown' || k === 'list') return f.getSelected(); } catch (e) { } return null; }
async function setFieldValue(doc, f, val) {
  var k = fieldKind(f);
  if (k === 'text') { var s = val == null ? '' : String(val); var ml = f.getMaxLength && f.getMaxLength(); if (ml && s.length > ml) s = s.slice(0, ml); f.setText(s); }
  else if (k === 'check') { if (val === true || /^(true|yes|on|1|x|checked)$/i.test(String(val))) f.check(); else f.uncheck(); }
  else if (k === 'radio') { if (val && f.getOptions().indexOf(String(val)) >= 0) f.select(String(val)); else if (!val) f.clear(); }
  else if (k === 'dropdown') { if (val == null || val === '' || (Array.isArray(val) && !val.length)) f.clear(); else f.select(Array.isArray(val) ? val[0] : String(val)); }
  else if (k === 'list') { var arr = Array.isArray(val) ? val : String(val || '').split(/\s*;\s*/).filter(Boolean); if (arr.length) f.select(arr); else f.clear(); }
}
async function finishForm(doc, flatten) {
  var form = doc.getForm(), vals = form.getFields().map(function (f) { var v = fieldValue(f); return Array.isArray(v) ? v.join('') : typeof v === 'string' ? v : ''; }).join('');
  if (!isWinAnsi(vals)) { doc.registerFontkit(window.fontkit); var font = await doc.embedFont(b64ToBytes(window.CRB_FONTS.sans), { subset: false }); form.updateFieldAppearances(font); }
  else { try { form.updateFieldAppearances(); } catch (e) { } }
  if (flatten) form.flatten({ updateFieldAppearances: false });
}
T({ id: 'fill-forms', cat: 'edit', name: 'Fill PDF form', desc: 'Fill in the fields of a fillable PDF form and save it — optionally locked.', kw: 'fill form fields acroform application type in complete', action: 'Save filled form',
  ui: function (view) {
    view.tool.onFiles = async function (files) {
      view.body.innerHTML = ''; view.out.innerHTML = '';
      if (!files.length) return;
      var f = files[0], doc = await Pdf.openLib(f);
      var fields = doc.catalog.get(PN('AcroForm')) ? doc.getForm().getFields() : [];
      if (!fields.length) { view.body.appendChild(el('div', { class: 'msg' }, 'This PDF has no fillable fields. Use “Add text” to type on it, or “Create fillable form” to add fields.')); return; }
      var inputs = [], box = el('div', { class: 'panel' });
      fields.forEach(function (fl) {
        var k = fieldKind(fl), name = fl.getName(), ro = fl.isReadOnly && fl.isReadOnly(), val = fieldValue(fl), ctl;
        if (k === 'button' || k === 'signature') return;
        var lab = el('label', { style: { fontWeight: 600, fontSize: '13px' } }, name.replace(/[._]/g, ' ') + (ro ? ' (read-only)' : ''));
        if (k === 'text') { var ml = fl.isMultiline && fl.isMultiline(); ctl = el(ml ? 'textarea' : 'input', { class: 'field', type: 'text', rows: 3, disabled: ro }); ctl.value = val || ''; }
        else if (k === 'check') { ctl = el('input', { type: 'checkbox', checked: !!val, disabled: ro, style: { width: '20px', height: '20px' } }); }
        else if (k === 'radio' || k === 'dropdown') { ctl = el('select', { class: 'field', disabled: ro }); ctl.appendChild(el('option', { value: '' }, '—')); fl.getOptions().forEach(function (op) { ctl.appendChild(el('option', { value: op }, op)); }); ctl.value = Array.isArray(val) ? (val[0] || '') : (val || ''); }
        else if (k === 'list') { ctl = el('select', { class: 'field', multiple: true, disabled: ro, size: Math.min(6, fl.getOptions().length) }); fl.getOptions().forEach(function (op) { ctl.appendChild(el('option', { value: op, selected: (val || []).indexOf(op) >= 0 }, op)); }); }
        else return;
        inputs.push({ f: fl, k: k, ctl: ctl, ro: ro });
        box.appendChild(el('div', { class: 'opt', style: { marginBottom: '10px' } }, k === 'check' ? el('label', { class: 'chk' }, ctl, name.replace(/[._]/g, ' ')) : [lab, ctl]));
      });
      var flat = el('input', { type: 'checkbox' });
      view.body.append(el('p', { class: 'small mut', style: { marginTop: '12px' } }, fields.length + ' field(s) found.'), box, el('label', { class: 'chk', style: { marginTop: '10px' } }, flat, 'Lock the form after filling (flatten)'));
      var btn = el('button', { class: 'btn pri big', type: 'button' }, 'Save filled form');
      view.body.appendChild(el('div', { class: 'run' }, btn));
      btn.onclick = async function () {
        btn.disabled = true; view.out.innerHTML = '';
        try {
          var d2 = await Pdf.openLib(f), form = d2.getForm();
          for (var it of inputs) {
            if (it.ro) continue;
            var fl2 = form.getField(it.f.getName()), v2;
            if (it.k === 'check') v2 = it.ctl.checked; else if (it.k === 'list') v2 = Array.from(it.ctl.selectedOptions).map(function (x) { return x.value; }); else v2 = it.ctl.value;
            await setFieldValue(d2, fl2, v2);
          }
          await finishForm(d2, flat.checked);
          view.showResults([outFile(nameOf(f, '_filled'), await Pdf.save(d2, { updateFieldAppearances: false }))]);
        } catch (e) { UI.showError(view.out, e); }
        btn.disabled = false;
      };
    };
  } });
T({ id: 'export-form-data', cat: 'edit', name: 'Export form data', desc: 'Save the values typed into a PDF form as JSON and CSV.', kw: 'form data export fields values json csv extract responses', multiple: true, action: 'Export data',
  run: async function (files, o, v) {
    var rows = [], allKeys = {}, json = {};
    for (var f of files) {
      var doc = await Pdf.openLib(f), data = {};
      if (doc.catalog.get(PN('AcroForm'))) doc.getForm().getFields().forEach(function (fl) { var k = fieldKind(fl); if (k === 'button' || k === 'signature') return; var val = fieldValue(fl); data[fl.getName()] = val; allKeys[fl.getName()] = 1; });
      json[f.name] = data; rows.push([f.name, data]);
    }
    var keys = Object.keys(allKeys);
    if (!keys.length) throw new Error('No form fields found.');
    var q = function (c) { c = Array.isArray(c) ? c.join('; ') : c == null ? '' : String(c); return /["\n,;]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
    var csv = '\ufeff' + ['file'].concat(keys).map(q).join(',') + '\r\n' + rows.map(function (r) { return [r[0]].concat(keys.map(function (k) { return r[1][k]; })).map(q).join(','); }).join('\r\n');
    var single = files.length === 1 ? json[files[0].name] : json;
    var tbl = el('div', { class: 'tablewrap' }, el('table', null, el('tr', null, el('th', null, 'Field'), files.length === 1 ? el('th', null, 'Value') : el('th', null, 'Files')), keys.map(function (k) { return el('tr', null, el('td', null, k), el('td', null, files.length === 1 ? String(rows[0][1][k]) : rows.length)); })));
    return { files: [outFile(nameOf(files[0], '_form_data', 'json'), new Blob([JSON.stringify(single, null, 2)], { type: 'application/json' })), outFile(nameOf(files[0], '_form_data', 'csv'), new Blob([csv], { type: 'text/csv' }))], el: tbl, note: keys.length + ' field(s) exported.' };
  } });
T({ id: 'import-form-data', cat: 'edit', name: 'Import form data', desc: 'Fill a PDF form automatically from a JSON file of field values.', kw: 'form data import fill json auto populate prefill', action: 'Fill form',
  opts: [{ k: 'data', type: 'file', label: 'JSON data file', accept: '.json,application/json' }, { k: 'flat', type: 'check', label: 'Lock the form after filling (flatten)', def: false },
    { k: 'info', type: 'info', text: 'Format: { "field name": "value", "checkbox name": true }. Export form data from a filled PDF to see the exact names.' }],
  run: async function (files, o, v) {
    if (!o.data) throw new Error('Choose the JSON data file.');
    var data; try { data = JSON.parse(decodeText(o.data.bytes)); } catch (e) { throw new Error('That JSON file could not be read: ' + e.message); }
    if (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 1 && typeof data[Object.keys(data)[0]] === 'object' && /\.pdf$/i.test(Object.keys(data)[0])) data = data[Object.keys(data)[0]];
    var f = files[0], doc = await Pdf.openLib(f);
    if (!doc.catalog.get(PN('AcroForm'))) throw new Error('This PDF has no form fields.');
    var form = doc.getForm(), set = 0, missing = [];
    for (var k in data) { var fl; try { fl = form.getField(k); } catch (e) { missing.push(k); continue; } await setFieldValue(doc, fl, data[k]); set++; }
    await finishForm(doc, o.flat);
    return { files: [outFile(nameOf(f, '_filled'), await Pdf.save(doc, { updateFieldAppearances: false }))], note: set + ' field(s) filled.' + (missing.length ? ' Not found in this PDF: ' + missing.slice(0, 8).join(', ') + (missing.length > 8 ? '…' : '') : '') };
  } });

/* ---------- document structure ---------- */
T({ id: 'bookmarks', cat: 'edit', name: 'Edit bookmarks', desc: 'Add, rename, nest and reorder the bookmarks (table of contents) of a PDF.', kw: 'outline toc table of contents navigation chapters sidebar', action: 'Save bookmarks',
  ui: function (view) {
    view.tool.onFiles = async function (files) {
      view.body.innerHTML = ''; view.out.innerHTML = ''; if (!files.length) return;
      var f = files[0], n = (await Pdf.openJs(f)).numPages, items = (await CRB.readOutline(f)).map(function (b) { return { title: b.title, page: (b.page == null ? 0 : b.page) + 1, level: b.level }; });
      var list = el('div', { class: 'list-ed' });
      function draw() {
        list.innerHTML = '';
        if (!items.length) list.appendChild(el('p', { class: 'mut small' }, 'No bookmarks yet. Add one below.'));
        items.forEach(function (it, i) {
          var t = el('input', { type: 'text', class: 'field', value: it.title, 'aria-label': 'Bookmark title', style: { marginLeft: (it.level * 22) + 'px' } }); t.oninput = function () { it.title = t.value; };
          var p = el('input', { type: 'number', class: 'field', min: 1, max: n, value: it.page, 'aria-label': 'Page', title: 'Page' }); p.onchange = function () { it.page = clamp(Math.floor(+p.value || 1), 1, n); p.value = it.page; };
          list.appendChild(el('div', { class: 'r' }, t, el('span', { class: 'small mut' }, 'p.'), p,
            el('button', { class: 'btn sm', type: 'button', title: 'Outdent', 'aria-label': 'Outdent', onclick: function () { it.level = Math.max(0, it.level - 1); draw(); } }, '⇤'),
            el('button', { class: 'btn sm', type: 'button', title: 'Indent (make a sub-bookmark)', 'aria-label': 'Indent', onclick: function () { if (i > 0) it.level = Math.min(items[i - 1].level + 1, it.level + 1); draw(); } }, '⇥'),
            el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Move up', disabled: i === 0, onclick: function () { items.splice(i - 1, 0, items.splice(i, 1)[0]); draw(); } }, '↑'),
            el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Move down', disabled: i === items.length - 1, onclick: function () { items.splice(i + 1, 0, items.splice(i, 1)[0]); draw(); } }, '↓'),
            el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Delete bookmark', onclick: function () { items.splice(i, 1); draw(); } }, '✕')));
        });
      }
      var add = el('button', { class: 'btn', type: 'button', onclick: function () { var last = items[items.length - 1]; items.push({ title: 'Bookmark ' + (items.length + 1), page: last ? Math.min(n, last.page + 1) : 1, level: 0 }); draw(); } }, '+ Add bookmark');
      var auto = el('button', { class: 'btn', type: 'button', onclick: async function () {
        auto.disabled = true; var pages = await Pdf.allText(f), body = 0, found = [];
        var all = []; pages.forEach(function (pg) { all = all.concat(pg.lines); }); body = Pdf.bodySize(all);
        pages.forEach(function (pg) { Pdf.toParagraphs(pg.lines, body).forEach(function (pp) { if (pp.level && pp.level <= 2 && pp.text.length > 1 && pp.text.length < 90) found.push({ title: pp.text, page: pg.index + 1, level: pp.level - 1 }); }); });
        if (!found.length) UI.toast('No headings detected.'); else { items = found; draw(); UI.toast(found.length + ' headings found.'); }
        auto.disabled = false;
      } }, 'Detect from headings');
      var perPage = el('button', { class: 'btn', type: 'button', onclick: function () { items = range(0, n).map(function (i) { return { title: 'Page ' + (i + 1), page: i + 1, level: 0 }; }); draw(); } }, 'One per page');
      var save = el('button', { class: 'btn pri big', type: 'button' }, 'Save bookmarks');
      view.body.append(el('div', { class: 'panel' }, list, el('div', { class: 'run' }, add, auto, perPage)), el('div', { class: 'run' }, save));
      save.onclick = async function () {
        save.disabled = true;
        try { var doc = await Pdf.openLib(f); CRB.writeOutline(doc, items.filter(function (x) { return x.title.trim(); }).map(function (x) { return { title: x.title, page: x.page - 1, level: x.level }; })); doc.catalog.set(PN('PageMode'), PN(items.length ? 'UseOutlines' : 'UseNone')); view.showResults([await UI.pdfOut(doc, nameOf(f, '_bookmarks'))]); }
        catch (e) { UI.showError(view.out, e); }
        save.disabled = false;
      };
      draw();
    };
  } });
function toInputDate(d) { return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) : ''; }
T({ id: 'metadata', cat: 'edit', name: 'Edit metadata', desc: 'Change the title, author, subject, keywords and dates stored in a PDF.', kw: 'properties title author subject keywords info document details', action: 'Save metadata',
  opts: [{ k: 'title', type: 'text', label: 'Title', def: '' }, { k: 'author', type: 'text', label: 'Author', def: '' }, { k: 'subject', type: 'text', label: 'Subject', def: '' }, { k: 'keywords', type: 'text', label: 'Keywords (comma separated)', def: '' },
    { k: 'creator', type: 'text', label: 'Creator (application)', def: '' }, { k: 'producer', type: 'text', label: 'Producer', def: '' }, { k: 'created', type: 'date', label: 'Created', def: '' }, { k: 'modified', type: 'date', label: 'Modified', def: '' },
    { k: 'showTitle', type: 'check', label: 'Show the title (not file name) in the viewer window', def: true }],
  onFiles: async function (files, view) {
    if (!files.length) return;
    var d = await Pdf.openLib(files[0]), o = view.opts;
    o.title = d.getTitle() || ''; o.author = d.getAuthor() || ''; o.subject = d.getSubject() || ''; o.keywords = d.getKeywords() || ''; o.creator = d.getCreator() || ''; o.producer = d.getProducer() || '';
    o.created = toInputDate(d.getCreationDate()); o.modified = toInputDate(d.getModificationDate());
  },
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f);
    doc.setTitle(o.title || '', { showInWindowTitleBar: !!o.showTitle && !!o.title }); doc.setAuthor(o.author || ''); doc.setSubject(o.subject || ''); doc.setKeywords(String(o.keywords || '').split(/\s*,\s*/).filter(Boolean));
    doc.setCreator(o.creator || ''); doc.setProducer(o.producer || '');
    if (o.created) doc.setCreationDate(new Date(o.created + 'T12:00:00')); if (o.modified) doc.setModificationDate(new Date(o.modified + 'T12:00:00')); else doc.setModificationDate(new Date());
    var meta = doc.catalog.get(PN('Metadata')); if (meta) doc.catalog.delete(PN('Metadata')); // old XMP would contradict the new values
    return [await UI.pdfOut(doc, nameOf(f, ''))];
  } });
T({ id: 'add-attachments', cat: 'edit', name: 'Add attachments', desc: 'Embed any files (spreadsheets, images, source files) inside your PDF.', kw: 'attach embed file paperclip include', action: 'Attach files',
  opts: [{ k: 'att', type: 'file', label: 'Files to attach', accept: '*', multiple: true }, { k: 'desc', type: 'text', label: 'Description (optional)', def: '' }],
  run: async function (files, o, v) {
    if (!o.att || !o.att.length) throw new Error('Choose the files to attach.');
    var f = files[0], doc = await Pdf.openLib(f);
    for (var a of o.att) await doc.attach(a.bytes, a.name, { mimeType: a.type || mimeOf(a.name), description: o.desc || undefined, creationDate: new Date(), modificationDate: new Date() });
    doc.catalog.set(PN('PageMode'), PN('UseAttachments'));
    return { files: [await UI.pdfOut(doc, nameOf(f, '_with_attachments'))], note: o.att.length + ' file(s) attached. Open the attachments panel (📎) in your PDF reader to see them.' };
  } });
T({ id: 'extract-attachments', cat: 'edit', name: 'Extract attachments', desc: 'Save the files that are embedded inside a PDF.', kw: 'attachments embedded files paperclip save get', action: 'Extract attachments',
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), out = [], seen = {};
    var att = await d.getAttachments();
    if (att) Object.keys(att).forEach(function (k) { var a = att[k]; var nm = a.filename || k; seen[nm] = 1; out.push(outFile(nm, a.content)); });
    for (var i = 1; i <= d.numPages; i++) {
      var p = await d.getPage(i), an = await p.getAnnotations();
      an.forEach(function (a) { if (a.file && a.file.content) { var nm = a.file.filename || ('attachment_p' + i); if (!seen[nm]) { seen[nm] = 1; out.push(outFile(nm, a.file.content)); } } });
    }
    if (!out.length) return { title: 'No attachments', note: 'This PDF has no embedded files.', files: [] };
    return { files: out, zipName: baseName(f.name) + '_attachments' };
  } });

/* ---------- appearance ---------- */
T({ id: 'background', cat: 'edit', name: 'Page background colour', desc: 'Give pages a coloured background (behind the existing content).', kw: 'background colour color tint paper', multiple: true, action: 'Apply background',
  opts: [{ k: 'color', type: 'color', label: 'Colour', def: '#fff8e1' }, { k: 'opacity', type: 'range', label: 'Strength', def: 100, min: 5, max: 100, unit: '%' }, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = pagesSel(o, pages.length);
      pages.forEach(function (p, i) { if (!sel[i]) return; var m = p.getMediaBox(); p.drawRectangle({ x: m.x, y: m.y, width: m.width, height: m.height, color: pdfColor(o.color), opacity: (+o.opacity) / 100 }); Pdf.toBack(p); });
      out.push(await UI.pdfOut(doc, nameOf(f, '_background')));
    }
    return out;
  } });
T({ id: 'border', cat: 'edit', name: 'Add page border', desc: 'Draw a frame around every page — solid, double or dashed.', kw: 'frame border outline box edge', multiple: true, action: 'Add border',
  opts: [{ k: 'style', type: 'seg', label: 'Style', def: 'solid', options: [['solid', 'Solid'], ['double', 'Double'], ['dashed', 'Dashed']] }, { k: 'width', type: 'number', label: 'Line width (pt)', def: 1.5, min: 0.25, max: 20, step: 0.25 },
    { k: 'color', type: 'color', label: 'Colour', def: '#000000' }, { k: 'margin', type: 'number', label: 'Distance from edge (mm)', def: 10, min: 0, max: 80 }, { k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = pagesSel(o, pages.length), m = mm2pt(+o.margin || 0), w = +o.width || 1;
      pages.forEach(function (p, i) {
        if (!sel[i]) return; var S = Pdf.viewSize(p);
        var box = function (inset) { return [[m + inset, m + inset], [S[0] - m - inset, m + inset], [S[0] - m - inset, S[1] - m - inset], [m + inset, S[1] - m - inset]]; };
        var op = { borderColor: pdfColor(o.color), borderWidth: w };
        if (o.style === 'dashed') op.borderDashArray = [w * 4, w * 3];
        Pdf.V.path(p, box(w / 2), op, true);
        if (o.style === 'double') Pdf.V.path(p, box(w * 3), { borderColor: pdfColor(o.color), borderWidth: w / 2 }, true);
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_border')));
    }
    return out;
  } });
T({ id: 'invert', cat: 'edit', name: 'Invert colours (dark mode)', desc: 'Make a light PDF dark — white text on black — for night reading.', kw: 'dark mode night negative invert colors black background', action: 'Invert colours',
  opts: [{ k: 'dpi', type: 'range', label: 'Resolution', def: 150, min: 72, max: 300, step: 6, unit: ' dpi' }, { k: 'soft', type: 'check', label: 'Soft dark gray instead of pure black', def: true }],
  run: async function (files, o, v) {
    var f = files[0];
    var rd = await Pdf.rasterize(f, { dpi: +o.dpi, quality: 0.85, filter: function (d) { Px.invert(d); if (o.soft) for (var i = 0; i < d.length; i += 4) { d[i] = 24 + d[i] * 0.86; d[i + 1] = 24 + d[i + 1] * 0.86; d[i + 2] = 26 + d[i + 2] * 0.86; } } }, function (p, m) { v.progress(p, m); });
    return { files: [await UI.pdfOut(rd, nameOf(f, '_dark'))], note: 'Pages are converted to images, so text can no longer be selected.' };
  } });
T({ id: 'add-qr', cat: 'edit', name: 'Add QR code', desc: 'Put a scannable QR code (link, text, contact) on your pages.', kw: 'qr code barcode link url scan smartphone', multiple: true, action: 'Add QR code',
  opts: [{ k: 'text', type: 'textarea', label: 'QR content (web address or text)', def: 'https://', rows: 2 }, { k: 'size', type: 'number', label: 'Size (mm)', def: 25, min: 8, max: 200 },
    { k: 'pos', type: 'select', label: 'Position', def: 'bottom-right', options: CRB.POS9 }, { k: 'margin', type: 'number', label: 'Distance from edge (mm)', def: 8, min: 0, max: 80 },
    { k: 'ecl', type: 'seg', label: 'Error correction', def: 'M', options: [['L', 'Low'], ['M', 'Medium'], ['Q', 'High'], ['H', 'Highest']] }, { k: 'color', type: 'color', label: 'Colour', def: '#000000' },
    { k: 'pages', type: 'pages', label: 'Pages', def: '1' }],
  run: async function (files, o, v) {
    var txt = String(o.text || '').trim(); if (!txt || txt === 'https://') throw new Error('Type what the QR code should contain.');
    var q = CRB.QR.toPath(txt, o.ecl), out = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), pages = doc.getPages(), sel = pagesSel(o, pages.length), size = mm2pt(+o.size || 25);
      pages.forEach(function (p, i) {
        if (!sel[i]) return; var S = Pdf.viewSize(p), a = Pdf.anchor(o.pos, S[0], S[1], size, size, mm2pt(+o.margin || 0)), unit = size / q.n;
        Pdf.V.rect(p, a[0], a[1], size, size, { color: PL.rgb(1, 1, 1) });
        var m = Pdf.viewMatrix(p), r = Pdf.rot(p), o0 = Pdf.mapPt(m, a[0], a[1]);
        p.drawSvgPath(q.d, { x: o0[0], y: o0[1], scale: unit, color: pdfColor(o.color), rotate: PL.degrees(r) });
      });
      out.push(await UI.pdfOut(doc, nameOf(f, '_qr')));
    }
    var prev = CRB.QR.toCanvas(txt, o.ecl, 5); prev.style.maxWidth = '160px'; prev.style.imageRendering = 'pixelated';
    return { files: out, el: el('div', { style: { marginBottom: '10px' } }, prev) };
  } });
