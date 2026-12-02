'use strict';
/* Core PDF engine: loading (pdf.js for rendering/reading, pdf-lib for writing), rendering, text extraction, page geometry. */
var Pdf = CRB.Pdf = {};
var _pdfjsP = null, _pdfWorker = null;
Pdf.lib = function () {
  if (!_pdfjsP) _pdfjsP = (async function () {
    var src = document.getElementById('lib-pdfjs').textContent;
    var m = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    var w = document.getElementById('lib-pdfjs-worker').textContent;
    var port = new Worker(URL.createObjectURL(new Blob([w], { type: 'text/javascript' })), { type: 'module' });
    m.GlobalWorkerOptions.workerPort = port;
    _pdfWorker = new m.PDFWorker({ port: port });
    return m;
  })().catch(function (e) { _pdfjsP = null; throw new Error('The PDF reader could not start on this browser (' + (e && e.message) + '). Please update your browser.'); });
  return _pdfjsP;
};
function cancelErr() { var e = new Error('Cancelled'); e.cancel = true; return e; }
CRB.cancelErr = cancelErr;

/* ---------- opening ---------- */
Pdf.openJs = async function (entry) {
  if (entry._js) return entry._js;
  var lib = await Pdf.lib(), pw = entry.password;
  for (;;) {
    try {
      var task = lib.getDocument({ worker: _pdfWorker, data: entry.bytes.slice(), password: pw || undefined, isEvalSupported: false, useSystemFonts: true, enableXfa: false, stopAtErrors: false, fontExtraProperties: true });
      var d = await task.promise;
      entry.password = pw; entry._js = d; entry.pages = d.numPages;
      return d;
    } catch (e) {
      if (e && e.name === 'PasswordException') {
        pw = await UI.askPassword(entry.name, e.code === 2);
        if (pw == null) throw cancelErr();
        continue;
      }
      throw new Error('“' + entry.name + '” could not be opened as a PDF' + (e && e.message ? ' (' + e.message + ')' : '') + '. If it is damaged, try the Repair PDF tool.');
    }
  }
};
Pdf.closeJs = function (entry) { if (entry && entry._js) { try { entry._js.destroy(); } catch (e) { } entry._js = null; } };

Pdf.openLib = async function (entry, opt) {
  opt = opt || {};
  try {
    return await PL.PDFDocument.load(entry.bytes, { updateMetadata: false, throwOnInvalidObject: false, ignoreEncryption: !!opt.ignoreEncryption });
  } catch (e) {
    if (e instanceof PL.EncryptedPDFError || /is encrypted/i.test(e && e.message)) {
      var pw = entry.password || '';
      for (;;) {
        try { var r = await Sec.openEncrypted(entry.bytes, pw); entry.password = pw; entry.secInfo = r.info; return r.doc; }
        catch (err) {
          if (err.code === 'PASSWORD') { pw = await UI.askPassword(entry.name, !!pw); if (pw == null) throw cancelErr(); continue; }
          throw err;
        }
      }
    }
    throw new Error('“' + entry.name + '” has a structure that could not be read (' + (e && e.message ? e.message.slice(0, 120) : 'unknown error') + '). Try the Repair PDF tool first.');
  }
};
Pdf.save = async function (doc, opt) {
  opt = opt || {};
  try { return await doc.save({ useObjectStreams: opt.objectStreams !== false, addDefaultPage: false, updateFieldAppearances: opt.updateFieldAppearances !== false }); }
  catch (e) {
    if (opt.updateFieldAppearances === false) throw e;
    return await doc.save({ useObjectStreams: opt.objectStreams !== false, addDefaultPage: false, updateFieldAppearances: false });
  }
};
Pdf.newDoc = async function (srcDoc) {
  var d = await PL.PDFDocument.create();
  d.setProducer('CrbPDF'); d.setCreator('CrbPDF');
  if (srcDoc) Pdf.copyInfo(srcDoc, d);
  return d;
};
Pdf.copyInfo = function (src, dst) {
  try {
    var t = src.getTitle(); if (t) dst.setTitle(t);
    var a = src.getAuthor(); if (a) dst.setAuthor(a);
    var s = src.getSubject(); if (s) dst.setSubject(s);
    var k = src.getKeywords(); if (k) dst.setKeywords(k.split(/\s*[,;]\s*|\s+/));
  } catch (e) { }
};
Pdf.copyAll = async function (dst, src, indices) {
  var pages = await dst.copyPages(src, indices || src.getPageIndices());
  pages.forEach(function (p) { dst.addPage(p); });
  return pages;
};

/* ---------- rendering ---------- */
Pdf.render = async function (page, scale, opt) {
  opt = opt || {};
  var lib = await Pdf.lib();
  var vp = page.getViewport({ scale: scale, rotation: ((page.rotate || 0) + (opt.rotate || 0)) % 360 });
  var c = newCanvas(Math.floor(vp.width), Math.floor(vp.height));
  var g = c.getContext('2d', { alpha: false });
  g.fillStyle = opt.background || '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  var task = page.render({ canvasContext: g, viewport: vp, intent: opt.intent || 'display', annotationMode: opt.noAnnots ? lib.AnnotationMode.DISABLE : lib.AnnotationMode.ENABLE, background: opt.background || '#ffffff' });
  await task.promise;
  c._vp = vp;
  return c;
};
/* Render page i (0-based) of an entry to fit within maxW x maxH (CSS px), at device pixel ratio. */
Pdf.thumb = async function (entry, i, maxW, maxH) {
  var d = await Pdf.openJs(entry), p = await d.getPage(i + 1);
  var vp = p.getViewport({ scale: 1 });
  var s = Math.min(maxW / vp.width, (maxH || maxW * 1.5) / vp.height) * Math.min(2, window.devicePixelRatio || 1);
  var c = await Pdf.render(p, s);
  c.style.width = (c.width / Math.min(2, window.devicePixelRatio || 1)) + 'px';
  return c;
};
Pdf.pageSizePt = async function (entry, i) { var d = await Pdf.openJs(entry), p = await d.getPage(i + 1), vp = p.getViewport({ scale: 1 }); return [vp.width, vp.height]; };

/* Convert every page (or some) into images inside a new PDF. */
Pdf.rasterize = async function (entry, opt, prog) {
  opt = opt || {};
  var js = await Pdf.openJs(entry), n = js.numPages;
  var out = await Pdf.newDoc(), src = null;
  if (opt.only) src = await Pdf.openLib(entry);
  var dpi = opt.dpi || 150, fmt = opt.format || 'image/jpeg', q = opt.quality || 0.85;
  for (var i = 0; i < n; i++) {
    if (opt.only && !opt.only[i]) {
      var cp = await out.copyPages(src, [i]); out.addPage(cp[0]);
    } else {
      var page = await js.getPage(i + 1), vp1 = page.getViewport({ scale: 1 });
      var s = safeScale(vp1.width, vp1.height, dpi / 72);
      var c = await Pdf.render(page, s, { noAnnots: opt.noAnnots, intent: 'print' });
      var g = c.getContext('2d');
      if (opt.draw) await opt.draw(g, c._vp, i, page);
      if (opt.filter) applyFilter(g, c.width, c.height, opt.filter, opt.filterArg);
      var bytes = await canvasToBytes(c, fmt, q);
      var img = fmt === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      var p = out.addPage([vp1.width, vp1.height]);
      p.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      freeCanvas(c); page.cleanup();
    }
    if (prog) prog((i + 1) / n, 'Page ' + (i + 1) + ' of ' + n);
    await tick();
  }
  return out;
};

/* ---------- text extraction ---------- */
var BOLD_RE = /bold|black|heavy|semibold|demibold|extrabold|,b$/i;
var ITAL_RE = /italic|oblique|,i$/i;
Pdf.textItems = async function (page, opt) {
  opt = opt || {};
  if (opt.fonts) { try { await page.getOperatorList(); } catch (e) { } }
  var tc = await page.getTextContent();
  var vp = page.getViewport({ scale: 1 }), lib = await Pdf.lib();
  var items = [];
  tc.items.forEach(function (it) {
    if (!it.str || !it.str.trim()) { if (it.str === ' ' && items.length) items[items.length - 1].sp = true; return; }
    var t = lib.Util.transform(vp.transform, it.transform);
    var size = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 10;
    var p = [t[4], t[5]];
    var w = it.width, angle = Math.atan2(t[1], t[0]);
    var font = null, fname = '';
    try { if (page.commonObjs.has(it.fontName)) { font = page.commonObjs.get(it.fontName); fname = font.name || ''; } } catch (e) { }
    var style = tc.styles[it.fontName] || {};
    items.push({
      str: it.str, x: p[0], y: p[1], w: w, size: size, rot: Math.abs(angle) > 0.1, dx: Math.cos(angle), dy: Math.sin(angle), ux: t[2] / (Math.hypot(t[2], t[3]) || 1), uy: t[3] / (Math.hypot(t[2], t[3]) || 1),
      bold: !!(font && (font.bold || BOLD_RE.test(fname))) || BOLD_RE.test(style.fontFamily || ''),
      italic: !!(font && (font.italic || ITAL_RE.test(fname))),
      mono: /mono|courier|consol/i.test(fname + ' ' + (style.fontFamily || '')),
      eol: it.hasEOL
    });
  });
  return { items: items, width: vp.width, height: vp.height };
};
/* Axis-aligned box (view coords) around characters [i, i+n) of a text item — works for rotated text too. */
Pdf.subRect = function (it, i, n) {
  var cw = it.w / Math.max(1, it.str.length), dx = it.dx == null ? 1 : it.dx, dy = it.dy || 0, ux = it.ux == null ? 0 : it.ux, uy = it.uy == null ? -1 : it.uy;
  var sx = it.x + dx * cw * i, sy = it.y + dy * cw * i, ex = sx + dx * cw * n, ey = sy + dy * cw * n, a = it.size * 0.9, b = it.size * 0.25;
  var xs = [sx + ux * a, sx - ux * b, ex + ux * a, ex - ux * b], ys = [sy + uy * a, sy - uy * b, ey + uy * a, ey - uy * b];
  var x0 = Math.min.apply(0, xs), y0 = Math.min.apply(0, ys);
  return [x0 - 1, y0 - 1, Math.max.apply(0, xs) - x0 + 2, Math.max.apply(0, ys) - y0 + 2];
};
/* Group items into lines (top to bottom). */
Pdf.toLines = function (items) {
  var arr = items.filter(function (i) { return !i.rot; }).slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; });
  var lines = [];
  arr.forEach(function (it) {
    var L = null;
    for (var k = lines.length - 1; k >= 0 && k >= lines.length - 3; k--) {
      if (Math.abs(lines[k].y - it.y) <= Math.max(2, Math.min(lines[k].size, it.size) * 0.45)) { L = lines[k]; break; }
    }
    if (!L) { L = { y: it.y, size: it.size, items: [] }; lines.push(L); }
    L.items.push(it); L.size = Math.max(L.size, it.size);
  });
  // rotated text is appended as its own lines so nothing is lost
  items.filter(function (i) { return i.rot; }).forEach(function (it) { lines.push({ y: it.y, size: it.size, items: [it] }); });
  lines.forEach(function (L) {
    L.items.sort(function (a, b) { return a.x - b.x; });
    var text = '', prev = null, boldChars = 0, all = 0, itChars = 0;
    L.items.forEach(function (it) {
      if (prev) {
        var gap = it.x - (prev.x + prev.w);
        if ((gap > it.size * 0.18 || prev.sp) && !/\s$/.test(text) && !/^\s/.test(it.str)) text += gap > it.size * 2.5 ? '\t' : ' ';
      }
      text += it.str; prev = it;
      all += it.str.length; if (it.bold) boldChars += it.str.length; if (it.italic) itChars += it.str.length;
    });
    L.text = text.replace(/\s+$/, ''); L.x0 = L.items[0].x; var last = L.items[L.items.length - 1]; L.x1 = last.x + last.w;
    L.bold = boldChars > all / 2; L.italic = itChars > all / 2;
    L.mono = L.items.every(function (i) { return i.mono; });
  });
  return lines.filter(function (L) { return L.text.trim(); });
};
function median(arr) { if (!arr.length) return 0; var a = arr.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; }
Pdf.bodySize = function (lines) {
  var w = []; lines.forEach(function (L) { for (var i = 0; i < Math.min(L.text.length, 200); i += 10) w.push(Math.round(L.size * 2) / 2); });
  return median(w) || 11;
};
/* Group lines into paragraphs with heading levels. */
Pdf.toParagraphs = function (lines, body) {
  body = body || Pdf.bodySize(lines);
  var paras = [], cur = null, prev = null;
  lines.forEach(function (L) {
    var level = 0, r = L.size / body;
    if (L.text.length < 160) { if (r >= 1.75) level = 1; else if (r >= 1.4) level = 2; else if (r >= 1.15 || (L.bold && L.text.length < 90 && r >= 0.98 && !/[.,;:]$/.test(L.text))) level = 3; }
    var bullet = /^([•●▪■◦\-–*·]|\d{1,3}[.)]|[a-z][.)])\s+/i.test(L.text);
    var newPara = !cur || level !== cur.level || level > 0 || bullet || !prev ||
      (L.y - prev.y) > Math.max(prev.size, L.size) * 1.75 || Math.abs(L.size - prev.size) > 1.2 ||
      (L.x0 - prev.x0) > body * 1.5 || /[.!?:]$/.test(prev.text) && (prev.x1 < prev._maxX - body * 4);
    if (newPara) { cur = { level: level, lines: [], size: L.size, bold: L.bold, italic: L.italic, mono: L.mono, bullet: bullet, x0: L.x0, y: L.y }; paras.push(cur); }
    cur.lines.push(L); prev = L;
  });
  var maxX = 0; lines.forEach(function (L) { maxX = Math.max(maxX, L.x1); });
  paras.forEach(function (p) {
    var t = '';
    p.lines.forEach(function (L, i) {
      var s = L.text.replace(/\t/g, ' ');
      if (i === 0) t = s;
      else if (/[A-Za-z]-$/.test(t) && /^[a-z]/.test(s)) t = t.slice(0, -1) + s;
      else t += ' ' + s;
    });
    p.text = t.replace(/\s{2,}/g, ' ').trim();
  });
  return paras;
};
/* Rows/columns for spreadsheet export. Returns array of rows (arrays of strings). */
Pdf.toTable = function (lines, width) {
  var chunks = [];
  lines.forEach(function (L, li) {
    var cur = null, prev = null;
    L.items.forEach(function (it) {
      var gap = prev ? it.x - (prev.x + prev.w) : 0;
      if (!cur || gap > Math.max(it.size * 0.9, 4)) { cur = { line: li, x0: it.x, x1: it.x + it.w, text: it.str }; chunks.push(cur); }
      else { cur.text += (gap > it.size * 0.18 && !/\s$/.test(cur.text) ? ' ' : '') + it.str; cur.x1 = it.x + it.w; }
      prev = it;
    });
  });
  var xs = chunks.map(function (c) { return c.x0; }).sort(function (a, b) { return a - b; });
  var cols = [];
  xs.forEach(function (x) { if (!cols.length || x - cols[cols.length - 1].max > 6) cols.push({ min: x, max: x, n: 1 }); else { cols[cols.length - 1].max = x; cols[cols.length - 1].n++; } });
  // drop column anchors used by very few chunks (noise), but keep at least one
  var minUse = Math.max(1, Math.floor(lines.length * 0.08));
  var strong = cols.filter(function (c) { return c.n >= minUse; });
  if (strong.length) cols = strong;
  var rows = lines.map(function () { return new Array(cols.length).fill(''); });
  chunks.forEach(function (c) {
    var best = 0;
    for (var k = 0; k < cols.length; k++) if (cols[k].min <= c.x0 + 6) best = k;
    rows[c.line][best] = rows[c.line][best] ? rows[c.line][best] + ' ' + c.text.trim() : c.text.trim();
  });
  return rows.filter(function (r) { return r.some(function (x) { return x; }); });
};
Pdf.allText = async function (entry, prog, opt) {
  var d = await Pdf.openJs(entry), out = [];
  for (var i = 1; i <= d.numPages; i++) {
    var p = await d.getPage(i), t = await Pdf.textItems(p, opt);
    var lines = Pdf.toLines(t.items);
    out.push({ index: i - 1, lines: lines, width: t.width, height: t.height, text: lines.map(function (l) { return l.text; }).join('\n') });
    p.cleanup();
    if (prog) prog(i / d.numPages, 'Reading page ' + i + ' of ' + d.numPages);
  }
  return out;
};

/* ---------- fonts for writing ---------- */
var WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function isWinAnsi(s) {
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || c === 10 || c === 13 || c === 9) continue;
    if (WINANSI_EXTRA.indexOf(s[i]) >= 0) continue;
    return false;
  }
  return true;
}
var _fontBytes = {};
function fontBytes(k) { if (!_fontBytes[k]) _fontBytes[k] = b64ToBytes(window.CRB_FONTS[k]); return _fontBytes[k]; }
/* Returns a font set able to draw `sample`. Standard fonts when possible (tiny files); DejaVu Sans otherwise. */
Pdf.fonts = async function (doc, sample) {
  var need = !isWinAnsi(sample || '');
  if (doc._crbFonts && (doc._crbFonts.uni || !need)) return doc._crbFonts;
  var F;
  if (!need) {
    var S = PL.StandardFonts;
    F = { reg: await doc.embedFont(S.Helvetica), bold: await doc.embedFont(S.HelveticaBold), ital: await doc.embedFont(S.HelveticaOblique), boldital: await doc.embedFont(S.HelveticaBoldOblique), mono: await doc.embedFont(S.Courier), monoBold: await doc.embedFont(S.CourierBold), serif: await doc.embedFont(S.TimesRoman), serifBold: await doc.embedFont(S.TimesRomanBold), uni: false };
  } else {
    doc.registerFontkit(window.fontkit);
    var reg = await doc.embedFont(fontBytes('sans'), { subset: true }), bold = await doc.embedFont(fontBytes('bold'), { subset: true });
    F = { reg: reg, bold: bold, ital: reg, boldital: bold, mono: reg, monoBold: bold, serif: reg, serifBold: bold, uni: true, fakeItalic: true };
  }
  doc._crbFonts = F;
  return F;
};
Pdf.font = async function (doc, sample, bold) { var F = await Pdf.fonts(doc, sample); return bold ? F.bold : F.reg; };
/* Remove characters a font cannot draw. */
Pdf.clean = function (s, F) {
  s = String(s).replace(/\t/g, '    ').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u2028\u2029\ufeff]/g, '');
  if (F && !F.uni) { var o = ''; for (var i = 0; i < s.length; i++) o += isWinAnsi(s[i]) ? s[i] : '?'; s = o; }
  return s;
};
CRB.isWinAnsi = isWinAnsi;

/* ---------- geometry ---------- */
function mmul(m, n) { // [a b c d e f] x [a b c d e f] : apply m then n
  return [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
}
function mapPt(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
Pdf.mmul = mmul; Pdf.mapPt = mapPt;
function num(n) { return (Math.round(n * 10000) / 10000).toString(); }
/* Visible box of a page (CropBox ∩ MediaBox) as {x,y,width,height}. */
Pdf.box = function (page) {
  var m = page.getMediaBox(), c = page.getCropBox();
  var x0 = Math.max(m.x, c.x), y0 = Math.max(m.y, c.y), x1 = Math.min(m.x + m.width, c.x + c.width), y1 = Math.min(m.y + m.height, c.y + c.height);
  if (x1 - x0 < 1 || y1 - y0 < 1) return m;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};
Pdf.rot = function (page) { var r = page.getRotation().angle % 360; return r < 0 ? r + 360 : r; };
/* Visible (displayed) size taking /Rotate into account. */
Pdf.viewSize = function (page) { var b = Pdf.box(page), r = Pdf.rot(page); return (r === 90 || r === 270) ? [b.height, b.width] : [b.width, b.height]; };
/* Wrap the page content in "q <matrix> cm ... Q" and move annotation rectangles the same way. */
Pdf.transformPage = function (page, m, newW, newH) {
  var ctx = page.doc.context, N = PL.PDFName;
  var pre = ctx.register(ctx.stream('q ' + m.map(num).join(' ') + ' cm\n'));
  var post = ctx.register(ctx.stream('\nQ\n'));
  var C = page.node.get(N.of('Contents')), arr = [];
  var Cl = page.node.lookup(N.of('Contents'));
  if (Cl instanceof PL.PDFArray) arr = Cl.asArray(); else if (C) arr = [C];
  page.node.set(N.of('Contents'), ctx.obj([pre].concat(arr, [post])));
  var annots = page.node.lookup(N.of('Annots'));
  if (annots instanceof PL.PDFArray) annots.asArray().forEach(function (r) {
    var a = ctx.lookup(r); if (!(a instanceof PL.PDFDict)) return;
    var rect = a.lookup(N.of('Rect'));
    if (rect instanceof PL.PDFArray && rect.size() === 4) {
      var v = rect.asArray().map(function (x) { return x.asNumber ? x.asNumber() : 0; });
      var pts = [mapPt(m, v[0], v[1]), mapPt(m, v[2], v[3]), mapPt(m, v[0], v[3]), mapPt(m, v[2], v[1])];
      var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
      a.set(N.of('Rect'), ctx.obj([Math.min.apply(0, xs), Math.min.apply(0, ys), Math.max.apply(0, xs), Math.max.apply(0, ys)]));
    }
    var qp = a.lookup(N.of('QuadPoints'));
    if (qp instanceof PL.PDFArray) {
      var q = qp.asArray().map(function (x) { return x.asNumber ? x.asNumber() : 0; }), o = [];
      for (var i = 0; i + 1 < q.length; i += 2) { var pp = mapPt(m, q[i], q[i + 1]); o.push(pp[0], pp[1]); }
      a.set(N.of('QuadPoints'), ctx.obj(o));
    }
  });
  if (newW != null) {
    page.setMediaBox(0, 0, newW, newH);
    ['CropBox', 'BleedBox', 'TrimBox', 'ArtBox'].forEach(function (k) { page.node.delete(N.of(k)); });
  }
};
/* Bake /Rotate and the crop box into the content so the page is upright at origin (0,0). Returns [w,h]. */
Pdf.normalize = function (page) {
  var b = Pdf.box(page), r = Pdf.rot(page), w = b.width, h = b.height;
  var m = [1, 0, 0, 1, -b.x, -b.y], W = w, H = h;
  if (r === 90) { m = mmul(m, [0, -1, 1, 0, 0, w]); W = h; H = w; }
  else if (r === 180) m = mmul(m, [-1, 0, 0, -1, w, h]);
  else if (r === 270) { m = mmul(m, [0, 1, -1, 0, h, 0]); W = h; H = w; }
  if (r === 0 && b.x === 0 && b.y === 0) {
    var mb = page.getMediaBox();
    if (mb.x === 0 && mb.y === 0 && mb.width === w && mb.height === h) return [w, h];
  }
  Pdf.transformPage(page, m, W, H);
  page.setRotation(PL.degrees(0));
  return [W, H];
};
/* Add drawing BEHIND existing page content. */
Pdf.prependOps = function (page, ops) {
  var ctx = page.doc.context, N = PL.PDFName;
  var s = ctx.register(ctx.stream('q\n' + ops + '\nQ\n'));
  var C = page.node.get(N.of('Contents')), Cl = page.node.lookup(N.of('Contents')), arr = [];
  if (Cl instanceof PL.PDFArray) arr = Cl.asArray(); else if (C) arr = [C];
  page.node.set(N.of('Contents'), ctx.obj([s].concat(arr)));
};
Pdf.rgbOps = function (hex, stroke) { var c = hexToRgb(hex); return num(c.r) + ' ' + num(c.g) + ' ' + num(c.b) + (stroke ? ' RG' : ' rg'); };

/* Remove objects that nothing points to any more (makes files smaller after deleting pages etc.). */
Pdf.gc = async function (doc) {
  await doc.flush();
  var ctx = doc.context, seen = {}, stack = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt];
  while (stack.length) {
    var o = stack.pop();
    if (!o) continue;
    if (o instanceof PL.PDFRef) { if (seen[o.tag]) continue; seen[o.tag] = 1; stack.push(ctx.lookup(o)); }
    else if (o instanceof PL.PDFDict) o.entries().forEach(function (e) { stack.push(e[1]); });
    else if (o instanceof PL.PDFArray) o.asArray().forEach(function (v) { stack.push(v); });
    else if (o instanceof PL.PDFStream) stack.push(o.dict);
  }
  var removed = 0;
  ctx.enumerateIndirectObjects().forEach(function (p) { if (!seen[p[0].tag]) { ctx.delete(p[0]); removed++; } });
  return removed;
};

/* Point mapping between the on-screen (viewport, scale 1, top-left origin) and PDF user space for a pdf-lib page. */
Pdf.viewMatrix = function (page) {
  // returns matrix mapping VIEW coords (x right, y down, origin top-left of displayed page, unit = pt) -> user space
  var b = Pdf.box(page), r = Pdf.rot(page), w = b.width, h = b.height, m;
  if (r === 0) m = [1, 0, 0, -1, b.x, b.y + h];
  else if (r === 90) m = [0, 1, 1, 0, b.x, b.y];
  else if (r === 180) m = [-1, 0, 0, 1, b.x + w, b.y];
  else m = [0, -1, -1, 0, b.x + w, b.y + h];
  return m;
};
/* Draw helpers that take VIEW coordinates (what the user sees) and handle rotated pages. */
Pdf.V = {
  pt: function (page, x, y) { return mapPt(Pdf.viewMatrix(page), x, y); },
  text: function (page, text, x, yBaseline, o) {
    var p = Pdf.V.pt(page, x, yBaseline), r = Pdf.rot(page);
    page.drawText(text, Object.assign({}, o, { x: p[0], y: p[1], rotate: PL.degrees(r + ((o && o.rotateDeg) || 0)) }));
  },
  image: function (page, img, x, y, w, h, o) {
    var p = Pdf.V.pt(page, x, y + h), r = Pdf.rot(page);
    page.drawImage(img, Object.assign({}, o, { x: p[0], y: p[1], width: w, height: h, rotate: PL.degrees(r) }));
  },
  rect: function (page, x, y, w, h, o) {
    var p = Pdf.V.pt(page, x, y + h), r = Pdf.rot(page);
    page.drawRectangle(Object.assign({}, o, { x: p[0], y: p[1], width: w, height: h, rotate: PL.degrees(r) }));
  },
  /* view-space polyline/polygon as an SVG path */
  path: function (page, pts, o, close) {
    var m = Pdf.viewMatrix(page), d = '';
    pts.forEach(function (q, i) { var p = mapPt(m, q[0], q[1]); d += (i ? 'L' : 'M') + num(p[0]) + ' ' + num(-p[1]) + ' '; });
    if (close) d += 'Z';
    page.drawSvgPath(d, Object.assign({ x: 0, y: 0 }, o));
  },
  /* user-space rectangle [x0,y0,x1,y1] for a view rectangle */
  rectToUser: function (page, x, y, w, h) {
    var m = Pdf.viewMatrix(page), a = mapPt(m, x, y), b = mapPt(m, x + w, y + h);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  }
};
/* Position helper for stamps/numbers: returns view-space anchor for a 3x3 position name. */
Pdf.anchor = function (pos, W, H, tw, th, margin) {
  var x, y; // y = top of the block
  var v = pos.split('-'); // e.g. 'bottom-center'
  if (v[0] === 'top') y = margin; else if (v[0] === 'middle') y = (H - th) / 2; else y = H - margin - th;
  if (v[1] === 'left') x = margin; else if (v[1] === 'center') x = (W - tw) / 2; else x = W - margin - tw;
  return [x, y];
};
var POS9 = [['top-left', 'Top left'], ['top-center', 'Top center'], ['top-right', 'Top right'], ['middle-left', 'Middle left'], ['middle-center', 'Center'], ['middle-right', 'Middle right'], ['bottom-left', 'Bottom left'], ['bottom-center', 'Bottom center'], ['bottom-right', 'Bottom right']];
CRB.POS9 = POS9;

/* pdf-lib appends drawings after the existing page content without isolating it, so a page whose content
   leaves a transform/colour active would shift our drawings. Wrap the old content in q … Q once per page. */
(function () {
  var orig = PL.PDFPage.prototype.getContentStream;
  PL.PDFPage.prototype.getContentStream = function (useExisting) {
    if (!this._crbWrapped) {
      this._crbWrapped = true;
      var N = PL.PDFName, ctx = this.doc.context, C = this.node.get(N.of('Contents')), Cl = this.node.lookup(N.of('Contents'));
      var arr = Cl instanceof PL.PDFArray ? Cl.asArray() : C ? [C] : [];
      if (arr.length) this.node.set(N.of('Contents'), ctx.obj([ctx.register(ctx.stream('q\n'))].concat(arr, [ctx.register(ctx.stream('\nQ\n'))])));
    }
    return orig.call(this, useExisting);
  };
})();
/* Move what we just drew on a page behind the original content (watermarks “under”, backgrounds). */
Pdf.toBack = function (page) {
  var ref = page.contentStreamRef, N = PL.PDFName; if (!ref) return;
  var C = page.node.lookup(N.of('Contents')); if (!(C instanceof PL.PDFArray)) return;
  var arr = C.asArray().filter(function (x) { return x !== ref; });
  page.node.set(N.of('Contents'), page.doc.context.obj([ref].concat(arr)));
  page.contentStream = undefined; page.contentStreamRef = undefined;
};
