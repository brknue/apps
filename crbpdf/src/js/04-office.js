'use strict';
/* Office formats: read DOCX / XLSX / PPTX / EPUB and write DOCX / XLSX / PPTX / EPUB — all locally with JSZip. */
var Office = CRB.Office = {};
function xmlDoc(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
function kids(n, name) { var o = []; if (!n) return o; for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || c.localName === name)) o.push(c); return o; }
function kid(n, name) { if (!n) return null; for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === name) return c; return null; }
function desc(n, name) { var o = []; if (!n) return o; var all = n.getElementsByTagName('*'); for (var i = 0; i < all.length; i++) if (all[i].localName === name) o.push(all[i]); return o; }
function first(n, name) { if (!n) return null; var all = n.getElementsByTagName('*'); for (var i = 0; i < all.length; i++) if (all[i].localName === name) return all[i]; return null; }
function attr(n, name) { if (!n) return null; for (var i = 0; i < n.attributes.length; i++) { var a = n.attributes[i]; if (a.localName === name || a.name === name) return a.value; } return null; }
function relId(n) { for (var i = 0; i < n.attributes.length; i++) { var a = n.attributes[i]; if (a.localName === 'id' && (a.prefix === 'r' || /relationships/.test(a.namespaceURI || ''))) return a.value; } return null; }
function onOff(n) { if (!n) return false; var v = attr(n, 'val'); return v == null || !/^(0|false|off|none)$/i.test(v); }
function xesc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, ''); }
function resolvePath(base, target) {
  if (target[0] === '/') return target.slice(1);
  var parts = base.split('/'); parts.pop();
  target.split('/').forEach(function (p) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); });
  return parts.join('/');
}
async function rels(zip, path) {
  var dir = path.split('/'); var file = dir.pop();
  var rp = (dir.length ? dir.join('/') + '/' : '') + '_rels/' + file + '.rels';
  var f = zip.file(rp), map = {};
  if (!f) return map;
  desc(xmlDoc(await f.async('string')), 'Relationship').forEach(function (r) { map[attr(r, 'Id')] = { target: attr(r, 'TargetMode') === 'External' ? attr(r, 'Target') : resolvePath(path, attr(r, 'Target')), type: attr(r, 'Type') || '', external: attr(r, 'TargetMode') === 'External' }; });
  return map;
}
async function openZip(bytes, what) {
  try { return await JSZip.loadAsync(bytes); }
  catch (e) { throw new Error('This file is not a valid ' + what + ' document (it may be an old binary .doc/.xls/.ppt file — save it as ' + (what === 'Word' ? '.docx' : what === 'Excel' ? '.xlsx' : '.pptx') + ' first).'); }
}

/* ---------------- DOCX → blocks ---------------- */
Office.docxToBlocks = async function (bytes) {
  var zip = await openZip(bytes, 'Word');
  var main = zip.file('word/document.xml');
  if (!main) throw new Error('This .docx file has no document body.');
  var doc = xmlDoc(await main.async('string')), R = await rels(zip, 'word/document.xml');
  var styles = {}, defSize = 11, numFmt = {};
  var sf = zip.file('word/styles.xml');
  if (sf) {
    var sd = xmlDoc(await sf.async('string'));
    desc(sd, 'style').forEach(function (s) {
      var id = attr(s, 'styleId'), name = attr(kid(s, 'name'), 'val') || id, rpr = kid(s, 'rPr'), ppr = kid(s, 'pPr');
      styles[id] = { name: name, b: rpr && kid(rpr, 'b') ? onOff(kid(rpr, 'b')) : null, i: rpr && kid(rpr, 'i') ? onOff(kid(rpr, 'i')) : null, sz: rpr && kid(rpr, 'sz') ? +attr(kid(rpr, 'sz'), 'val') / 2 : null, jc: ppr && kid(ppr, 'jc') ? attr(kid(ppr, 'jc'), 'val') : null, color: rpr && kid(rpr, 'color') ? attr(kid(rpr, 'color'), 'val') : null, based: attr(kid(s, 'basedOn'), 'val') };
    });
    var dd = first(sd, 'rPrDefault'); var dsz = dd && first(dd, 'sz'); if (dsz) defSize = +attr(dsz, 'val') / 2 || 11;
  }
  var nf = zip.file('word/numbering.xml');
  if (nf) {
    var nd = xmlDoc(await nf.async('string')), abs = {};
    desc(nd, 'abstractNum').forEach(function (a) { var lv = {}; kids(a, 'lvl').forEach(function (l) { lv[attr(l, 'ilvl')] = { fmt: attr(kid(l, 'numFmt'), 'val') || 'bullet', text: attr(kid(l, 'lvlText'), 'val') || '', start: +(attr(kid(l, 'start'), 'val') || 1) }; }); abs[attr(a, 'abstractNumId')] = lv; });
    desc(nd, 'num').forEach(function (n) { var an = kid(n, 'abstractNumId'); if (an) numFmt[attr(n, 'numId')] = abs[attr(an, 'val')] || {}; });
  }
  function st(id, k) { var s = styles[id], guard = 0; while (s && guard++ < 10) { if (s[k] != null) return s[k]; s = styles[s.based]; } return null; }
  var sect = first(doc, 'sectPr'), pg = { size: null, margin: null };
  if (sect) {
    var ps = kid(sect, 'pgSz'), pm = kid(sect, 'pgMar');
    if (ps && attr(ps, 'w')) pg.size = [+attr(ps, 'w') / 20, +attr(ps, 'h') / 20];
    if (pm && attr(pm, 'top')) pg.margin = { t: +attr(pm, 'top') / 20, b: +attr(pm, 'bottom') / 20, l: +attr(pm, 'left') / 20, r: +attr(pm, 'right') / 20 };
  }
  var blocks = [], counters = {};
  async function imageFromDrawing(dr) {
    var blip = first(dr, 'blip'); if (!blip) return null;
    var rid = attr(blip, 'embed'), rel = R[rid]; if (!rel || rel.external) return null;
    var f = zip.file(rel.target); if (!f) return null;
    var ext = first(dr, 'extent'), w = null, h = null;
    if (ext) { w = +attr(ext, 'cx') / 12700; h = +attr(ext, 'cy') / 12700; }
    if (!/\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(rel.target)) return null;
    return { type: 'img', bytes: await f.async('uint8array'), name: rel.target.split('/').pop(), width: w, height: h, align: 'center' };
  }
  async function paraRuns(p, pStyle, extraImgs) {
    var runs = [];
    async function walkRuns(node, link) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        var ln = c.localName;
        if (ln === 'r') {
          var rpr = kid(c, 'rPr'), rs = attr(kid(rpr, 'rStyle'), 'val');
          var s = { b: rpr && kid(rpr, 'b') ? onOff(kid(rpr, 'b')) : (st(rs, 'b') || st(pStyle, 'b') || false), i: rpr && kid(rpr, 'i') ? onOff(kid(rpr, 'i')) : (st(rs, 'i') || st(pStyle, 'i') || false) };
          if (rpr && kid(rpr, 'u') && attr(kid(rpr, 'u'), 'val') !== 'none') s.u = true;
          if (rpr && kid(rpr, 'strike') && onOff(kid(rpr, 'strike'))) s.strike = true;
          var sz = rpr && kid(rpr, 'sz') ? +attr(kid(rpr, 'sz'), 'val') / 2 : st(rs, 'sz') || st(pStyle, 'sz');
          if (sz) s.s = sz;
          var col = rpr && kid(rpr, 'color') ? attr(kid(rpr, 'color'), 'val') : st(pStyle, 'color');
          if (col && /^[0-9a-f]{6}$/i.test(col) && col.toLowerCase() !== '000000') s.c = '#' + col;
          var hl = rpr && kid(rpr, 'highlight') ? attr(kid(rpr, 'highlight'), 'val') : null;
          if (hl && hl !== 'none') s.hl = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', lightGray: '#d3d3d3' }[hl] || '#ffff99';
          var rf = rpr && kid(rpr, 'rFonts'); if (rf && /mono|courier|consolas/i.test(attr(rf, 'ascii') || '')) s.mono = true;
          if (link) s.link = link;
          for (var t = c.firstChild; t; t = t.nextSibling) {
            if (t.nodeType !== 1) continue;
            var tl = t.localName;
            if (tl === 't') runs.push(Object.assign({ t: t.textContent }, s));
            else if (tl === 'tab') runs.push(Object.assign({ t: '    ' }, s));
            else if (tl === 'br' || tl === 'cr') { if (attr(t, 'type') === 'page') runs.push({ pageBreak: true, t: '' }); else runs.push(Object.assign({ t: '\n' }, s)); }
            else if (tl === 'noBreakHyphen') runs.push(Object.assign({ t: '-' }, s));
            else if (tl === 'sym') runs.push(Object.assign({ t: String.fromCharCode(parseInt(attr(t, 'char') || '2022', 16) & 0xFFFF) }, s));
            else if (tl === 'drawing' || tl === 'pict') { var im = await imageFromDrawing(t); if (im) extraImgs.push(im); }
          }
        } else if (ln === 'hyperlink') { var rid = attr(c, 'id'); await walkRuns(c, rid && R[rid] ? R[rid].target : (attr(c, 'anchor') ? null : null)); }
        else if (ln === 'smartTag' || ln === 'ins' || ln === 'fldSimple' || ln === 'customXml' || ln === 'sdt' || ln === 'sdtContent' || ln === 'bdo' || ln === 'dir') await walkRuns(c, link);
      }
    }
    await walkRuns(p, null);
    return runs;
  }
  async function para(p, out) {
    var ppr = kid(p, 'pPr'), ps = attr(kid(ppr, 'pStyle'), 'val') || 'Normal';
    var sname = (styles[ps] && styles[ps].name) || ps, imgs = [];
    var runs = await paraRuns(p, ps, imgs);
    var pb = runs.some(function (r) { return r.pageBreak; }) || (ppr && kid(ppr, 'pageBreakBefore'));
    runs = runs.filter(function (r) { return !r.pageBreak; });
    var jc = attr(kid(ppr, 'jc'), 'val') || st(ps, 'jc');
    var align = jc === 'center' ? 'center' : (jc === 'right' || jc === 'end') ? 'right' : jc === 'both' ? 'justify' : null;
    var sp = kid(ppr, 'spacing'), ind = kid(ppr, 'ind');
    var b = { runs: runs, align: align };
    if (sp && attr(sp, 'before')) b.before = +attr(sp, 'before') / 20;
    if (sp && attr(sp, 'after')) b.after = +attr(sp, 'after') / 20;
    if (ind && (attr(ind, 'left') || attr(ind, 'start'))) b.indent = Math.max(0, +(attr(ind, 'left') || attr(ind, 'start')) / 20);
    if (ind && attr(ind, 'firstLine')) b.first = +attr(ind, 'firstLine') / 20;
    var hm = /heading\s*(\d)/i.exec(sname) || /^Heading(\d)$/i.exec(ps);
    var numPr = kid(ppr, 'numPr');
    if (pb && kid(ppr, 'pageBreakBefore')) out.push({ type: 'pb' });
    if (/^title$/i.test(sname)) out.push({ type: 'h', level: 1, runs: runs, align: align });
    else if (/^subtitle$/i.test(sname)) out.push({ type: 'h', level: 3, runs: runs, align: align });
    else if (hm) out.push({ type: 'h', level: +hm[1], runs: runs, align: align });
    else if (numPr && runs.some(function (r) { return r.t.trim(); })) {
      var nid = attr(kid(numPr, 'numId'), 'val'), lvl = +(attr(kid(numPr, 'ilvl'), 'val') || 0);
      var def = (numFmt[nid] || {})[lvl] || { fmt: 'bullet' }, key = nid + ':' + lvl, marker;
      if (def.fmt === 'bullet' || def.fmt === 'none') marker = def.fmt === 'none' ? ' ' : (/[•]/.test(def.text) || !def.text ? '•' : (/o/.test(def.text) ? '◦' : '•'));
      else {
        counters[key] = (counters[key] || def.start - 1) + 1;
        Object.keys(counters).forEach(function (k) { var kk = k.split(':'); if (kk[0] === nid && +kk[1] > lvl) delete counters[k]; });
        var n = counters[key];
        var label = def.fmt === 'lowerLetter' ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : def.fmt === 'upperLetter' ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : def.fmt === 'lowerRoman' ? roman(n).toLowerCase() : def.fmt === 'upperRoman' ? roman(n) : String(n);
        marker = (def.text || '%1.').replace(/%\d/, label).replace(/%\d/g, '');
      }
      out.push({ type: 'li', runs: runs, level: lvl, marker: marker, align: align });
    } else out.push(Object.assign({ type: 'p' }, b));
    imgs.forEach(function (im) { out.push(im); });
    if (pb && !kid(ppr, 'pageBreakBefore')) out.push({ type: 'pb' });
  }
  async function table(tbl, out) {
    var rows = [];
    for (var tr of kids(tbl, 'tr')) {
      var cells = [];
      for (var tc of kids(tr, 'tc')) {
        var tmp = [];
        for (var cp of kids(tc)) { if (cp.localName === 'p') await para(cp, tmp); else if (cp.localName === 'tbl') await table(cp, tmp); }
        var cr = [];
        tmp.forEach(function (b, i) { if (b.runs) { if (cr.length) cr.push({ t: '\n' }); cr = cr.concat(b.runs); } });
        var tcPr = kid(tc, 'tcPr'), shd = kid(tcPr, 'shd'), fill = shd ? attr(shd, 'fill') : null;
        cells.push({ runs: cr.length ? cr : [{ t: '' }], bg: fill && /^[0-9a-f]{6}$/i.test(fill) && fill.toUpperCase() !== 'FFFFFF' ? '#' + fill : null });
        var span = +(attr(kid(tcPr, 'gridSpan'), 'val') || 1); for (var k = 1; k < span; k++) cells.push({ runs: [{ t: '' }] });
      }
      rows.push(cells);
    }
    if (rows.length) out.push({ type: 'table', rows: rows, header: 0 });
  }
  var body = first(doc, 'body');
  async function walkBody(node) {
    for (var c of kids(node)) {
      if (c.localName === 'p') await para(c, blocks);
      else if (c.localName === 'tbl') await table(c, blocks);
      else if (c.localName === 'sdt') await walkBody(kid(c, 'sdtContent'));
      else if (c.localName === 'customXml') await walkBody(c);
    }
  }
  await walkBody(body);
  return { blocks: blocks, page: pg, fontSize: defSize };
};
function roman(n) { var r = '', m = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; m.forEach(function (p) { while (n >= p[0]) { r += p[1]; n -= p[0]; } }); return r; }
CRB.roman = roman;

/* ---------------- XLSX → sheets ---------------- */
Office.readXlsx = async function (bytes) {
  var zip = await openZip(bytes, 'Excel');
  var wbf = zip.file('xl/workbook.xml'); if (!wbf) throw new Error('This .xlsx file has no workbook.');
  var wb = xmlDoc(await wbf.async('string')), R = await rels(zip, 'xl/workbook.xml');
  var shared = [];
  var ssf = zip.file('xl/sharedStrings.xml');
  if (ssf) desc(xmlDoc(await ssf.async('string')), 'si').forEach(function (si) { shared.push(desc(si, 't').filter(function (t) { return !t.parentNode || t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join('')); });
  var dateStyles = {}, pctStyles = {};
  var stf = zip.file('xl/styles.xml');
  if (stf) {
    var sd = xmlDoc(await stf.async('string')), custom = {};
    desc(sd, 'numFmt').forEach(function (n) { custom[attr(n, 'numFmtId')] = attr(n, 'formatCode') || ''; });
    kids(first(sd, 'cellXfs'), 'xf').forEach(function (xf, i) {
      var id = +(attr(xf, 'numFmtId') || 0), code = custom[id] || '';
      if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (code && /(^|[^\\"])[dmyhs]/i.test(code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '')))) dateStyles[i] = /h|s/i.test(code) || (id >= 18 && id <= 22) ? 'datetime' : 'date';
      if (id === 9 || id === 10 || /%/.test(code)) pctStyles[i] = true;
    });
  }
  var sheets = [];
  for (var s of desc(wb, 'sheet')) {
    var rid = attr(s, 'id'), name = attr(s, 'name'), rel = R[rid];
    if (!rel) continue;
    var f = zip.file(rel.target); if (!f) continue;
    var sx = xmlDoc(await f.async('string')), grid = [], maxC = 0;
    desc(sx, 'row').forEach(function (row) {
      var rIdx = +(attr(row, 'r') || grid.length + 1) - 1, cells = [], nextC = 0;
      kids(row, 'c').forEach(function (c) {
        var ref = attr(c, 'r'), col = ref ? colIndex(ref) : nextC; nextC = col + 1;
        var t = attr(c, 't'), v = kid(c, 'v'), val = '', isNum = false, sIdx = +(attr(c, 's') || 0);
        if (t === 's') val = shared[+(v && v.textContent)] || '';
        else if (t === 'inlineStr') val = desc(c, 't').map(function (x) { return x.textContent; }).join('');
        else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
        else if (t === 'e') val = v ? v.textContent : '#ERR';
        else if (v) {
          val = v.textContent;
          if (t !== 'str' && val !== '' && !isNaN(+val)) {
            isNum = true; var n = +val;
            if (dateStyles[sIdx]) { var d = new Date(Math.round((n - 25569) * 86400000)); if (!isNaN(d)) { val = d.toISOString().slice(0, dateStyles[sIdx] === 'datetime' ? 16 : 10).replace('T', ' '); isNum = false; } }
            else if (pctStyles[sIdx]) val = (Math.round(n * 10000) / 100) + '%';
            else val = String(+n.toPrecision(12));
          }
        }
        cells[col] = { v: val, num: isNum };
        maxC = Math.max(maxC, col + 1);
      });
      grid[rIdx] = cells;
    });
    // trim empty rows/cols
    var rows = [];
    for (var r = 0; r < grid.length; r++) { var cr = grid[r] || []; var row2 = []; for (var c2 = 0; c2 < maxC; c2++) row2.push(cr[c2] || { v: '' }); rows.push(row2); }
    while (rows.length && rows[rows.length - 1].every(function (c) { return c.v === ''; })) rows.pop();
    var lastCol = 0; rows.forEach(function (rr) { rr.forEach(function (c, i) { if (c.v !== '') lastCol = Math.max(lastCol, i + 1); }); });
    rows = rows.map(function (rr) { return rr.slice(0, lastCol); });
    var firstRow = 0; while (firstRow < rows.length && rows[firstRow].every(function (c) { return c.v === ''; })) firstRow++;
    sheets.push({ name: name, rows: rows.slice(firstRow), state: attr(s, 'state') });
  }
  return sheets;
};
function colIndex(ref) { var m = /^([A-Z]+)/i.exec(ref), n = 0; if (!m) return 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].toUpperCase().charCodeAt(i) - 64); return n - 1; }

/* ---------------- PPTX → PDF (positioned rendering) ---------------- */
Office.pptxToPdf = async function (bytes, prog) {
  var zip = await openZip(bytes, 'PowerPoint');
  var pf = zip.file('ppt/presentation.xml'); if (!pf) throw new Error('This .pptx file has no slides.');
  var pres = xmlDoc(await pf.async('string')), PR = await rels(zip, 'ppt/presentation.xml');
  var sz = first(pres, 'sldSz'), SW = sz ? +attr(sz, 'cx') / 12700 : 720, SH = sz ? +attr(sz, 'cy') / 12700 : 540;
  var slidePaths = desc(pres, 'sldId').map(function (s) { var r = PR[relId(s)]; return r && r.target; }).filter(Boolean);
  var doc = await Pdf.newDoc();
  var cache = {};
  async function loadPart(path) { if (cache[path]) return cache[path]; var f = zip.file(path); if (!f) return null; var x = { xml: xmlDoc(await f.async('string')), rels: await rels(zip, path), path: path }; cache[path] = x; return x; }
  // gather all text for font choice
  var allText = '';
  for (var sp0 of slidePaths) { var p0 = await loadPart(sp0); if (p0) allText += desc(p0.xml, 't').map(function (t) { return t.textContent; }).join(' '); }
  var F = await Pdf.fonts(doc, allText);
  var themeColors = {};
  async function loadTheme(master) {
    var tr = Object.values(master.rels).find(function (r) { return /theme$/.test(r.type); });
    if (!tr) return;
    var th = await loadPart(tr.target); if (!th) return;
    var cs = first(th.xml, 'clrScheme');
    kids(cs).forEach(function (c) { var v = first(c, 'srgbClr'), sys = first(c, 'sysClr'); themeColors[c.localName] = v ? attr(v, 'val') : sys ? (attr(sys, 'lastClr') || '000000') : '000000'; });
  }
  function color(node) {
    if (!node) return null;
    var s = kid(node, 'srgbClr'); if (s) return '#' + attr(s, 'val');
    var sc = kid(node, 'schemeClr');
    if (sc) { var k = attr(sc, 'val'); var map = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' }; var v = themeColors[map[k] || k]; if (v) return '#' + v; }
    var sy = kid(node, 'sysClr'); if (sy) return '#' + (attr(sy, 'lastClr') || '000000');
    var pr = kid(node, 'prstClr'); if (pr) return { black: '#000000', white: '#ffffff', red: '#ff0000', blue: '#0000ff', green: '#008000' }[attr(pr, 'val')] || null;
    return null;
  }
  function xfrm(sp) { var x = first(sp, 'xfrm'); if (!x) return null; var o = kid(x, 'off'), e = kid(x, 'ext'); if (!o || !e) return null; return { x: +attr(o, 'x') / 12700, y: +attr(o, 'y') / 12700, w: +attr(e, 'cx') / 12700, h: +attr(e, 'cy') / 12700 }; }
  function phOf(sp) { var ph = first(kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr') || sp, 'ph'); return ph ? { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') } : null; }
  function findPh(part, ph) {
    if (!part || !ph) return null;
    var best = null;
    desc(part.xml, 'sp').forEach(function (sp) { var p = phOf(sp); if (!p) return; if ((ph.idx != null && p.idx === ph.idx) || (p.type === ph.type)) { if (!best || (ph.idx != null && p.idx === ph.idx)) best = sp; } });
    return best;
  }
  for (var si = 0; si < slidePaths.length; si++) {
    var slide = await loadPart(slidePaths[si]); if (!slide) continue;
    var layoutRel = Object.values(slide.rels).find(function (r) { return /slideLayout$/.test(r.type); });
    var layout = layoutRel ? await loadPart(layoutRel.target) : null;
    var masterRel = layout ? Object.values(layout.rels).find(function (r) { return /slideMaster$/.test(r.type); }) : null;
    var master = masterRel ? await loadPart(masterRel.target) : null;
    if (master && !Object.keys(themeColors).length) await loadTheme(master);
    var page = doc.addPage([SW, SH]);
    // background
    var bgCol = '#ffffff';
    [slide, layout, master].some(function (pt) { if (!pt) return false; var bg = first(pt.xml, 'bg'); if (!bg) return false; var c = color(first(bg, 'solidFill')); if (c) { bgCol = c; return true; } var br = first(bg, 'bgRef'); if (br) { var c2 = color(br); if (c2) { bgCol = c2; return true; } } return false; });
    page.drawRectangle({ x: 0, y: 0, width: SW, height: SH, color: pdfColor(bgCol) });
    async function drawTree(part, tree, off) {
      for (var node of kids(tree)) {
        var ln = node.localName;
        if (ln === 'grpSp') {
          var gx = first(kid(node, 'grpSpPr'), 'xfrm'), o2 = off;
          if (gx) { var go = kid(gx, 'off'), ge = kid(gx, 'ext'), co = kid(gx, 'chOff'), ce = kid(gx, 'chExt');
            if (go && ge && co && ce) { var sx = (+attr(ge, 'cx') || 1) / (+attr(ce, 'cx') || 1), sy = (+attr(ge, 'cy') || 1) / (+attr(ce, 'cy') || 1);
              o2 = { dx: off.dx + (+attr(go, 'x') - +attr(co, 'x') * sx) / 12700 * off.sx, dy: off.dy + (+attr(go, 'y') - +attr(co, 'y') * sy) / 12700 * off.sy, sx: off.sx * sx, sy: off.sy * sy }; } }
          await drawTree(part, node, o2); continue;
        }
        if (ln !== 'sp' && ln !== 'pic' && ln !== 'graphicFrame' && ln !== 'cxnSp') continue;
        var ph = phOf(node), box = xfrm(node);
        if (!box && ph && part === slide) { var lp = findPh(layout, ph) || findPh(master, ph); box = lp ? xfrm(lp) : null; if (!box && layout) { var mp = findPh(master, ph); box = mp ? xfrm(mp) : null; } }
        if (!box) continue;
        box = { x: off.dx + box.x * off.sx, y: off.dy + box.y * off.sy, w: box.w * off.sx, h: box.h * off.sy };
        var spPr = kid(node, 'spPr');
        if (ln === 'sp' || ln === 'cxnSp') {
          var geom = first(spPr, 'prstGeom'), shape = geom ? attr(geom, 'prst') : (ph ? null : 'rect');
          var fill = spPr ? color(kid(spPr, 'solidFill')) : null;
          if (!fill && !ph) { var sref = first(node, 'fillRef'); if (sref && kid(spPr, 'noFill') == null && +attr(sref, 'idx') > 0) fill = color(sref); }
          var lnNode = kid(spPr, 'ln'), stroke = lnNode && !kid(lnNode, 'noFill') ? color(kid(lnNode, 'solidFill')) : null, lw = lnNode && attr(lnNode, 'w') ? +attr(lnNode, 'w') / 12700 : 1;
          var pdfY = SH - box.y - box.h;
          if (ln === 'cxnSp' || shape === 'line' || shape === 'straightConnector1') {
            page.drawLine({ start: { x: box.x, y: SH - box.y }, end: { x: box.x + box.w, y: SH - box.y - box.h }, thickness: lw, color: pdfColor(stroke || '#000000') });
          } else if (fill || stroke) {
            var o = { color: fill ? pdfColor(fill) : undefined, borderColor: stroke ? pdfColor(stroke) : undefined, borderWidth: stroke ? lw : 0 };
            if (shape === 'ellipse') page.drawEllipse(Object.assign({ x: box.x + box.w / 2, y: pdfY + box.h / 2, xScale: box.w / 2, yScale: box.h / 2 }, o));
            else page.drawRectangle(Object.assign({ x: box.x, y: pdfY, width: box.w, height: box.h }, o));
          }
          var tx = kid(node, 'txBody');
          if (tx) drawText(tx, box, ph, part);
        } else if (ln === 'pic') {
          var blip = first(node, 'blip'), rid = blip && attr(blip, 'embed'), rel = rid && part.rels[rid];
          if (rel && !rel.external && zip.file(rel.target) && /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(rel.target)) {
            try { var e = await embedAnyImage(doc, await zip.file(rel.target).async('uint8array'), rel.target); page.drawImage(e.img, { x: box.x, y: SH - box.y - box.h, width: box.w, height: box.h }); } catch (err) { }
          }
        } else if (ln === 'graphicFrame') {
          var tbl = first(node, 'tbl');
          if (tbl) {
            var rowsT = kids(tbl, 'tr'), colsW = desc(tbl, 'gridCol').map(function (g) { return +attr(g, 'w') / 12700; });
            var ty = box.y;
            rowsT.forEach(function (tr) {
              var rh = +attr(tr, 'h') / 12700 || 24, tx2 = box.x;
              kids(tr, 'tc').forEach(function (tc, ci) {
                var cw = colsW[ci] || box.w / Math.max(1, colsW.length);
                var tcf = color(first(kid(tc, 'tcPr'), 'solidFill'));
                page.drawRectangle({ x: tx2, y: SH - ty - rh, width: cw, height: rh, color: tcf ? pdfColor(tcf) : undefined, borderColor: PL.rgb(0.6, 0.6, 0.6), borderWidth: 0.5 });
                var tb = kid(tc, 'txBody'); if (tb) drawText(tb, { x: tx2, y: ty, w: cw, h: rh }, null, part, 12);
                tx2 += cw;
              });
              ty += rh;
            });
          }
        }
      }
    }
    function drawText(tx, box, ph, part, defSz) {
      var bodyPr = kid(tx, 'bodyPr'), fsc = first(bodyPr, 'normAutofit'), scale = fsc && attr(fsc, 'fontScale') ? +attr(fsc, 'fontScale') / 100000 : 1;
      var isTitle = ph && /title|ctrTitle/i.test(ph.type), isSub = ph && ph.type === 'subTitle';
      var dSize = defSz || (isTitle ? 40 : isSub ? 24 : ph ? 24 : 18);
      var ins = 7.2, maxW = Math.max(10, box.w - ins * 2);
      var lines = [];
      kids(tx, 'p').forEach(function (p) {
        var ppr = kid(p, 'pPr'), algn = attr(ppr, 'algn'), lvl = +(attr(ppr, 'lvl') || 0);
        var runs = [];
        kids(p).forEach(function (r) {
          if (r.localName === 'br') { runs.push({ t: '\n' }); return; }
          if (r.localName !== 'r' && r.localName !== 'fld') return;
          var rp = kid(r, 'rPr'), t = kid(r, 't');
          var size = (rp && attr(rp, 'sz') ? +attr(rp, 'sz') / 100 : dSize) * scale;
          runs.push({ t: t ? t.textContent : '', b: rp && attr(rp, 'b') === '1', i: rp && attr(rp, 'i') === '1', u: rp && attr(rp, 'u') && attr(rp, 'u') !== 'none', s: size, c: color(kid(rp, 'solidFill')) || (isTitle ? null : null) });
        });
        var txt = runs.map(function (r) { return r.t; }).join('');
        var bullet = ph && !isTitle && !isSub && txt.trim() && !kid(ppr, 'buNone') && (ph.type === 'body' || ph.type === 'obj' || !ph.type) ? '• ' : '';
        if (kid(ppr, 'buChar')) bullet = (attr(kid(ppr, 'buChar'), 'char') || '•') + ' ';
        if (kid(ppr, 'buAutoNum')) bullet = '';
        if (bullet && runs.length) runs.unshift({ t: bullet, s: runs[0].s, c: runs[0].c });
        if (!runs.length) runs.push({ t: ' ', s: dSize * scale });
        // wrap
        var tokens = [];
        runs.forEach(function (r) { Pdf.clean(r.t, F).split(/(\s+)/).forEach(function (w) { if (w) tokens.push(Object.assign({}, r, { t: w })); }); });
        var cur = [], cw = 0, indent = lvl * 18;
        function fontOf(r) { return r.b && r.i ? F.boldital : r.b ? F.bold : r.i ? F.ital : F.reg; }
        function flushL() { var mx = 0; cur.forEach(function (s) { mx = Math.max(mx, s.s); }); lines.push({ segs: cur, w: cw, size: mx || dSize * scale, algn: algn, indent: indent }); cur = []; cw = 0; }
        tokens.forEach(function (tk) {
          if (tk.t === '\n') { flushL(); return; }
          var w = fontOf(tk).widthOfTextAtSize(tk.t, tk.s);
          if (cw + w > maxW - indent && cur.length && !/^\s+$/.test(tk.t)) flushL();
          if (!cur.length && /^\s+$/.test(tk.t)) return;
          cur.push(Object.assign(tk, { w: w })); cw += w;
        });
        flushL();
      });
      var total = lines.reduce(function (a, l) { return a + l.size * 1.2; }, 0);
      var anchor = attr(bodyPr, 'anchor') || (isTitle ? 'ctr' : 't');
      var yTop = box.y + ins;
      if (anchor === 'ctr') yTop = box.y + (box.h - total) / 2; else if (anchor === 'b') yTop = box.y + box.h - ins - total;
      lines.forEach(function (L) {
        var x = box.x + ins + L.indent, lw2 = L.w;
        if (L.algn === 'ctr') x = box.x + (box.w - lw2) / 2; else if (L.algn === 'r') x = box.x + box.w - ins - lw2;
        var base = SH - (yTop + L.size * 0.95);
        L.segs.forEach(function (s) {
          if (!/^\s+$/.test(s.t)) {
            var o = { x: x, y: base, size: s.s, font: fontOf(s), color: pdfColor(s.c || '#000000') };
            if (s.i && F.fakeItalic) o.ySkew = PL.degrees(12);
            try { page.drawText(s.t, o); } catch (e) { }
            if (s.u) page.drawLine({ start: { x: x, y: base - 2 }, end: { x: x + s.w, y: base - 2 }, thickness: 0.8, color: o.color });
          }
          x += s.w;
        });
        yTop += L.size * 1.2;
      });
    }
    // master & layout decorative shapes (non-placeholder) first, then slide shapes
    if (master) { var mt = first(master.xml, 'spTree'); if (mt) { var tmpM = mt.cloneNode(true); kids(tmpM).forEach(function (n) { if (phOf(n)) tmpM.removeChild(n); }); await drawTree(master, tmpM, { dx: 0, dy: 0, sx: 1, sy: 1 }); } }
    if (layout) { var lt = first(layout.xml, 'spTree'); if (lt) { var tmpL = lt.cloneNode(true); kids(tmpL).forEach(function (n) { if (phOf(n)) tmpL.removeChild(n); }); await drawTree(layout, tmpL, { dx: 0, dy: 0, sx: 1, sy: 1 }); } }
    var tree = first(slide.xml, 'spTree');
    if (tree) await drawTree(slide, tree, { dx: 0, dy: 0, sx: 1, sy: 1 });
    if (prog) prog((si + 1) / slidePaths.length, 'Slide ' + (si + 1) + ' of ' + slidePaths.length);
    await tick();
  }
  if (!slidePaths.length) throw new Error('No slides found in this presentation.');
  return doc;
};

/* ---------------- EPUB → blocks ---------------- */
Office.epubToBlocks = async function (bytes, prog) {
  var zip = await openZip(bytes, 'EPUB');
  var cont = zip.file('META-INF/container.xml'); if (!cont) throw new Error('Not a valid EPUB (container.xml missing).');
  var opfPath = attr(first(xmlDoc(await cont.async('string')), 'rootfile'), 'full-path');
  var opf = xmlDoc(await zip.file(opfPath).async('string'));
  var items = {}; desc(opf, 'item').forEach(function (it) { items[attr(it, 'id')] = { href: resolvePath(opfPath, decodeURIComponent(attr(it, 'href'))), type: attr(it, 'media-type') }; });
  var title = (first(opf, 'title') || {}).textContent || '';
  var spine = desc(opf, 'itemref').map(function (r) { return items[attr(r, 'idref')]; }).filter(function (x) { return x && /html/.test(x.type); });
  var blocks = [];
  for (var i = 0; i < spine.length; i++) {
    var f = zip.file(spine[i].href); if (!f) continue;
    var html = await f.async('string'), base = spine[i].href;
    var d = new DOMParser().parseFromString(html, /xhtml|xml/.test(spine[i].type) ? 'application/xhtml+xml' : 'text/html');
    if (d.getElementsByTagName('parsererror').length) d = new DOMParser().parseFromString(html, 'text/html');
    var bl = await Flow.fromHtml(d, { resolveImg: async function (src) { var p = resolvePath(base, decodeURIComponent(src.split('#')[0])); var zf = zip.file(p); return zf ? zf.async('uint8array') : null; } });
    if (i > 0 && bl.length) blocks.push({ type: 'pb' });
    blocks = blocks.concat(bl);
    if (prog) prog((i + 1) / spine.length * 0.5, 'Reading chapter ' + (i + 1) + ' of ' + spine.length);
  }
  return { blocks: blocks, title: title };
};

/* ---------------- writers ---------------- */
var CT_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/* paragraphs: [{text, level(0..3), bold, italic, size, pageBreakBefore, image:{bytes, ext, w, h}}] */
Office.writeDocx = async function (paras, o) {
  o = o || {};
  var z = new JSZip(), media = [], body = '';
  paras.forEach(function (p, idx) {
    var ppr = '';
    if (p.level) ppr += '<w:pStyle w:val="Heading' + p.level + '"/>';
    if (p.bullet) ppr += '<w:ind w:left="360" w:hanging="360"/>';
    if (p.align) ppr += '<w:jc w:val="' + p.align + '"/>';
    if (p.pageBreakBefore && idx > 0) ppr += '<w:pageBreakBefore/>';
    if (p.image) {
      var n = media.length + 1, rid = 'rIdImg' + n, cx = Math.round(p.image.w * 12700), cy = Math.round(p.image.h * 12700);
      media.push({ name: 'image' + n + '.' + p.image.ext, bytes: p.image.bytes, rid: rid });
      body += '<w:p>' + (ppr ? '<w:pPr>' + ppr + '<w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>' : '<w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>') + '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="Picture ' + n + '"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + n + '" name="image' + n + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
      return;
    }
    var rpr = (p.bold && !p.level ? '<w:b/>' : '') + (p.italic ? '<w:i/>' : '') + (p.size && !p.level ? '<w:sz w:val="' + Math.round(p.size * 2) + '"/>' : '') + (p.mono ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>' : '');
    var text = (p.bullet ? '• ' : '') + (p.text || '');
    var runs = text.split('\n').map(function (t, i) { return (i ? '<w:r><w:br/></w:r>' : '') + '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xesc(t) + '</w:t></w:r>'; }).join('');
    body += '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + runs + '</w:p>';
  });
  var pw = Math.round((o.pageW || 595.28) * 20), ph = Math.round((o.pageH || 841.89) * 20), mg = o.margin != null ? Math.round(o.margin * 20) : 1134;
  body += '<w:sectPr><w:pgSz w:w="' + pw + '" w:h="' + ph + '"' + (pw > ph ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + mg + '" w:right="' + mg + '" w:bottom="' + mg + '" w:left="' + mg + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
  z.file('[Content_Types].xml', CT_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
  z.file('_rels/.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
  z.file('docProps/core.xml', CT_HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xesc(o.title || '') + '</dc:title><dc:creator>CrbPDF</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().slice(0, 19) + 'Z</dcterms:created></cp:coreProperties>');
  z.file('docProps/app.xml', CT_HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>CrbPDF</Application></Properties>');
  var rel = '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
  media.forEach(function (m) { z.file('word/media/' + m.name, m.bytes); rel += '<Relationship Id="' + m.rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + m.name + '"/>'; });
  z.file('word/_rels/document.xml.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rel + '</Relationships>');
  var hstyle = function (n, sz) { return '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr><w:rPr><w:b/><w:sz w:val="' + sz + '"/></w:rPr></w:style>'; };
  z.file('word/styles.xml', CT_HEAD + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' + hstyle(1, 36) + hstyle(2, 30) + hstyle(3, 26) + '</w:styles>');
  z.file('word/document.xml', CT_HEAD + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' + body + '</w:body></w:document>');
  return z.generateAsync({ type: 'blob', mimeType: MIME.docx, compression: 'DEFLATE' });
};

function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
/* sheets: [{name, rows:[[string|number]]}] */
Office.writeXlsx = async function (sheets) {
  var z = new JSZip(), used = {};
  var names = sheets.map(function (s, i) { var n = String(s.name || ('Sheet' + (i + 1))).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31).trim() || ('Sheet' + (i + 1)); var b = n, k = 2; while (used[n.toLowerCase()]) n = b.slice(0, 28) + ' ' + (k++); used[n.toLowerCase()] = 1; return n; });
  z.file('[Content_Types].xml', CT_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>');
  z.file('_rels/.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', CT_HEAD + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map(function (n, i) { return '<sheet name="' + xesc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>');
  z.file('xl/_rels/workbook.xml.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file('xl/styles.xml', CT_HEAD + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  sheets.forEach(function (s, si) {
    var widths = [];
    var rowsXml = s.rows.map(function (r, ri) {
      return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) {
        if (v === '' || v == null) return '';
        var ref = colName(ci) + (ri + 1), str = String(v);
        widths[ci] = Math.max(widths[ci] || 8, Math.min(60, str.length + 2));
        var bold = s.boldFirst && ri === 0 ? ' s="1"' : '';
        var numeric = typeof v === 'number' || (/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(str.trim()) && str.trim().length < 16 && !/^0\d/.test(str.trim()));
        if (numeric) return '<c r="' + ref + '"' + bold + '><v>' + str.trim().replace(/,/g, '') + '</v></c>';
        return '<c r="' + ref + '" t="inlineStr"' + bold + '><is><t xml:space="preserve">' + xesc(str) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var cols = widths.length ? '<cols>' + widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (w || 8) + '" customWidth="1"/>'; }).join('') + '</cols>' : '';
    z.file('xl/worksheets/sheet' + (si + 1) + '.xml', CT_HEAD + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + cols + '<sheetData>' + rowsXml + '</sheetData></worksheet>');
  });
  return z.generateAsync({ type: 'blob', mimeType: MIME.xlsx, compression: 'DEFLATE' });
};

/* slides: [{bytes (jpeg/png), ext, w, h}] — one picture per slide; slide size from first. */
Office.writePptx = async function (slides, o) {
  o = o || {};
  var z = new JSZip(), W = Math.round((slides[0] ? slides[0].w : 720) * 12700), Hh = Math.round((slides[0] ? slides[0].h : 540) * 12700);
  var NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  var ct = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>';
  slides.forEach(function (s, i) { ct += '<Override PartName="/ppt/slides/slide' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'; });
  z.file('[Content_Types].xml', CT_HEAD + ct + '</Types>');
  z.file('_rels/.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
  z.file('docProps/core.xml', CT_HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xesc(o.title || '') + '</dc:title><dc:creator>CrbPDF</dc:creator></cp:coreProperties>');
  z.file('docProps/app.xml', CT_HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>CrbPDF</Application><Slides>' + slides.length + '</Slides></Properties>');
  var prel = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>';
  var sldIds = '';
  slides.forEach(function (s, i) { prel += '<Relationship Id="rIdS' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + (i + 1) + '.xml"/>'; sldIds += '<p:sldId id="' + (256 + i) + '" r:id="rIdS' + (i + 1) + '"/>'; });
  z.file('ppt/_rels/presentation.xml.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + prel + '</Relationships>');
  z.file('ppt/presentation.xml', CT_HEAD + '<p:presentation ' + NS + ' saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' + sldIds + '</p:sldIdLst><p:sldSz cx="' + W + '" cy="' + Hh + '"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>');
  z.file('ppt/presProps.xml', CT_HEAD + '<p:presentationPr ' + NS + '/>');
  z.file('ppt/viewProps.xml', CT_HEAD + '<p:viewPr ' + NS + '><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>');
  z.file('ppt/tableStyles.xml', CT_HEAD + '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>');
  var emptyTree = '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>';
  z.file('ppt/slideMasters/slideMaster1.xml', CT_HEAD + '<p:sldMaster ' + NS + '>' + emptyTree.replace('<p:cSld>', '<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>') + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2400"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>');
  z.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>');
  z.file('ppt/slideLayouts/slideLayout1.xml', CT_HEAD + '<p:sldLayout ' + NS + ' type="blank" preserve="1">' + emptyTree.replace('<p:cSld>', '<p:cSld name="Blank">') + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>');
  z.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>');
  var clr = function (n, v) { return '<a:' + n + '><a:srgbClr val="' + v + '"/></a:' + n + '>'; };
  var fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  z.file('ppt/theme/theme1.xml', CT_HEAD + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="CrbPDF"><a:themeElements><a:clrScheme name="CrbPDF">' + clr('dk1', '000000') + clr('lt1', 'FFFFFF') + clr('dk2', '44546A') + clr('lt2', 'E7E6E6') + clr('accent1', '4472C4') + clr('accent2', 'ED7D31') + clr('accent3', 'A5A5A5') + clr('accent4', 'FFC000') + clr('accent5', '5B9BD5') + clr('accent6', '70AD47') + clr('hlink', '0563C1') + clr('folHlink', '954F72') + '</a:clrScheme><a:fontScheme name="CrbPDF"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="CrbPDF"><a:fillStyleLst>' + fill + fill + fill + '</a:fillStyleLst><a:lnStyleLst><a:ln w="6350">' + fill + '</a:ln><a:ln w="12700">' + fill + '</a:ln><a:ln w="19050">' + fill + '</a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>' + fill + fill + fill + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>');
  slides.forEach(function (s, i) {
    var n = i + 1, ext = s.ext || 'jpeg';
    z.file('ppt/media/image' + n + '.' + ext, s.bytes);
    // fit image into slide keeping aspect
    var iw = s.w * 12700, ih = s.h * 12700, sc = Math.min(W / iw, Hh / ih), cw = Math.round(iw * sc), chh = Math.round(ih * sc), ox = Math.round((W - cw) / 2), oy = Math.round((Hh - chh) / 2);
    var notes = '';
    z.file('ppt/slides/slide' + n + '.xml', CT_HEAD + '<p:sld ' + NS + '><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ' + n + '"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="' + ox + '" y="' + oy + '"/><a:ext cx="' + cw + '" cy="' + chh + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>' + (s.text ? '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Text ' + n + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="' + Hh + '"/><a:ext cx="' + W + '" cy="457200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1000"/><a:t>' + xesc(s.text.slice(0, 5000)) + '</a:t></a:r></a:p></p:txBody></p:sp>' : '') + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>');
    z.file('ppt/slides/_rels/slide' + n + '.xml.rels', CT_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image' + n + '.' + ext + '"/></Relationships>');
  });
  return z.generateAsync({ type: 'blob', mimeType: MIME.pptx, compression: 'DEFLATE' });
};

/* chapters: [{title, html (body inner xhtml)}] */
Office.writeEpub = async function (chapters, o) {
  o = o || {};
  var z = new JSZip(), id = 'urn:uuid:' + bytesHex(randomBytes(16)).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  z.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  z.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  var manifest = '', spine = '', nav = '', ncx = '';
  chapters.forEach(function (c, i) {
    var f = 'ch' + (i + 1) + '.xhtml';
    z.file('OEBPS/' + f, '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="UTF-8"/><title>' + xesc(c.title) + '</title><link rel="stylesheet" href="style.css" type="text/css"/></head><body>' + c.html + '</body></html>');
    manifest += '<item id="c' + (i + 1) + '" href="' + f + '" media-type="application/xhtml+xml"/>';
    spine += '<itemref idref="c' + (i + 1) + '"/>';
    nav += '<li><a href="' + f + '">' + xesc(c.title) + '</a></li>';
    ncx += '<navPoint id="n' + (i + 1) + '" playOrder="' + (i + 1) + '"><navLabel><text>' + xesc(c.title) + '</text></navLabel><content src="' + f + '"/></navPoint>';
  });
  z.file('OEBPS/style.css', 'body{font-family:serif;line-height:1.5;margin:0 4%}h1,h2,h3{font-family:sans-serif;line-height:1.2}p{margin:0 0 .8em}img{max-width:100%}');
  z.file('OEBPS/nav.xhtml', '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="UTF-8"/><title>Contents</title></head><body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>' + nav + '</ol></nav></body></html>');
  z.file('OEBPS/toc.ncx', '<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + id + '"/></head><docTitle><text>' + xesc(o.title || 'Document') + '</text></docTitle><navMap>' + ncx + '</navMap></ncx>');
  (o.images || []).forEach(function (im) { z.file('OEBPS/' + im.name, im.bytes); manifest += '<item id="' + im.name.replace(/\W/g, '_') + '" href="' + im.name + '" media-type="' + (/png$/.test(im.name) ? 'image/png' : 'image/jpeg') + '"/>'; });
  z.file('OEBPS/content.opf', '<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">' + id + '</dc:identifier><dc:title>' + xesc(o.title || 'Document') + '</dc:title><dc:language>' + (o.lang || 'en') + '</dc:language>' + (o.author ? '<dc:creator>' + xesc(o.author) + '</dc:creator>' : '') + '<meta property="dcterms:modified">' + new Date().toISOString().slice(0, 19) + 'Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>' + manifest + '</manifest><spine toc="ncx">' + spine + '</spine></package>');
  return z.generateAsync({ type: 'blob', mimeType: MIME.epub, compression: 'DEFLATE' });
};
CRB.xesc = xesc;
