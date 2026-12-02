'use strict';
/* OPTIMIZE & CLEAN tools */
var PN = function (n) { return PL.PDFName.of(n); };
function numOf(o, d) { return o instanceof PL.PDFNumber ? o.asNumber() : d; }
function filtersOf(dict) { var f = dict.lookup(PN('Filter')); if (!f) return []; if (f instanceof PL.PDFName) return [f.asString().slice(1)]; if (f instanceof PL.PDFArray) return f.asArray().map(function (x) { var y = dict.context.lookup(x); return y instanceof PL.PDFName ? y.asString().slice(1) : ''; }); return []; }
/* Undo PNG predictors (DecodeParms /Predictor >= 10). */
function unpredict(data, w, comps, bpc, pred) {
  if (!pred || pred < 10) return pred === 2 ? null : data;
  var bpp = Math.max(1, Math.ceil(comps * bpc / 8)), rowLen = Math.ceil(w * comps * bpc / 8), rows = Math.floor(data.length / (rowLen + 1)), out = new Uint8Array(rows * rowLen), prev = new Uint8Array(rowLen);
  for (var r = 0; r < rows; r++) {
    var t = data[r * (rowLen + 1)], src = r * (rowLen + 1) + 1, o = r * rowLen;
    for (var i = 0; i < rowLen; i++) {
      var x = data[src + i], a = i >= bpp ? out[o + i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0, v;
      switch (t) { case 0: v = x; break; case 1: v = x + a; break; case 2: v = x + b; break; case 3: v = x + ((a + b) >> 1); break; case 4: { var p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; } default: v = x; }
      out[o + i] = v & 255;
    }
    prev = out.subarray(o, o + rowLen);
  }
  return out;
}
function colorComps(dict) {
  var cs = dict.lookup(PN('ColorSpace'));
  if (cs === PN('DeviceRGB') || cs === PN('CalRGB')) return 3;
  if (cs === PN('DeviceGray') || cs === PN('CalGray')) return 1;
  if (cs === PN('DeviceCMYK')) return 4;
  if (cs instanceof PL.PDFArray) {
    var kind = cs.lookup(0);
    if (kind === PN('ICCBased')) { var s = cs.lookup(1); var n = s && s.dict ? numOf(s.dict.lookup(PN('N')), 0) : 0; return n; }
    if (kind === PN('CalRGB')) return 3; if (kind === PN('CalGray')) return 1;
  }
  return 0;
}
/* Decode an image XObject to a canvas, if it is a kind we can handle. */
async function imageToCanvas(stream, maxDim) {
  var d = stream.dict, w = numOf(d.lookup(PN('Width')), 0), h = numOf(d.lookup(PN('Height')), 0), bpc = numOf(d.lookup(PN('BitsPerComponent')), 8);
  if (!w || !h || d.lookup(PN('ImageMask')) === PL.PDFBool.True || d.lookup(PN('Decode')) || d.lookup(PN('Mask')) instanceof PL.PDFArray) return null;
  var comps = colorComps(d), f = filtersOf(d);
  if (comps !== 1 && comps !== 3) return null;
  var s = Math.min(1, maxDim / Math.max(w, h)), c = newCanvas(w * s, h * s), g = c.getContext('2d');
  if (f.length === 1 && f[0] === 'DCTDecode') {
    var img = await loadImage(new Blob([stream.contents], { type: 'image/jpeg' }));
    g.drawImage(img, 0, 0, c.width, c.height);
  } else if (f.every(function (x) { return x === 'FlateDecode' || x === 'LZWDecode' || x === 'ASCII85Decode' || x === 'ASCIIHexDecode' || x === 'RunLengthDecode'; }) && bpc === 8) {
    var raw = PL.decodePDFRawStream(stream).decode();
    var dp = d.lookup(PN('DecodeParms')); if (dp instanceof PL.PDFArray) dp = dp.lookup(dp.size() - 1);
    var pred = dp instanceof PL.PDFDict ? numOf(dp.lookup(PN('Predictor')), 1) : 1;
    if (pred > 1) { raw = unpredict(raw, w, comps, bpc, pred); if (!raw) return null; }
    if (raw.length < w * h * comps) return null;
    var full = s === 1 ? c : newCanvas(w, h), fg = full.getContext('2d'), id = fg.createImageData(w, h), px = id.data;
    for (var i = 0, j = 0; i < w * h; i++) { if (comps === 3) { px[j] = raw[i * 3]; px[j + 1] = raw[i * 3 + 1]; px[j + 2] = raw[i * 3 + 2]; } else { px[j] = px[j + 1] = px[j + 2] = raw[i]; } px[j + 3] = 255; j += 4; }
    fg.putImageData(id, 0, 0);
    if (full !== c) { g.drawImage(full, 0, 0, c.width, c.height); freeCanvas(full); }
  } else return null;
  return { canvas: c, w: w, h: h, comps: comps };
}
CRB.imageToCanvas = imageToCanvas;
/* Re-encode images as smaller JPEGs. Returns {count, before, after, skipped}. */
async function recompressImages(doc, o, v) {
  var ctx = doc.context, smasks = {}, stats = { count: 0, before: 0, after: 0, skipped: 0, total: 0 };
  ctx.enumerateIndirectObjects().forEach(function (p) { var ob = p[1]; if (ob instanceof PL.PDFRawStream) { var sm = ob.dict.get(PN('SMask')); if (sm instanceof PL.PDFRef) smasks[sm.tag] = true; } });
  var list = ctx.enumerateIndirectObjects().filter(function (p) { return p[1] instanceof PL.PDFRawStream && p[1].dict.lookup(PN('Subtype')) === PN('Image') && !smasks[p[0].tag]; });
  stats.total = list.length;
  for (var i = 0; i < list.length; i++) {
    var ref = list[i][0], st = list[i][1];
    if (v) v.progress(0.1 + 0.8 * i / list.length, 'Optimizing image ' + (i + 1) + ' of ' + list.length);
    var size = st.contents.length;
    if (size < (o.minBytes || 8000) && !o.gray) continue;
    try {
      var r = await imageToCanvas(st, o.maxDim || 99999);
      if (!r) { stats.skipped++; continue; }
      if (o.gray) applyFilter(r.canvas.getContext('2d'), r.canvas.width, r.canvas.height, Px.gray);
      var jpg = await canvasToBytes(r.canvas, 'image/jpeg', o.quality);
      var cw = r.canvas.width, ch = r.canvas.height; freeCanvas(r.canvas);
      if (jpg.length < size * 0.92 || o.gray) {
        var d = st.dict;
        d.set(PN('Filter'), PN('DCTDecode')); d.delete(PN('DecodeParms'));
        d.set(PN('Width'), PL.PDFNumber.of(cw)); d.set(PN('Height'), PL.PDFNumber.of(ch));
        d.set(PN('BitsPerComponent'), PL.PDFNumber.of(8)); d.set(PN('ColorSpace'), PN('DeviceRGB'));
        ctx.assign(ref, PL.PDFRawStream.of(d, jpg));
        stats.count++; stats.before += size; stats.after += jpg.length;
      }
    } catch (e) { stats.skipped++; }
    if (i % 4 === 0) await tick();
  }
  return stats;
}
/* Compress streams that have no compression at all. */
function deflateRawStreams(doc) {
  var ctx = doc.context, n = 0;
  ctx.enumerateIndirectObjects().forEach(function (p) {
    var ref = p[0], s = p[1];
    if (!(s instanceof PL.PDFRawStream) || s.dict.get(PN('Filter')) || s.contents.length < 256) return;
    var t = s.dict.lookup(PN('Type')); if (t === PN('XRef') || t === PN('Metadata')) return;
    var ns = ctx.flateStream(s.contents);
    s.dict.entries().forEach(function (e) { if (e[0] !== PN('Length')) ns.dict.set(e[0], e[1]); });
    ns.dict.set(PN('Filter'), PN('FlateDecode'));
    if (ns.contents.length < s.contents.length) { ctx.assign(ref, ns); n++; }
  });
  return n;
}
function stripExtras(doc) {
  doc.getPages().forEach(function (p) { p.node.delete(PN('Thumb')); p.node.delete(PN('PieceInfo')); });
  doc.catalog.delete(PN('PieceInfo'));
}
CRB.recompressImages = recompressImages;

T({ id: 'compress', cat: 'optimize', name: 'Compress PDF', desc: 'Make a PDF smaller while keeping text sharp and selectable.', kw: 'reduce size shrink smaller optimize mb email', multiple: true, action: 'Compress',
  opts: [{ k: 'level', type: 'seg', label: 'Compression', def: 'rec', options: [['low', 'Light (no quality loss)'], ['rec', 'Recommended'], ['high', 'Strong'], ['custom', 'Custom']] },
    { k: 'q', type: 'range', label: 'Image quality', def: 70, min: 20, max: 95, unit: '%', show: function (o) { return o.level === 'custom'; } },
    { k: 'dim', type: 'range', label: 'Max image size', def: 1600, min: 400, max: 4000, step: 100, unit: ' px', show: function (o) { return o.level === 'custom'; } },
    { k: 'gray', type: 'check', label: 'Also make images black & white (smaller)', def: false, show: function (o) { return o.level !== 'low'; } },
    { k: 'raster', type: 'check', label: 'Maximum: turn every page into an image (text no longer selectable)', def: false, show: function (o) { return o.level === 'high' || o.level === 'custom'; } }],
  run: async function (files, o, v) {
    var out = [], notes = [];
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi], before = f.bytes.length, bytes;
      var set = { rec: { quality: 0.72, maxDim: 1700 }, high: { quality: 0.5, maxDim: 1100 }, custom: { quality: (+o.q || 70) / 100, maxDim: +o.dim || 1600 } }[o.level];
      if (o.raster && o.level !== 'low') {
        var rd = await Pdf.rasterize(f, { dpi: o.level === 'high' ? 110 : Math.round((set.maxDim / 11)), quality: set.quality, filter: o.gray ? Px.gray : null }, function (p, m) { v.progress(p * 0.95, m); });
        bytes = await Pdf.save(rd);
      } else {
        var doc = await Pdf.openLib(f);
        v.progress(0.05, 'Analyzing ' + f.name);
        stripExtras(doc);
        if (set) await recompressImages(doc, Object.assign({ gray: o.gray }, set), v);
        deflateRawStreams(doc);
        await Pdf.gc(doc);
        v.progress(0.95, 'Saving');
        bytes = await Pdf.save(doc, { updateFieldAppearances: false });
      }
      var keep = bytes.length >= before;
      out.push(outFile(nameOf(f, '_compressed'), keep ? f.bytes : bytes));
      notes.push(f.name + ': ' + fmtSize(before) + ' → ' + fmtSize(keep ? before : bytes.length) + (keep ? ' (already optimized — kept the original)' : ' (−' + Math.round((1 - bytes.length / before) * 100) + '%)'));
    }
    return { files: out, note: notes.join(' · ') };
  } });

T({ id: 'repair', cat: 'optimize', name: 'Repair PDF', desc: 'Rebuild a damaged or badly made PDF so it opens everywhere again.', kw: 'fix broken corrupt damaged recover rebuild', action: 'Repair',
  run: async function (files, o, v) {
    var f = files[0], steps = [];
    v.progress(0.1, 'Reading structure');
    try {
      var doc = await PL.PDFDocument.load(f.bytes, { throwOnInvalidObject: false, updateMetadata: false, ignoreEncryption: false });
      if (doc.getPageCount() < 1) throw new Error('no pages');
      // drop references that point to missing objects
      var ctx = doc.context, fixed = 0;
      ctx.enumerateIndirectObjects().forEach(function (p) {
        (function walk(ob) {
          if (ob instanceof PL.PDFDict) ob.entries().forEach(function (e) { if (e[1] instanceof PL.PDFRef && !ctx.lookup(e[1]) && e[0] !== PN('Parent')) { ob.set(e[0], PL.PDFNull); fixed++; } else walk(e[1]); });
          else if (ob instanceof PL.PDFArray) ob.asArray().forEach(function (x, i) { if (x instanceof PL.PDFRef && !ctx.lookup(x)) { ob.set(i, PL.PDFNull); fixed++; } else walk(x); });
          else if (ob instanceof PL.PDFStream) walk(ob.dict);
        })(p[1]);
      });
      if (fixed) steps.push('fixed ' + fixed + ' broken reference(s)');
      await Pdf.gc(doc);
      var bytes = await Pdf.save(doc, { updateFieldAppearances: false });
      v.progress(0.7, 'Checking result');
      var test = { name: f.name, bytes: bytes }; var dj = await Pdf.openJs(test); var n = dj.numPages; await dj.getPage(1); Pdf.closeJs(test);
      steps.unshift('rebuilt the cross-reference table and object structure (' + n + ' pages)');
      return { files: [outFile(nameOf(f, '_repaired'), bytes)], note: 'Repaired: ' + steps.join('; ') + '.' };
    } catch (e) {
      if (e && e.message && /encrypted/i.test(e.message)) throw new Error('This PDF is password-protected. Use Unlock PDF first.');
      v.progress(0.2, 'Structure is badly damaged — recovering pages visually');
      var rd = await Pdf.rasterize(f, { dpi: 200, quality: 0.9 }, function (p, m) { v.progress(0.2 + p * 0.75, m); });
      return { files: [await UI.pdfOut(rd, nameOf(f, '_repaired'))], note: 'The file structure was too damaged to rebuild directly, so every readable page was recovered as a high-quality image (text is no longer selectable).' };
    }
  } });

/* Tokenize a content stream and turn every colour operand into its gray equivalent. */
function grayOps(str) {
  var len = str.length, i = 0, nums = [], edits = [];
  var f4 = function (x) { return (Math.round(x * 10000) / 10000).toString(); };
  var lum = function (r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; };
  var NUMRE = /^[+\-]?(\d+\.?\d*|\.\d+)/, OPRE = /^[A-Za-z'"*][A-Za-z0-9'"*]*/, SCN = { sc: 1, scn: 1, SC: 1, SCN: 1 };
  while (i < len) {
    var c = str[i], j;
    if (c === '(') { var depth = 1; j = i + 1; while (j < len && depth) { if (str[j] === '\\') { j += 2; continue; } if (str[j] === '(') depth++; else if (str[j] === ')') depth--; j++; } i = j; nums = []; continue; }
    if (c === '<' && str[i + 1] !== '<') { j = str.indexOf('>', i); i = j < 0 ? len : j + 1; nums = []; continue; }
    if (c === '%') { j = str.indexOf('\n', i); i = j < 0 ? len : j; continue; }
    if ((c >= '0' && c <= '9') || c === '.' || c === '-' || c === '+') { var m = NUMRE.exec(str.substr(i, 32)); if (m) { nums.push({ s: i, e: i + m[0].length, v: +m[0] }); i += m[0].length; continue; } i++; continue; }
    if (/[A-Za-z'"*]/.test(c)) {
      var w = OPRE.exec(str.substr(i, 24))[0], n = nums.length;
      if (w === 'ID') { var k = str.indexOf('EI', i + 2); while (k >= 0 && !(/\s/.test(str[k - 1] || ' ') && /\s/.test(str[k + 2] || ' '))) k = str.indexOf('EI', k + 2); i = k < 0 ? len : k + 2; nums = []; continue; }
      if (n >= 3 && (w === 'rg' || w === 'RG' || (SCN[w] && n === 3))) {
        var t = nums.slice(n - 3), L = f4(lum(t[0].v, t[1].v, t[2].v));
        edits.push([t[0].s, t[2].e, L + ' ' + L + ' ' + L]);
      } else if (n >= 4 && (w === 'k' || w === 'K' || (SCN[w] && n === 4))) {
        var q = nums.slice(n - 4), kk = q[3].v, r = (1 - q[0].v) * (1 - kk), g = (1 - q[1].v) * (1 - kk), b = (1 - q[2].v) * (1 - kk);
        edits.push([q[0].s, q[3].e, '0 0 0 ' + f4(1 - lum(r, g, b))]);
      }
      nums = []; i += w.length; continue;
    }
    if (c === '/') { j = i + 1; while (j < len && !/[\s\/\[\]()<>{}%]/.test(str[j])) j++; i = j; nums = []; continue; }
    if (c === '[' || c === ']' || c === '{' || c === '}') nums = [];
    i++;
  }
  if (!edits.length) return str;
  var out = '', last = 0;
  edits.forEach(function (e) { out += str.slice(last, e[0]) + e[2]; last = e[1]; });
  return out + str.slice(last);
}
CRB.grayOps = grayOps;
/* Rewrite colour operators in content streams to gray. */
function grayContent(doc) {
  var ctx = doc.context, n = 0;
  var targets = {};
  doc.getPages().forEach(function (p) { var c = p.node.get(PN('Contents')), cl = p.node.lookup(PN('Contents')); if (cl instanceof PL.PDFArray) cl.asArray().forEach(function (r) { if (r instanceof PL.PDFRef) targets[r.tag] = 1; }); else if (c instanceof PL.PDFRef) targets[c.tag] = 1; });
  ctx.enumerateIndirectObjects().forEach(function (p) {
    var ref = p[0], s = p[1];
    if (!(s instanceof PL.PDFRawStream)) return;
    var isForm = s.dict.lookup(PN('Subtype')) === PN('Form') || s.dict.lookup(PN('PatternType'));
    if (!isForm && !targets[ref.tag]) return;
    try {
      var bytes = PL.decodePDFRawStream(s).decode(), str = '';
      for (var i = 0; i < bytes.length; i += 8192) str += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      var out = grayOps(str);
      if (out === str) return;
      var nb = new Uint8Array(out.length); for (var j = 0; j < out.length; j++) nb[j] = out.charCodeAt(j) & 255;
      var ns = ctx.flateStream(nb);
      s.dict.entries().forEach(function (e) { if (e[0] !== PN('Length') && e[0] !== PN('Filter') && e[0] !== PN('DecodeParms')) ns.dict.set(e[0], e[1]); });
      ns.dict.set(PN('Filter'), PN('FlateDecode'));
      ctx.assign(ref, ns); n++;
    } catch (e) { }
  });
  // shadings: convert simple ones by switching their colour space to gray where possible is not safe; leave them.
  return n;
}
T({ id: 'grayscale', cat: 'optimize', name: 'Grayscale PDF', desc: 'Convert a colour PDF to shades of gray to save ink and toner.', kw: 'black white gray grey monochrome color ink print toner', action: 'Convert to grayscale',
  opts: [{ k: 'mode', type: 'seg', label: 'Method', def: 'smart', options: [['smart', 'Keep text selectable'], ['raster', 'Convert pages to images (always works)']] },
    { k: 'dpi', type: 'range', label: 'Image resolution', def: 150, min: 72, max: 300, step: 6, unit: ' dpi', show: function (o) { return o.mode === 'raster'; } }],
  run: async function (files, o, v) {
    var f = files[0];
    if (o.mode === 'raster') { var rd = await Pdf.rasterize(f, { dpi: +o.dpi, quality: 0.85, filter: Px.gray }, function (p, m) { v.progress(p, m); }); return [await UI.pdfOut(rd, nameOf(f, '_grayscale'))]; }
    var doc = await Pdf.openLib(f);
    v.progress(0.05, 'Converting colours');
    var n = grayContent(doc);
    var st = await recompressImages(doc, { gray: true, quality: 0.9, maxDim: 99999, minBytes: 0 }, v);
    await Pdf.gc(doc);
    return { files: [await UI.pdfOut(doc, nameOf(f, '_grayscale'))], note: 'Converted ' + n + ' content stream(s) and ' + st.count + ' image(s).' + (st.skipped ? ' ' + st.skipped + ' image(s) use a special format and were left as-is — if some colour remains, use “Convert pages to images”.' : '') };
  } });
T({ id: 'bw', cat: 'optimize', name: 'Black & white PDF', desc: 'Pure black and white, like a fax or photocopy — very clean for scans.', kw: 'monochrome threshold scan photocopy fax 1 bit', action: 'Convert',
  opts: [{ k: 'auto', type: 'check', label: 'Pick the threshold automatically', def: true },
    { k: 't', type: 'range', label: 'Threshold', def: 160, min: 40, max: 240, show: function (o) { return !o.auto; }, help: 'Lower = lighter result, higher = darker.' },
    { k: 'dpi', type: 'range', label: 'Resolution', def: 200, min: 100, max: 300, step: 10, unit: ' dpi' }],
  run: async function (files, o, v) {
    var f = files[0];
    var rd = await Pdf.rasterize(f, { dpi: +o.dpi, format: 'image/png', filter: function (d) { Px.threshold(d, o.auto ? Px.otsu(d) : +o.t); } }, function (p, m) { v.progress(p, m); });
    return [await UI.pdfOut(rd, nameOf(f, '_bw'))];
  } });

/* Draw annotation appearances into the page content and remove the annotations. */
function flattenAnnots(doc, keepLinks) {
  var ctx = doc.context, n = 0;
  doc.getPages().forEach(function (page) {
    var annots = page.node.lookup(PN('Annots'));
    if (!(annots instanceof PL.PDFArray)) return;
    var keep = [], ops = '';
    annots.asArray().forEach(function (ref) {
      var a = ctx.lookup(ref); if (!(a instanceof PL.PDFDict)) return;
      var sub = a.lookup(PN('Subtype')), flags = numOf(a.lookup(PN('F')), 0);
      if (sub === PN('Link') && keepLinks) { keep.push(ref); return; }
      if (sub === PN('Popup') || sub === PN('Link')) return;
      if (sub === PN('Widget')) { keep.push(ref); return; }
      if (flags & 2 || flags & 32) { n++; return; }
      var ap = a.lookup(PN('AP')), nref = ap instanceof PL.PDFDict ? ap.get(PN('N')) : null, nobj = nref ? ctx.lookup(nref) : null;
      if (nobj instanceof PL.PDFDict && !(nobj instanceof PL.PDFStream)) { var as = a.lookup(PN('AS')); nref = as ? nobj.get(as) : null; nobj = nref ? ctx.lookup(nref) : null; }
      if (!(nobj instanceof PL.PDFStream)) { n++; return; }
      if (!(nref instanceof PL.PDFRef)) nref = ctx.register(nobj);
      var rect = a.lookup(PN('Rect')), bbox = nobj.dict.lookup(PN('BBox')), mat = nobj.dict.lookup(PN('Matrix'));
      if (!(rect instanceof PL.PDFArray) || !(bbox instanceof PL.PDFArray)) { n++; return; }
      var R = rect.asArray().map(function (x) { return numOf(x, 0); }), B = bbox.asArray().map(function (x) { return numOf(x, 0); });
      var M = mat instanceof PL.PDFArray ? mat.asArray().map(function (x) { return numOf(x, 0); }) : [1, 0, 0, 1, 0, 0];
      var pts = [[B[0], B[1]], [B[2], B[1]], [B[0], B[3]], [B[2], B[3]]].map(function (p) { return Pdf.mapPt(M, p[0], p[1]); });
      var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
      var bx0 = Math.min.apply(0, xs), by0 = Math.min.apply(0, ys), bw = Math.max.apply(0, xs) - bx0 || 1, bh = Math.max.apply(0, ys) - by0 || 1;
      var rx0 = Math.min(R[0], R[2]), ry0 = Math.min(R[1], R[3]), rw = Math.abs(R[2] - R[0]), rh = Math.abs(R[3] - R[1]);
      var sx = rw / bw, sy = rh / bh;
      var name = page.node.newXObject('CrbFlat', nref);
      ops += 'q ' + [sx, 0, 0, sy, rx0 - bx0 * sx, ry0 - by0 * sy].map(function (x) { return (Math.round(x * 10000) / 10000); }).join(' ') + ' cm ' + name.asString() + ' Do Q\n';
      n++;
    });
    if (ops) {
      var pre = ctx.register(ctx.stream('q\n')), post = ctx.register(ctx.flateStream('\nQ\n' + ops));
      var C = page.node.get(PN('Contents')), Cl = page.node.lookup(PN('Contents')), arr = Cl instanceof PL.PDFArray ? Cl.asArray() : C ? [C] : [];
      page.node.set(PN('Contents'), ctx.obj([pre].concat(arr, [post])));
    }
    if (keep.length) page.node.set(PN('Annots'), ctx.obj(keep)); else page.node.delete(PN('Annots'));
  });
  return n;
}
CRB.flattenAnnots = flattenAnnots;
function flattenForm(doc) {
  if (!doc.catalog.get(PN('AcroForm'))) return 0;
  var form = doc.getForm(), n = form.getFields().length;
  try { form.updateFieldAppearances(); } catch (e) { }
  form.flatten({ updateFieldAppearances: false });
  return n;
}
CRB.flattenForm = flattenForm;
T({ id: 'flatten', cat: 'optimize', name: 'Flatten PDF', desc: 'Merge form fields, comments and stamps into the page so nobody can change them.', kw: 'lock fields form annotations burn in final non-editable', multiple: true, action: 'Flatten',
  opts: [{ k: 'forms', type: 'check', label: 'Flatten form fields (keeps the filled-in values)', def: true }, { k: 'annots', type: 'check', label: 'Flatten comments, highlights, stamps & drawings', def: true }, { k: 'links', type: 'check', label: 'Keep clickable links', def: true }],
  run: async function (files, o, v) {
    var out = [], notes = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), a = 0, b = 0;
      if (o.forms) { try { a = flattenForm(doc); } catch (e) { notes.push(f.name + ': some fields could not be flattened (' + e.message + ')'); } }
      if (o.annots) b = flattenAnnots(doc, o.links);
      await Pdf.gc(doc);
      out.push(await UI.pdfOut(doc, nameOf(f, '_flattened'), { updateFieldAppearances: false }));
      notes.push(f.name + ': ' + a + ' field(s), ' + b + ' annotation(s) flattened');
    }
    return { files: out, note: notes.join(' · ') };
  } });
T({ id: 'rasterize', cat: 'optimize', name: 'Rasterize PDF', desc: 'Turn every page into a picture — fonts, layers and hidden content are baked in.', kw: 'image pages flatten everything print safe convert pages to images', action: 'Rasterize',
  opts: [{ k: 'dpi', type: 'range', label: 'Resolution', def: 150, min: 72, max: 400, step: 6, unit: ' dpi' }, { k: 'fmt', type: 'seg', label: 'Image type', def: 'image/jpeg', options: [['image/jpeg', 'JPEG (smaller)'], ['image/png', 'PNG (lossless)']] },
    { k: 'q', type: 'range', label: 'JPEG quality', def: 85, min: 30, max: 100, unit: '%', show: function (o) { return o.fmt === 'image/jpeg'; } }],
  run: async function (files, o, v) {
    var f = files[0], rd = await Pdf.rasterize(f, { dpi: +o.dpi, format: o.fmt, quality: (+o.q) / 100 }, function (p, m) { v.progress(p, m); });
    return [await UI.pdfOut(rd, nameOf(f, '_rasterized'))];
  } });

/* Removal tools */
function cleanTool(id, name, desc, kw, fn, extraOpts) {
  T({ id: id, cat: 'optimize', name: name, desc: desc, kw: kw, multiple: true, action: name, opts: extraOpts || [],
    run: async function (files, o, v) {
      var out = [], notes = [];
      for (var i = 0; i < files.length; i++) {
        v.progress(i / files.length, 'Processing ' + files[i].name);
        var doc = await Pdf.openLib(files[i]), n = await fn(doc, o);
        await Pdf.gc(doc);
        out.push(await UI.pdfOut(doc, nameOf(files[i], '_clean'), { updateFieldAppearances: false }));
        notes.push(files[i].name + ': ' + n);
      }
      return { files: out, note: notes.join(' · ') };
    } });
}
function removeMetadata(doc) {
  var n = 0, ctx = doc.context;
  var info = ctx.lookup(ctx.trailerInfo.Info);
  if (info instanceof PL.PDFDict) { n += info.keys().length; info.keys().forEach(function (k) { info.delete(k); }); }
  if (doc.catalog.get(PN('Metadata'))) { doc.catalog.delete(PN('Metadata')); n++; }
  doc.getPages().forEach(function (p) { if (p.node.get(PN('Metadata'))) { p.node.delete(PN('Metadata')); n++; } if (p.node.get(PN('PieceInfo'))) { p.node.delete(PN('PieceInfo')); n++; } });
  doc.catalog.delete(PN('PieceInfo'));
  ctx.enumerateIndirectObjects().forEach(function (p) { var s = p[1]; if (s instanceof PL.PDFRawStream && s.dict.lookup(PN('Type')) === PN('Metadata')) { /* unreachable after removal; gc deletes */ } else if (s instanceof PL.PDFStream && s.dict.get(PN('Metadata'))) { s.dict.delete(PN('Metadata')); n++; } });
  return n + ' metadata entries removed';
}
CRB.removeMetadata = removeMetadata;
cleanTool('remove-metadata', 'Remove metadata', 'Strip hidden info: author, title, software, dates and XMP data.', 'privacy author exif properties hidden info strip anonymize', function (doc) { return removeMetadata(doc); });
cleanTool('remove-annotations', 'Remove annotations', 'Delete comments, highlights, stamps, drawings and sticky notes.', 'comments highlights markup notes stamps delete', function (doc, o) {
  var n = 0;
  doc.getPages().forEach(function (p) {
    var a = p.node.lookup(PN('Annots')); if (!(a instanceof PL.PDFArray)) return;
    var keep = a.asArray().filter(function (r) { var d = doc.context.lookup(r); var s = d && d.lookup(PN('Subtype')); var k = s === PN('Widget') || (o.links && s === PN('Link')); if (!k) n++; return k; });
    if (keep.length) p.node.set(PN('Annots'), doc.context.obj(keep)); else p.node.delete(PN('Annots'));
  });
  return n + ' annotation(s) removed';
}, [{ k: 'links', type: 'check', label: 'Keep clickable links', def: true }]);
function removeJs(doc) {
  var ctx = doc.context, n = 0, BAD = { JavaScript: 1, Launch: 1, ImportData: 1, SubmitForm: 1, ResetForm: 0, Rendition: 1, RichMediaExecute: 1, GoToE: 1 };
  var names = doc.catalog.lookup(PN('Names'));
  if (names instanceof PL.PDFDict && names.get(PN('JavaScript'))) { names.delete(PN('JavaScript')); n++; }
  if (doc.catalog.get(PN('AA'))) { doc.catalog.delete(PN('AA')); n++; }
  var oa = doc.catalog.lookup(PN('OpenAction'));
  if (oa instanceof PL.PDFDict && BAD[(oa.lookup(PN('S')) || { asString: function () { return ''; } }).asString().slice(1)]) { doc.catalog.delete(PN('OpenAction')); n++; }
  ctx.enumerateIndirectObjects().forEach(function (p) {
    var d = p[1] instanceof PL.PDFStream ? p[1].dict : p[1];
    if (!(d instanceof PL.PDFDict)) return;
    if (d.get(PN('AA'))) { d.delete(PN('AA')); n++; }
    var a = d.lookup(PN('A'));
    if (a instanceof PL.PDFDict) { var s = a.lookup(PN('S')); if (s instanceof PL.PDFName && BAD[s.asString().slice(1)]) { d.delete(PN('A')); n++; } }
    var s2 = d.lookup(PN('S')); if (d.lookup(PN('JS')) && s2 === PN('JavaScript')) { d.delete(PN('JS')); n++; }
  });
  var af = doc.catalog.lookup(PN('AcroForm')); if (af instanceof PL.PDFDict && af.get(PN('XFA'))) { af.delete(PN('XFA')); n++; }
  return n;
}
CRB.removeJs = removeJs;
cleanTool('remove-js', 'Remove JavaScript & actions', 'Remove scripts, auto-run actions and launch commands that could be unsafe.', 'javascript script macro malware security actions sanitize', function (doc) { return removeJs(doc) + ' script/action item(s) removed'; });
function removeAttachments(doc) {
  var n = 0, names = doc.catalog.lookup(PN('Names'));
  if (names instanceof PL.PDFDict && names.get(PN('EmbeddedFiles'))) { names.delete(PN('EmbeddedFiles')); n++; }
  doc.catalog.delete(PN('AF'));
  doc.getPages().forEach(function (p) {
    var a = p.node.lookup(PN('Annots')); if (!(a instanceof PL.PDFArray)) return;
    var keep = a.asArray().filter(function (r) { var d = doc.context.lookup(r); var k = !(d && d.lookup(PN('Subtype')) === PN('FileAttachment')); if (!k) n++; return k; });
    if (keep.length) p.node.set(PN('Annots'), doc.context.obj(keep)); else p.node.delete(PN('Annots'));
  });
  return n;
}
CRB.removeAttachments = removeAttachments;
cleanTool('remove-attachments', 'Remove attachments', 'Delete files embedded inside the PDF.', 'embedded files attached paperclip', function (doc) { return removeAttachments(doc) + ' attachment group(s) removed'; });
cleanTool('remove-bookmarks', 'Remove bookmarks', 'Delete the bookmarks / outline panel.', 'outline toc table of contents navigation', function (doc) { var had = !!doc.catalog.get(PN('Outlines')); doc.catalog.delete(PN('Outlines')); if (doc.catalog.lookup(PN('PageMode')) === PN('UseOutlines')) doc.catalog.set(PN('PageMode'), PN('UseNone')); return had ? 'bookmarks removed' : 'no bookmarks found'; });
cleanTool('remove-forms', 'Remove form fields', 'Delete all fillable fields (text boxes, checkboxes, buttons).', 'acroform fields fillable inputs delete', function (doc) {
  var n = 0;
  doc.getPages().forEach(function (p) {
    var a = p.node.lookup(PN('Annots')); if (!(a instanceof PL.PDFArray)) return;
    var keep = a.asArray().filter(function (r) { var d = doc.context.lookup(r); var k = !(d && d.lookup(PN('Subtype')) === PN('Widget')); if (!k) n++; return k; });
    if (keep.length) p.node.set(PN('Annots'), doc.context.obj(keep)); else p.node.delete(PN('Annots'));
  });
  doc.catalog.delete(PN('AcroForm'));
  return n + ' field widget(s) removed';
});
cleanTool('remove-images', 'Remove images', 'Strip all pictures to get a text-only PDF (much smaller, saves ink).', 'pictures photos text only strip graphics', function (doc) {
  var ctx = doc.context, n = 0, blank = null;
  ctx.enumerateIndirectObjects().forEach(function (p) {
    var s = p[1];
    if (s instanceof PL.PDFRawStream && s.dict.lookup(PN('Subtype')) === PN('Image') && s.dict.lookup(PN('ImageMask')) !== PL.PDFBool.True) {
      var d = ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Decode: [0, 1] });
      var nd = PL.PDFRawStream.of(d, new Uint8Array([255]));
      // fully transparent 1x1 replacement so nothing shows
      var sm = ctx.register(PL.PDFRawStream.of(ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }), new Uint8Array([0])));
      d.set(PN('SMask'), sm);
      ctx.assign(p[0], nd); n++;
    }
  });
  return n + ' image(s) removed';
});
