'use strict';
/* Flow: a small typesetting engine that lays out paragraphs, headings, lists, tables and images onto PDF pages.
   Used by Text/Markdown/HTML/Word/Excel/CSV/EPUB/Email/RTF/JSON → PDF. */
var Flow = CRB.Flow = {};

Flow.render = async function (blocks, opt, prog) {
  opt = Object.assign({ size: PAGE_SIZES.A4, margin: 56, fontSize: 11, lineHeight: 1.35, pageNumbers: false, serif: false }, opt || {});
  var doc = opt.doc || await Pdf.newDoc();
  if (opt.title) doc.setTitle(opt.title);
  var all = '';
  (function collect(bs) {
    bs.forEach(function (b) {
      if (b.runs) b.runs.forEach(function (r) { all += r.t; });
      if (b.text) all += b.text;
      if (b.rows) b.rows.forEach(function (row) { row.forEach(function (c) { (c.runs || []).forEach(function (r) { all += r.t; }); }); });
    });
  })(blocks);
  if (opt.headerText) all += opt.headerText;
  var F = await Pdf.fonts(doc, all);
  var W = opt.size[0], H = opt.size[1];
  var mL = opt.marginLeft != null ? opt.marginLeft : opt.margin, mR = opt.marginRight != null ? opt.marginRight : opt.margin;
  var mT = opt.marginTop != null ? opt.marginTop : opt.margin, mB = opt.marginBottom != null ? opt.marginBottom : opt.margin;
  var CW = W - mL - mR, base = opt.fontSize, LH = opt.lineHeight;
  var page = null, y = 0, pages = [];
  function newPage() { page = doc.addPage([W, H]); pages.push(page); y = mT; }
  function room() { return H - mB - y; }
  function ensure(h) { if (!page || (h > room() && y > mT + 0.5)) newPage(); }
  function fontOf(r) {
    if (r.mono) return r.b ? F.monoBold : F.mono;
    if (opt.serif && !F.uni) return r.b ? F.serifBold : F.serif;
    if (r.b && r.i) return F.boldital;
    if (r.b) return F.bold;
    if (r.i) return F.ital;
    return F.reg;
  }
  function width(r, s, size) { try { return fontOf(r).widthOfTextAtSize(s, size); } catch (e) { return s.length * size * 0.5; } }

  /* Break styled runs into lines that fit maxW. Returns [{segs:[{r,t,w,size}], w, h, asc}] */
  function layoutRuns(runs, maxW, defSize) {
    var tokens = [];
    runs.forEach(function (r) {
      var size = r.s || defSize;
      var t = Pdf.clean(r.t, F);
      var parts = t.split(/(\n)/);
      parts.forEach(function (part) {
        if (part === '\n') { tokens.push({ br: true, size: size }); return; }
        part.split(/( +)/).forEach(function (w) { if (w) tokens.push({ r: r, t: w, size: size, sp: /^ +$/.test(w) }); });
      });
    });
    var lines = [], cur = { segs: [], w: 0, h: 0 };
    function push() {
      while (cur.segs.length && cur.segs[cur.segs.length - 1].sp) { cur.w -= cur.segs[cur.segs.length - 1].w; cur.segs.pop(); }
      var mx = 0; cur.segs.forEach(function (s) { mx = Math.max(mx, s.size); });
      cur.h = (mx || defSize) * LH; cur.max = mx || defSize; lines.push(cur); cur = { segs: [], w: 0, h: 0 };
    }
    tokens.forEach(function (tk) {
      if (tk.br) { if (!cur.segs.length) cur.segs.push({ r: {}, t: '', w: 0, size: tk.size }); push(); return; }
      var w = width(tk.r, tk.t, tk.size);
      if (tk.sp && !cur.segs.length) return;
      if (cur.w + w > maxW + 0.01 && cur.segs.length && !tk.sp) push();
      if (w > maxW && !tk.sp) { // very long word: split by characters
        var chunk = '';
        for (var i = 0; i < tk.t.length; i++) {
          var c2 = chunk + tk.t[i];
          if (width(tk.r, c2, tk.size) > maxW - cur.w && chunk) { cur.segs.push({ r: tk.r, t: chunk, w: width(tk.r, chunk, tk.size), size: tk.size }); cur.w += width(tk.r, chunk, tk.size); push(); chunk = tk.t[i]; }
          else chunk = c2;
        }
        if (chunk) { var cw = width(tk.r, chunk, tk.size); cur.segs.push({ r: tk.r, t: chunk, w: cw, size: tk.size }); cur.w += cw; }
        return;
      }
      if (tk.sp && cur.w + w > maxW) return;
      cur.segs.push({ r: tk.r, t: tk.t, w: w, size: tk.size, sp: tk.sp }); cur.w += w;
    });
    if (cur.segs.length || !lines.length) push();
    return lines;
  }
  function drawLine(L, x, top, maxW, align, last) {
    var extra = 0, spaceCount = 0, off = 0;
    if (align === 'center') off = (maxW - L.w) / 2;
    else if (align === 'right') off = maxW - L.w;
    else if (align === 'justify' && !last) { L.segs.forEach(function (s) { if (s.sp) spaceCount++; }); if (spaceCount) extra = (maxW - L.w) / spaceCount; if (extra > L.max * 1.2) extra = 0; }
    var cx = x + Math.max(0, off), baseY = H - (top + L.max * 0.82 + (L.h - L.max * 1.0) / 2);
    L.segs.forEach(function (s) {
      if (s.sp) { cx += s.w + extra; return; }
      if (s.t) {
        var col = s.r.c ? pdfColor(s.r.c) : (s.r.link ? PL.rgb(0.05, 0.3, 0.75) : PL.rgb(0, 0, 0));
        var o = { x: cx, y: baseY, size: s.size, font: fontOf(s.r), color: col };
        if (s.r.i && F.fakeItalic && !s.r.mono) o.ySkew = PL.degrees(12);
        if (s.r.hl) page.drawRectangle({ x: cx, y: baseY - s.size * 0.22, width: s.w, height: s.size * 1.05, color: pdfColor(s.r.hl) });
        try { page.drawText(s.t, o); } catch (e) { page.drawText(s.t.replace(/[^\x20-\x7e]/g, '?'), Object.assign(o, { font: F.reg })); }
        if (s.r.u || s.r.link) page.drawLine({ start: { x: cx, y: baseY - s.size * 0.12 }, end: { x: cx + s.w, y: baseY - s.size * 0.12 }, thickness: Math.max(0.5, s.size / 18), color: col });
        if (s.r.strike) page.drawLine({ start: { x: cx, y: baseY + s.size * 0.3 }, end: { x: cx + s.w, y: baseY + s.size * 0.3 }, thickness: Math.max(0.5, s.size / 18), color: col });
        if (s.r.link && /^(https?:|mailto:)/i.test(s.r.link)) addLink(page, cx, baseY - s.size * 0.25, s.w, s.size * 1.1, s.r.link);
      }
      cx += s.w;
    });
  }
  function addLink(pg, x, y0, w, h, url) {
    try {
      var ctx = doc.context;
      var a = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y0, x + w, y0 + h], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI' } });
      a.lookup(PL.PDFName.of('A')).set(PL.PDFName.of('URI'), PL.PDFString.of(url));
      var ref = ctx.register(a), annots = pg.node.lookup(PL.PDFName.of('Annots'));
      if (annots instanceof PL.PDFArray) annots.push(ref); else pg.node.set(PL.PDFName.of('Annots'), ctx.obj([ref]));
    } catch (e) { }
  }
  /* paragraph-like block */
  function para(runs, o) {
    o = o || {};
    var indent = o.indent || 0, size = o.size || base, maxW = CW - indent - (o.rightIndent || 0);
    if (!runs.length || runs.every(function (r) { return !r.t; })) { y += size * LH * 0.6; return; }
    var lines = layoutRuns(runs, maxW - (o.first || 0), size);
    if (o.before) { if (y > mT + 0.5) y += o.before; }
    lines.forEach(function (L, i) {
      ensure(L.h);
      if (i === 0 && o.marker) {
        var mf = o.markerFont || F.reg, ms = Pdf.clean(o.marker, F);
        var mw = mf.widthOfTextAtSize(ms, size);
        page.drawText(ms, { x: mL + indent - mw - 5, y: H - (y + L.max * 0.82 + (L.h - L.max) / 2), size: size, font: mf, color: PL.rgb(0, 0, 0) });
      }
      if (o.bg) page.drawRectangle({ x: mL + indent - 6, y: H - y - L.h, width: maxW + 12, height: L.h, color: pdfColor(o.bg) });
      if (o.bar) page.drawRectangle({ x: mL + indent - 12, y: H - y - L.h, width: 2.5, height: L.h, color: PL.rgb(0.75, 0.75, 0.75) });
      drawLine(L, mL + indent + (i === 0 ? (o.first || 0) : 0), y, maxW - (i === 0 ? (o.first || 0) : 0), o.align, i === lines.length - 1);
      y += L.h;
    });
    y += (o.after != null ? o.after : size * 0.5);
  }
  function table(b) {
    var rows = b.rows; if (!rows.length) return;
    var ncol = 0; rows.forEach(function (r) { ncol = Math.max(ncol, r.length); });
    if (!ncol) return;
    var fs = b.fontSize || Math.max(6, base * (ncol > 8 ? 0.72 : ncol > 5 ? 0.82 : 0.9)), pad = Math.max(2.5, fs * 0.35);
    var natural = new Array(ncol).fill(0), minW = new Array(ncol).fill(0);
    rows.forEach(function (r, ri) {
      for (var c = 0; c < ncol; c++) {
        var cell = r[c] || { runs: [] };
        var txt = (cell.runs || []).map(function (x) { return x.t; }).join('');
        var isHead = ri < (b.header || 0);
        var rr = { b: isHead || cell.b };
        txt.split('\n').forEach(function (ln) {
          natural[c] = Math.max(natural[c], Math.min(width(rr, Pdf.clean(ln, F), fs), CW * 0.6) + pad * 2);
          ln.split(/\s+/).forEach(function (wd) { minW[c] = Math.max(minW[c], Math.min(width(rr, Pdf.clean(wd, F), fs) + pad * 2, CW / ncol)); });
        });
      }
    });
    var widths, tot = natural.reduce(function (a, b2) { return a + b2; }, 0);
    if (b.widths) widths = b.widths.map(function (f) { return f * CW; });
    else if (tot <= CW) { widths = natural.slice(); var sc0 = tot > CW * 0.55 ? CW / tot : 1; widths = widths.map(function (w2) { return w2 * sc0; }); }
    else {
      var minTot = minW.reduce(function (a, b2) { return a + b2; }, 0);
      if (minTot >= CW) widths = minW.map(function (w2) { return w2 * CW / minTot; });
      else { var flex = tot - minTot; widths = natural.map(function (w2, i) { return minW[i] + (w2 - minW[i]) * (CW - minTot) / (flex || 1); }); }
    }
    var tw = widths.reduce(function (a, b2) { return a + b2; }, 0);
    var x0 = mL + (b.align === 'center' ? (CW - tw) / 2 : 0);
    var line = PL.rgb(0.7, 0.7, 0.7);
    function prepRow(r, ri) {
      var cells = [], h = 0;
      for (var c = 0; c < ncol; c++) {
        var cell = r[c] || { runs: [] }, isHead = ri < (b.header || 0);
        var runs = (cell.runs || []).map(function (x) { return Object.assign({}, x, { s: fs, b: x.b || isHead || cell.b }); });
        var L = runs.length ? layoutRuns(runs, Math.max(4, widths[c] - pad * 2), fs) : [];
        var ch = L.reduce(function (a, l) { return a + l.h; }, 0) + pad * 2;
        cells.push({ lines: L, cell: cell, head: isHead }); h = Math.max(h, ch, fs * LH + pad * 2);
      }
      return { cells: cells, h: h };
    }
    function drawRow(pr) {
      var cx = x0, top = y;
      pr.cells.forEach(function (c, i) {
        var bg = c.cell.bg || (c.head ? '#eeeeee' : null);
        if (bg) page.drawRectangle({ x: cx, y: H - top - pr.h, width: widths[i], height: pr.h, color: pdfColor(bg) });
        var ty = top + pad;
        c.lines.forEach(function (L) { drawLine(L, cx + pad, ty, widths[i] - pad * 2, c.cell.align || (c.head ? 'left' : (c.cell.num ? 'right' : 'left')), true); ty += L.h; });
        page.drawRectangle({ x: cx, y: H - top - pr.h, width: widths[i], height: pr.h, borderColor: line, borderWidth: 0.5 });
        cx += widths[i];
      });
      y += pr.h;
    }
    var headRows = [];
    if (y > mT + 0.5) y += 4;
    rows.forEach(function (r, ri) {
      var pr = prepRow(r, ri);
      if (ri < (b.header || 0)) headRows.push(pr);
      if (pr.h > room()) {
        newPage();
        if (ri >= (b.header || 0) && headRows.length) headRows.forEach(drawRow);
        if (pr.h > room()) { // a single row taller than a page: shrink its lines to what fits
          pr.cells.forEach(function (c) { var acc = 0; c.lines = c.lines.filter(function (L) { acc += L.h; return acc <= room() - pad * 2; }); });
          pr.h = Math.min(pr.h, room());
        }
      }
      drawRow(pr);
    });
    y += base * 0.8;
  }
  async function image(b) {
    try {
      var e = await embedAnyImage(doc, b.bytes, b.name || 'image.png', { background: b.opaque ? '#fff' : null });
      var w = b.width || e.width * 0.75, h = b.height || e.height * 0.75;
      if (b.width && !b.height) h = e.height * (b.width / e.width);
      var maxH = H - mT - mB;
      var s = Math.min(1, CW / w, maxH / h); w *= s; h *= s;
      ensure(h + 4);
      var x = mL + (b.align === 'center' ? (CW - w) / 2 : b.align === 'right' ? CW - w : 0);
      page.drawImage(e.img, { x: x, y: H - y - h, width: w, height: h });
      y += h + base * 0.6;
    } catch (err) { para([{ t: '[image could not be shown' + (b.name ? ': ' + b.name : '') + ']', i: true, c: '#777777' }]); }
  }

  newPage();
  var counters = {};
  for (var bi = 0; bi < blocks.length; bi++) {
    var b = blocks[bi];
    if (prog && bi % 40 === 0) { prog(bi / blocks.length, 'Laying out…'); await tick(); }
    switch (b.type) {
      case 'h': {
        var lv = clamp(b.level || 1, 1, 6), hs = base * [2, 1.6, 1.3, 1.15, 1.05, 1][lv - 1];
        var runs = b.runs.map(function (r) { return Object.assign({}, r, { s: r.s && r.s > hs ? r.s : hs, b: true }); });
        if (y + hs * 3 > H - mB && y > mT + 1) newPage();
        para(runs, { size: hs, before: hs * 0.7, after: hs * 0.35, align: b.align });
        break;
      }
      case 'p': para(b.runs, { indent: b.indent, first: b.first, align: b.align, before: b.before, after: b.after != null ? b.after : (b.tight ? 0 : base * 0.55), size: b.size, bar: b.quote, bg: b.bg }); break;
      case 'li': {
        var level = b.level || 0, key = (b.list || 'l') + ':' + level;
        var marker = b.marker;
        if (!marker) { if (b.ordered) { counters[key] = (b.start != null && !counters[key]) ? b.start : (counters[key] || 0) + 1; marker = counters[key] + '.'; } else marker = ['•', '◦', '▪'][level % 3]; }
        if (!F.uni && !isWinAnsi(marker)) marker = '•';
        para(b.runs, { indent: 20 + level * 18, marker: marker, after: base * 0.25, align: b.align });
        break;
      }
      case 'code': {
        var cl = String(b.text).replace(/\s+$/, '').split('\n');
        if (y > mT) y += 4;
        cl.forEach(function (ln, i) { para([{ t: ln || ' ', mono: true, s: base * 0.88 }], { bg: '#f3f3f3', after: 0, indent: 6, rightIndent: 6 }); });
        y += base * 0.7;
        break;
      }
      case 'hr': ensure(12); y += 5; page.drawLine({ start: { x: mL, y: H - y }, end: { x: mL + CW, y: H - y }, thickness: 0.7, color: PL.rgb(0.6, 0.6, 0.6) }); y += 8; break;
      case 'pb': if (y > mT + 1) newPage(); break;
      case 'space': y += b.h || base; if (y > H - mB) newPage(); break;
      case 'table': table(b); break;
      case 'img': await image(b); break;
    }
    if (b.type !== 'li') { Object.keys(counters).forEach(function (k) { if (b.type !== 'p' || !b.inList) delete counters[k]; }); }
  }
  if (opt.pageNumbers || opt.headerText) {
    var nf = F.reg, n = pages.length;
    pages.forEach(function (p, i) {
      if (opt.pageNumbers) { var s = (i + 1) + ' / ' + n, w = nf.widthOfTextAtSize(s, 9); p.drawText(s, { x: (W - w) / 2, y: mB / 2 - 3, size: 9, font: nf, color: PL.rgb(0.4, 0.4, 0.4) }); }
      if (opt.headerText) { var ht = Pdf.clean(opt.headerText, F); p.drawText(ht, { x: mL, y: H - mT / 2, size: 9, font: nf, color: PL.rgb(0.4, 0.4, 0.4) }); }
    });
  }
  if (prog) prog(1, 'Done');
  return doc;
};

/* ---------------- readers ---------------- */
Flow.fromText = function (text, o) {
  o = o || {};
  var lines = String(text).replace(/\r\n?/g, '\n').split('\n'), out = [];
  if (o.mono) {
    lines.forEach(function (ln, i) {
      var t = o.lineNumbers ? pad(i + 1, String(lines.length).length) + '  ' + ln : ln;
      out.push({ type: 'p', runs: [{ t: t || ' ', mono: true }], after: 0, tight: true });
    });
    return out;
  }
  var buf = [];
  function flush() { if (buf.length) out.push({ type: 'p', runs: [{ t: buf.join('\n') }] }); buf = []; }
  lines.forEach(function (ln) { if (!ln.trim()) flush(); else buf.push(ln); });
  flush();
  return out;
};
Flow.fromCsv = function (text, o) {
  o = o || {};
  var rows = Flow.parseCsv(text, o.delimiter);
  return [{ type: 'table', header: o.header === false ? 0 : 1, rows: rows.map(function (r) { return r.map(function (c) { return { runs: [{ t: c }], num: /^-?[\d,.]+%?$/.test(c.trim()) && c.trim() !== '' }; }); }) }];
};
Flow.parseCsv = function (text, delim) {
  text = String(text).replace(/\r\n?/g, '\n');
  if (!delim) { var first = text.split('\n')[0]; var counts = [[',', 0], [';', 0], ['\t', 0], ['|', 0]].map(function (d) { d[1] = first.split(d[0]).length; return d; }); counts.sort(function (a, b) { return b[1] - a[1]; }); delim = counts[0][0]; }
  var rows = [], row = [], cell = '', q = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return c.trim() !== ''; }); });
};

/* Markdown → HTML (CommonMark-ish subset: headings, emphasis, code, lists, quotes, tables, links, images, rules). */
Flow.mdToHtml = function (md) {
  var lines = String(md).replace(/\r\n?/g, '\n').split('\n'), html = '', i = 0;
  function inline(s) {
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = esc(s);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<img alt="$1" src="$2">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<a href="$2">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>')
      .replace(/\*\*\*([^*]+)\*\*\*/g, '<b><i>$1</i></b>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1<i>$2</i>')
      .replace(/~~([^~]+)~~/g, '<s>$1</s>');
    return s.replace(/\u0000(\d+)\u0000/g, function (m, n) { return '<code>' + esc(codes[+n]) + '</code>'; });
  }
  while (i < lines.length) {
    var ln = lines[i], m;
    if (/^\s*```/.test(ln)) { var code = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]); i++; html += '<pre>' + esc(code.join('\n')) + '</pre>'; continue; }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(ln))) { html += '<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>'; i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(ln)) { html += '<hr>'; i++; continue; }
    if (i + 1 < lines.length && /^\s*=+\s*$/.test(lines[i + 1]) && ln.trim()) { html += '<h1>' + inline(ln) + '</h1>'; i += 2; continue; }
    if (i + 1 < lines.length && /^\s*-{2,}\s*$/.test(lines[i + 1]) && ln.trim()) { html += '<h2>' + inline(ln) + '</h2>'; i += 2; continue; }
    if (/^\s*>/.test(ln)) { var q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); html += '<blockquote>' + Flow.mdToHtml(q.join('\n')) + '</blockquote>'; continue; }
    if (/^\s*\|.*\|\s*$/.test(ln) && i + 1 < lines.length && /^\s*\|?\s*:?-+/.test(lines[i + 1])) {
      var cells = function (r) { return r.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return inline(c.trim()); }); };
      html += '<table><tr>' + cells(ln).map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>'; i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) { html += '<tr>' + cells(lines[i]).map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; i++; }
      html += '</table>'; continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(ln)) {
      var stack = [];
      while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && stack.length))) {
        var l2 = lines[i], mm = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l2);
        if (!mm) { html += ' ' + inline(l2.trim()); i++; continue; }
        var depth = Math.floor(mm[1].replace(/\t/g, '    ').length / 2), ord = /\d/.test(mm[2]);
        while (stack.length > depth + 1) html += '</li></' + stack.pop() + '>';
        if (stack.length < depth + 1) { var tag = ord ? 'ol' : 'ul'; html += '<' + tag + (ord ? ' start="' + parseInt(mm[2], 10) + '"' : '') + '>'; stack.push(tag); }
        else html += '</li>';
        var txt = mm[3].replace(/^\[ \]\s/, '☐ ').replace(/^\[x\]\s/i, '☑ ');
        html += '<li>' + inline(txt); i++;
      }
      while (stack.length) html += '</li></' + stack.pop() + '>';
      continue;
    }
    if (!ln.trim()) { i++; continue; }
    var p = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+[.)])\s+|\s*\|)/.test(lines[i])) { p.push(lines[i].replace(/\s{2,}$/, '\n')); i++; }
    html += '<p>' + inline(p.join(' ')).replace(/\n /g, '<br>') + '</p>';
  }
  return html;
};

/* HTML → blocks. resolveImg(src) may return Uint8Array bytes for local images. */
Flow.fromHtml = async function (html, opt) {
  opt = opt || {};
  var dom = typeof html === 'string' ? new DOMParser().parseFromString(html, 'text/html') : html;
  var blocks = [], runs = [], align = null, listStack = [];
  var SKIP = { SCRIPT: 1, STYLE: 1, HEAD: 1, NOSCRIPT: 1, TEMPLATE: 1, IFRAME: 1, OBJECT: 1, BUTTON: 1, SELECT: 1, INPUT: 1, TEXTAREA: 1, CANVAS: 1, VIDEO: 1, AUDIO: 1, svg: 1, SVG: 1, NAV: opt.skipNav ? 1 : 0 };
  var BLOCK = /^(P|DIV|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|ADDRESS|FIGURE|FIGCAPTION|DL|DT|DD|CENTER|FORM|FIELDSET|LEGEND|DETAILS|SUMMARY|BODY|HTML|NAV)$/;
  function flush(extra) {
    if (runs.some(function (r) { return r.t.trim(); })) {
      // trim edges
      while (runs.length && !runs[0].t.trim()) runs.shift();
      if (runs.length) runs[0] = Object.assign({}, runs[0], { t: runs[0].t.replace(/^\s+/, '') });
      if (runs.length) { var L = runs.length - 1; runs[L] = Object.assign({}, runs[L], { t: runs[L].t.replace(/\s+$/, '') }); }
      blocks.push(Object.assign({ type: 'p', runs: runs, align: align }, extra || {}));
    }
    runs = [];
  }
  function styleOf(node, st) {
    var s = Object.assign({}, st), tag = node.tagName;
    if (/^(B|STRONG|TH)$/.test(tag)) s.b = true;
    if (/^(I|EM|CITE|VAR|DFN)$/.test(tag)) s.i = true;
    if (tag === 'U' || tag === 'INS') s.u = true;
    if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') s.strike = true;
    if (/^(CODE|KBD|SAMP|TT)$/.test(tag)) s.mono = true;
    if (tag === 'MARK') s.hl = '#fff3a0';
    if (tag === 'A' && node.getAttribute('href')) s.link = node.getAttribute('href');
    if (tag === 'SMALL') s.scale = (s.scale || 1) * 0.85;
    var css = node.getAttribute && node.getAttribute('style');
    if (css) {
      if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(css)) s.b = true;
      if (/font-style\s*:\s*italic/i.test(css)) s.i = true;
      if (/text-decoration[^;]*underline/i.test(css)) s.u = true;
      var c = /(?:^|;)\s*color\s*:\s*(#[0-9a-f]{3,6}|rgb\([^)]*\))/i.exec(css);
      if (c) s.c = cssColor(c[1]);
    }
    return s;
  }
  function cssColor(v) {
    if (v[0] === '#') return v.length === 4 ? '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3] : v;
    var m = /rgb\(\s*(\d+)\D+(\d+)\D+(\d+)/.exec(v); return m ? '#' + [m[1], m[2], m[3]].map(function (x) { return pad((+x).toString(16), 2); }).join('') : null;
  }
  function textOf(node) { return node.textContent.replace(/\s+/g, ' ').trim(); }
  function alignOf(node) {
    var a = node.getAttribute && (node.getAttribute('align') || ''), css = (node.getAttribute && node.getAttribute('style')) || '';
    var m = /text-align\s*:\s*(left|right|center|justify)/i.exec(css);
    if (m) return m[1].toLowerCase(); if (/^(left|right|center|justify)$/i.test(a)) return a.toLowerCase();
    if (node.tagName === 'CENTER') return 'center';
    return null;
  }
  function inlineRuns(node, st) { // collect runs from inline content only
    var out = [];
    (function walk(n, s) {
      if (n.nodeType === 3) { var t = n.nodeValue.replace(/\s+/g, ' '); if (t) out.push(Object.assign({ t: t }, s)); return; }
      if (n.nodeType !== 1 || SKIP[n.tagName]) return;
      if (n.tagName === 'BR') { out.push(Object.assign({ t: '\n' }, s)); return; }
      var s2 = styleOf(n, s);
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c, s2);
    })(node, st || {});
    return out;
  }
  async function walk(node, st) {
    for (var n = node.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { var t = n.nodeValue.replace(/\s+/g, ' '); if (t) runs.push(Object.assign({ t: t }, st)); continue; }
      if (n.nodeType !== 1) continue;
      var tag = n.tagName.toUpperCase();
      if (SKIP[tag] || SKIP[n.tagName]) continue;
      if (n.getAttribute('hidden') != null || /display\s*:\s*none/i.test(n.getAttribute('style') || '')) continue;
      if (/^H[1-6]$/.test(tag)) { flush(); blocks.push({ type: 'h', level: +tag[1], runs: inlineRuns(n, styleOf(n, st)).map(trimRun), align: alignOf(n) }); continue; }
      if (tag === 'BR') { runs.push({ t: '\n' }); continue; }
      if (tag === 'HR') { flush(); blocks.push({ type: 'hr' }); continue; }
      if (tag === 'PRE') { flush(); blocks.push({ type: 'code', text: n.textContent }); continue; }
      if (tag === 'IMG') {
        var src = n.getAttribute('src') || '', bytes = null;
        if (/^data:image\//i.test(src)) { try { bytes = b64ToBytes(src.split(',')[1]); } catch (e) { } }
        else if (opt.resolveImg) bytes = await opt.resolveImg(src);
        if (bytes) { flush(); var wa = parseFloat(n.getAttribute('width')); blocks.push({ type: 'img', bytes: bytes, name: src.split('/').pop() || 'image.png', width: wa ? wa * 0.75 : null, align: 'center' }); }
        else if (n.getAttribute('alt')) runs.push(Object.assign({ t: '[' + n.getAttribute('alt') + ']', i: true, c: '#777777' }, {}));
        continue;
      }
      if (tag === 'UL' || tag === 'OL') {
        flush(); listStack.push({ ordered: tag === 'OL', start: n.getAttribute('start') ? +n.getAttribute('start') : 1, id: Math.random() });
        await walk(n, st); flush(); listStack.pop(); continue;
      }
      if (tag === 'LI') {
        flush();
        var L = listStack[listStack.length - 1] || { ordered: false, id: 0 };
        var before = blocks.length;
        await walk(n, styleOf(n, st));
        // first paragraph produced by this LI becomes the list item
        var lr = runs; runs = [];
        if (lr.some(function (r) { return r.t.trim(); })) blocks.splice(before, 0, { type: 'li', runs: lr.map(trimRun), level: Math.max(0, listStack.length - 1), ordered: L.ordered, list: String(L.id), start: L.start });
        else if (blocks[before] && blocks[before].type === 'p') blocks[before] = { type: 'li', runs: blocks[before].runs, level: Math.max(0, listStack.length - 1), ordered: L.ordered, list: String(L.id), start: L.start };
        else blocks.splice(before, 0, { type: 'li', runs: [{ t: ' ' }], level: Math.max(0, listStack.length - 1), ordered: L.ordered, list: String(L.id), start: L.start });
        continue;
      }
      if (tag === 'TABLE') {
        flush();
        var rows = [], header = 0;
        $$('tr', n).forEach(function (tr, ri) {
          if (tr.closest('table') !== n) return;
          var cells = [];
          Array.prototype.forEach.call(tr.children, function (td) {
            if (!/^(TD|TH)$/.test(td.tagName)) return;
            var cr = inlineRuns(td, td.tagName === 'TH' ? { b: true } : {}).map(trimRun);
            cells.push({ runs: cr.length ? cr : [{ t: '' }], b: td.tagName === 'TH', align: alignOf(td) });
            var span = +td.getAttribute('colspan') || 1; for (var k = 1; k < span; k++) cells.push({ runs: [{ t: '' }] });
          });
          if (cells.length) { if (ri === header && cells.every(function (c) { return c.b; })) header++; rows.push(cells); }
        });
        if (rows.length) blocks.push({ type: 'table', rows: rows, header: header });
        continue;
      }
      if (tag === 'BLOCKQUOTE') { flush(); var b0 = blocks.length; await walk(n, Object.assign({}, st, { c: '#444444' })); flush(); for (var q = b0; q < blocks.length; q++) if (blocks[q].type === 'p') { blocks[q].quote = true; blocks[q].indent = 18; } continue; }
      if (BLOCK.test(tag)) { flush(); var a0 = align; align = alignOf(n) || align; await walk(n, styleOf(n, st)); flush(tag === 'DD' ? { indent: 24 } : null); align = a0; continue; }
      await walk(n, styleOf(n, st));
    }
  }
  function trimRun(r) { return r; }
  await walk(dom.body || dom.documentElement, {});
  flush();
  return blocks.map(function (b) { if (b.runs) b.runs = b.runs.map(function (r) { if (r.scale) { r = Object.assign({}, r); r.s = (opt.fontSize || 11) * r.scale; } return r; }); return b; });
};

Flow.fromRtf = function (rtf) {
  var out = [], runs = [], st = { b: false, i: false, u: false }, stack = [], i = 0, skipDepth = 0, depth = 0;
  var SKIPGRP = /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|headerl|headerr|footerl|footerr|listtable|listoverridetable|generator|xmlnstbl|rsidtbl|themedata|datastore|latentstyles|pgdsctbl|\*)$/;
  var buf = '';
  function emit() { if (buf) { runs.push(Object.assign({ t: buf }, st)); buf = ''; } }
  function par() { emit(); out.push({ type: 'p', runs: runs.length ? runs : [{ t: '' }] }); runs = []; }
  var uc = 1;
  while (i < rtf.length) {
    var ch = rtf[i];
    if (ch === '{') { emit(); stack.push(Object.assign({}, st)); depth++; i++; continue; }
    if (ch === '}') { emit(); st = stack.pop() || st; if (skipDepth && depth <= skipDepth) skipDepth = 0; depth--; i++; continue; }
    if (ch === '\\') {
      var m = /^\\([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i, i + 40));
      if (m) {
        var w = m[1], arg = m[2];
        i += m[0].length;
        if (skipDepth) continue;
        if (SKIPGRP.test(w)) { skipDepth = depth; continue; }
        emit();
        if (w === 'par' || w === 'sect') par();
        else if (w === 'line') buf += '\n';
        else if (w === 'tab') buf += '\t';
        else if (w === 'b') st.b = arg !== '0';
        else if (w === 'i') st.i = arg !== '0';
        else if (w === 'ul') st.u = arg !== '0';
        else if (w === 'ulnone') st.u = false;
        else if (w === 'plain') st = { b: false, i: false, u: false };
        else if (w === 'u') { var cp = +arg; if (cp < 0) cp += 65536; buf += String.fromCharCode(cp); i += uc; }
        else if (w === 'uc') uc = +arg || 1;
        else if (w === 'page') { par(); out.push({ type: 'pb' }); }
        else if (w === 'emdash') buf += '—'; else if (w === 'endash') buf += '–'; else if (w === 'bullet') buf += '•';
        else if (w === 'lquote') buf += '‘'; else if (w === 'rquote') buf += '’'; else if (w === 'ldblquote') buf += '“'; else if (w === 'rdblquote') buf += '”';
        continue;
      }
      var nx = rtf[i + 1];
      if (nx === "'") { if (!skipDepth) buf += new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(rtf.substr(i + 2, 2), 16)])); i += 4; continue; }
      if (nx === '*') { skipDepth = depth; i += 2; continue; }
      if (!skipDepth && (nx === '\\' || nx === '{' || nx === '}')) buf += nx;
      if (!skipDepth && nx === '~') buf += ' ';
      i += 2; continue;
    }
    if (ch === '\r' || ch === '\n') { i++; continue; }
    if (!skipDepth) buf += ch;
    i++;
  }
  emit(); if (runs.length) par();
  return out;
};

/* Email (.eml) → blocks */
Flow.fromEml = async function (raw) {
  var text = typeof raw === 'string' ? raw : new TextDecoder('latin1').decode(raw);
  function parsePart(t) {
    var idx = t.search(/\r?\n\r?\n/), head = idx < 0 ? t : t.slice(0, idx), body = idx < 0 ? '' : t.slice(idx).replace(/^\r?\n\r?\n/, '');
    var headers = {};
    head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(function (l) { var m = /^([\w-]+):\s*(.*)$/.exec(l); if (m) headers[m[1].toLowerCase()] = m[2]; });
    return { headers: headers, body: body };
  }
  function decodeWords(s) {
    return String(s || '').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, function (m, cs, enc, data) {
      try {
        var bytes = enc.toUpperCase() === 'B' ? b64ToBytes(data) : strBytes(data.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, function (x, h) { return String.fromCharCode(parseInt(h, 16)); }));
        return new TextDecoder(cs).decode(bytes);
      } catch (e) { return data; }
    });
  }
  function decodeBody(part) {
    var enc = (part.headers['content-transfer-encoding'] || '').toLowerCase(), ct = part.headers['content-type'] || 'text/plain';
    var cs = (/charset="?([^";]+)/i.exec(ct) || [])[1] || 'utf-8', bytes;
    if (enc === 'base64') bytes = b64ToBytes(part.body.replace(/\s+/g, ''));
    else if (enc === 'quoted-printable') bytes = strBytes(part.body.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }));
    else bytes = strBytes(part.body);
    try { return new TextDecoder(cs).decode(bytes); } catch (e) { return new TextDecoder('utf-8').decode(bytes); }
  }
  var top = parsePart(text), found = { plain: null, html: null }, images = {};
  (function walk(part) {
    var ct = part.headers['content-type'] || 'text/plain';
    var bm = /boundary="?([^";]+)"?/i.exec(ct);
    if (/multipart\//i.test(ct) && bm) {
      part.body.split('--' + bm[1]).slice(1).forEach(function (chunk) { if (/^--/.test(chunk)) return; walk(parsePart(chunk.replace(/^\r?\n/, ''))); });
      return;
    }
    if (/text\/html/i.test(ct) && !found.html) found.html = decodeBody(part);
    else if (/text\/plain/i.test(ct) && !found.plain) found.plain = decodeBody(part);
    else if (/image\//i.test(ct) && part.headers['content-id']) { images[part.headers['content-id'].replace(/[<>]/g, '')] = b64ToBytes(part.body.replace(/\s+/g, '')); }
  })(top);
  var H = top.headers, rows = [];
  [['From', 'from'], ['To', 'to'], ['Cc', 'cc'], ['Date', 'date'], ['Subject', 'subject']].forEach(function (k) { if (H[k[1]]) rows.push([{ runs: [{ t: k[0], b: true }] }, { runs: [{ t: decodeWords(H[k[1]]) }] }]); });
  var blocks = [{ type: 'h', level: 2, runs: [{ t: decodeWords(H.subject || '(no subject)') }] }, { type: 'table', rows: rows, header: 0, widths: [0.18, 0.82] }, { type: 'hr' }];
  if (found.html) blocks = blocks.concat(await Flow.fromHtml(found.html, { resolveImg: function (src) { var m = /^cid:(.*)$/i.exec(src); return m ? images[m[1]] : null; } }));
  else blocks = blocks.concat(Flow.fromText(found.plain || ''));
  return blocks;
};
