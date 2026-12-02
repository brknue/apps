'use strict';
/* ORGANIZE tools */
function nameOf(entry, suffix, ext) { return safeName(baseName(entry.name) + (suffix || '') + '.' + (ext || 'pdf')); }
CRB.nameOf = nameOf;
async function libs(files, view, from, to) {
  var out = [];
  for (var i = 0; i < files.length; i++) { if (view) view.progress((from || 0) + ((to || 0.5) - (from || 0)) * i / files.length, 'Reading ' + files[i].name); out.push(await Pdf.openLib(files[i])); }
  return out;
}
/* Write a bookmark tree. items: [{title, page (0-based), level (0-based)}] */
CRB.writeOutline = function (doc, items) {
  var ctx = doc.context, N = PL.PDFName, pages = doc.getPages();
  doc.catalog.delete(N.of('Outlines'));
  if (!items.length) return;
  var root = ctx.obj({ Type: 'Outlines' }), rootRef = ctx.register(root);
  var nodes = items.map(function (it) { return { it: it, dict: ctx.obj({}), ref: null, kids: [] }; });
  nodes.forEach(function (n) { n.ref = ctx.register(n.dict); });
  var stack = [{ ref: rootRef, dict: root, kids: [], level: -1 }];
  nodes.forEach(function (n) {
    var lvl = Math.max(0, n.it.level || 0);
    while (stack.length > 1 && stack[stack.length - 1].level >= lvl) stack.pop();
    var parent = stack[stack.length - 1];
    parent.kids.push(n); n.parent = parent; n.level = lvl; stack.push(n);
  });
  (function link(p) {
    p.kids.forEach(function (k, i) {
      var d = k.dict;
      d.set(N.of('Title'), PL.PDFHexString.fromText(String(k.it.title || 'Untitled')));
      d.set(N.of('Parent'), p.ref);
      if (i > 0) d.set(N.of('Prev'), p.kids[i - 1].ref);
      if (i < p.kids.length - 1) d.set(N.of('Next'), p.kids[i + 1].ref);
      var pg = pages[clamp(k.it.page || 0, 0, pages.length - 1)];
      if (pg) d.set(N.of('Dest'), ctx.obj([pg.ref, 'XYZ', null, null, null]));
      link(k);
    });
    if (p.kids.length) { p.dict.set(N.of('First'), p.kids[0].ref); p.dict.set(N.of('Last'), p.kids[p.kids.length - 1].ref); }
    function count(n) { return n.kids.reduce(function (a, k) { return a + 1 + (k.open ? count(k) : 0); }, 0); }
    if (p.kids.length) p.dict.set(N.of('Count'), PL.PDFNumber.of(p === stack[0] || p.level === -1 ? p.kids.length : -p.kids.length));
  })(stack[0]);
  root.set(N.of('Count'), PL.PDFNumber.of(nodes.length));
  doc.catalog.set(N.of('Outlines'), rootRef);
};
/* Read bookmarks with pdf.js: [{title, page, level}] */
CRB.readOutline = async function (entry) {
  var d = await Pdf.openJs(entry), ol = await d.getOutline(), out = [];
  async function pageOf(dest) {
    try { if (typeof dest === 'string') dest = await d.getDestination(dest); if (!dest || !dest[0]) return null; return typeof dest[0] === 'number' ? dest[0] : await d.getPageIndex(dest[0]); } catch (e) { return null; }
  }
  async function walk(items, level) { for (var it of items || []) { var p = await pageOf(it.dest); out.push({ title: it.title, page: p, level: level }); await walk(it.items, level + 1); } }
  await walk(ol, 0);
  return out;
};

T({ id: 'merge', cat: 'organize', name: 'Merge PDF', desc: 'Combine several PDFs into one file, in the order you choose.', kw: 'combine join append concatenate together', multiple: true, min: 2, action: 'Merge PDFs',
  opts: [{ k: 'bm', type: 'check', label: 'Add a bookmark for each file', def: true }, { k: 'keepBm', type: 'check', label: 'Keep existing bookmarks', def: true }, { k: 'even', type: 'check', label: 'Pad files to an even page count (for double-sided printing)', def: false }],
  run: async function (files, o, v) {
    var out = await Pdf.newDoc(), marks = [], at = 0;
    for (var i = 0; i < files.length; i++) {
      v.progress(i / files.length, 'Adding ' + files[i].name);
      var src = await Pdf.openLib(files[i]);
      if (i === 0) Pdf.copyInfo(src, out);
      var n = src.getPageCount();
      await Pdf.copyAll(out, src);
      if (o.bm) marks.push({ title: baseName(files[i].name), page: at, level: 0 });
      if (o.keepBm) { try { (await CRB.readOutline(files[i])).forEach(function (b) { if (b.page != null) marks.push({ title: b.title, page: at + b.page, level: b.level + (o.bm ? 1 : 0) }); }); } catch (e) { } }
      at += n;
      if (o.even && n % 2 && i < files.length - 1) { var last = out.getPage(out.getPageCount() - 1).getSize(); out.addPage([last.width, last.height]); at++; }
    }
    if (marks.length) { CRB.writeOutline(out, marks); out.catalog.set(PL.PDFName.of('PageMode'), PL.PDFName.of('UseOutlines')); }
    v.progress(0.95, 'Saving');
    return [await UI.pdfOut(out, baseName(files[0].name) + '_merged.pdf')];
  } });

async function splitGroups(entry, groups, v, namer) {
  var src = await Pdf.openLib(entry), out = [];
  for (var i = 0; i < groups.length; i++) {
    v.progress(i / groups.length, 'Creating file ' + (i + 1) + ' of ' + groups.length);
    var d = await Pdf.newDoc(src); await Pdf.copyAll(d, src, groups[i]);
    out.push(await UI.pdfOut(d, namer(groups[i], i)));
    await tick();
  }
  return out;
}
function rangeLabel(g) { if (g.length === 1) return 'p' + (g[0] + 1); var contiguous = g.every(function (x, i) { return i === 0 || x === g[i - 1] + 1; }); return contiguous ? 'p' + (g[0] + 1) + '-' + (g[g.length - 1] + 1) : 'part'; }
T({ id: 'split', cat: 'organize', name: 'Split PDF', desc: 'Split a PDF into several files by page ranges you type.', kw: 'separate divide cut ranges break apart', action: 'Split PDF',
  opts: [{ k: 'ranges', type: 'text', label: 'Page ranges (one file per range)', def: '', placeholder: 'e.g. 1-3, 4-10, 11-last', help: function (o, f) { var n = f[0] && f[0].pages; return 'Separate ranges with commas — each range becomes its own PDF.' + (n ? ' This document has ' + n + ' pages.' : ''); } }],
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f);
    var groups = parseGroups(o.ranges || ('1-' + d.numPages), d.numPages);
    return { files: await splitGroups(f, groups, v, function (g, i) { return nameOf(f, '_' + (i + 1) + '_' + rangeLabel(g)); }), zipName: baseName(f.name) + '_split' };
  } });
T({ id: 'split-every', cat: 'organize', name: 'Split every N pages', desc: 'Cut a PDF into equal parts of N pages each.', kw: 'chunks equal parts fixed split', action: 'Split',
  opts: [{ k: 'n', type: 'number', label: 'Pages per file', def: 2, min: 1, max: 9999 }],
  run: async function (files, o, v) {
    var f = files[0], total = (await Pdf.openJs(f)).numPages, n = Math.max(1, Math.floor(+o.n || 1)), groups = [];
    for (var i = 0; i < total; i += n) groups.push(range(i, Math.min(total, i + n)));
    return { files: await splitGroups(f, groups, v, function (g, i) { return nameOf(f, '_' + (i + 1) + '_' + rangeLabel(g)); }), zipName: baseName(f.name) + '_split' };
  } });
T({ id: 'split-all', cat: 'organize', name: 'Split into single pages', desc: 'Save every page (or the pages you pick) as its own PDF.', kw: 'burst each page separate explode', action: 'Split pages',
  opts: [{ k: 'pages', type: 'pages', label: 'Pages', def: '' }],
  run: async function (files, o, v) {
    var f = files[0], total = (await Pdf.openJs(f)).numPages, idx = parsePages(o.pages, total, { unique: true });
    return { files: await splitGroups(f, idx.map(function (i) { return [i]; }), v, function (g) { return nameOf(f, '_page' + pad(g[0] + 1, String(total).length)); }), zipName: baseName(f.name) + '_pages' };
  } });
T({ id: 'split-size', cat: 'organize', name: 'Split by file size', desc: 'Split a big PDF into parts that each stay under a size limit (e.g. for email).', kw: 'mb limit email attachment size max', action: 'Split by size',
  opts: [{ k: 'mb', type: 'number', label: 'Maximum size per file (MB)', def: 10, min: 0.1, step: 0.1 }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), total = src.getPageCount(), limit = Math.max(0.05, +o.mb || 10) * 1048576;
    var out = [], start = 0, part = 1;
    async function sizeOf(a, b) { var d = await Pdf.newDoc(src); await Pdf.copyAll(d, src, range(a, b)); var bytes = await Pdf.save(d); return { bytes: bytes, size: bytes.length }; }
    while (start < total) {
      v.progress(start / total, 'Measuring part ' + part);
      // grow exponentially then binary-search the largest end that fits
      var lo = start + 1, hi = start + 1, best = null, r = await sizeOf(start, lo);
      if (r.size > limit) { best = { end: lo, bytes: r.bytes, over: true }; }
      else {
        best = { end: lo, bytes: r.bytes };
        var step = 1;
        while (hi < total) { var cand = Math.min(total, hi + step); var rc = await sizeOf(start, cand); if (rc.size <= limit) { best = { end: cand, bytes: rc.bytes }; hi = cand; step *= 2; } else { var a = hi, b = cand; while (b - a > 1) { var m = (a + b) >> 1; var rm = await sizeOf(start, m); if (rm.size <= limit) { a = m; best = { end: m, bytes: rm.bytes }; } else b = m; } break; } }
      }
      out.push(outFile(nameOf(f, '_part' + part + '_p' + (start + 1) + '-' + best.end), best.bytes));
      start = best.end; part++;
    }
    var over = out.filter(function (x) { return x.size > limit; }).length;
    return { files: out, zipName: baseName(f.name) + '_parts', note: over ? over + ' part(s) are a single page that is already bigger than the limit; try Compress PDF first.' : 'Every part is under ' + (+o.mb) + ' MB.' };
  } });
T({ id: 'split-bookmarks', cat: 'organize', name: 'Split by bookmarks', desc: 'Make one PDF per chapter using the document’s bookmarks.', kw: 'chapters outline sections toc table of contents', action: 'Split by bookmarks',
  opts: [{ k: 'level', type: 'seg', label: 'Bookmark level', def: 0, options: [[0, 'Top level'], [1, 'Second level'], [2, 'Third level']] }],
  run: async function (files, o, v) {
    var f = files[0], total = (await Pdf.openJs(f)).numPages;
    var marks = (await CRB.readOutline(f)).filter(function (b) { return b.level <= (+o.level) && b.page != null; });
    if (!marks.length) throw new Error('This PDF has no bookmarks' + (+o.level ? ' at that level' : '') + '. Use “Split PDF” with page ranges instead.');
    marks.sort(function (a, b) { return a.page - b.page; });
    var starts = []; marks.forEach(function (m) { if (!starts.length || starts[starts.length - 1].page !== m.page) starts.push(m); });
    var groups = [], names = [];
    if (starts[0].page > 0) { groups.push(range(0, starts[0].page)); names.push('Front matter'); }
    starts.forEach(function (s, i) { var end = i + 1 < starts.length ? starts[i + 1].page : total; groups.push(range(s.page, end)); names.push(s.title); });
    return { files: await splitGroups(f, groups, v, function (g, i) { return safeName(pad(i + 1, 2) + ' ' + names[i].slice(0, 80)) + '.pdf'; }), zipName: baseName(f.name) + '_chapters' };
  } });
T({ id: 'extract', cat: 'organize', name: 'Extract pages', desc: 'Pull out the pages you need into a new PDF.', kw: 'select pick keep subset copy pages', action: 'Extract pages',
  opts: [{ k: 'pages', type: 'pages', label: 'Pages to extract', def: '', placeholder: 'e.g. 1, 3-5, 9' }, { k: 'separate', type: 'check', label: 'Save each page as a separate file', def: false }],
  run: async function (files, o, v) {
    var f = files[0], total = (await Pdf.openJs(f)).numPages;
    if (!String(o.pages || '').trim()) throw new Error('Type the pages to extract, for example 1, 3-5.');
    var idx = parsePages(o.pages, total);
    if (o.separate) return { files: await splitGroups(f, idx.map(function (i) { return [i]; }), v, function (g) { return nameOf(f, '_page' + (g[0] + 1)); }) };
    return await splitGroups(f, [idx], v, function () { return nameOf(f, '_extract'); });
  } });
T({ id: 'remove', cat: 'organize', name: 'Remove pages', desc: 'Delete the pages you don’t want. Everything else stays untouched.', kw: 'delete pages drop erase', action: 'Remove pages',
  opts: [{ k: 'pages', type: 'pages', label: 'Pages to remove', def: '', placeholder: 'e.g. 2, 5-7' }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), total = doc.getPageCount();
    if (!String(o.pages || '').trim()) throw new Error('Type the pages to remove, for example 2, 5-7.');
    var idx = parsePages(o.pages, total, { unique: true, sorted: true });
    if (idx.length >= total) throw new Error('That would remove every page. A PDF needs at least one page.');
    for (var i = idx.length - 1; i >= 0; i--) doc.removePage(idx[i]);
    await Pdf.gc(doc);
    return { files: [await UI.pdfOut(doc, nameOf(f, '_removed'))], note: 'Removed ' + idx.length + ' page' + (idx.length > 1 ? 's' : '') + '; ' + (total - idx.length) + ' left.' };
  } });

/* ---- Organize (visual) ---- */
T({ id: 'organize', cat: 'organize', name: 'Organize PDF', desc: 'See all pages, then drag to reorder, rotate, delete, duplicate or add blank pages.', kw: 'sort reorder arrange rearrange move visual thumbnails', multiple: true,
  ui: function (view) {
    var items = [], grid = el('div', { class: 'thumbs' }), sel = {};
    var bar = el('div', { class: 'run' },
      el('button', { class: 'btn', type: 'button', onclick: function () { rotSel(90); } }, '↻ Rotate selected'),
      el('button', { class: 'btn', type: 'button', onclick: function () { delSel(); } }, '🗑 Delete selected'),
      el('button', { class: 'btn', type: 'button', onclick: function () { items.reverse(); draw(); } }, '⇅ Reverse all'),
      el('button', { class: 'btn', type: 'button', onclick: function () { items.push({ blank: true, rot: 0, key: Math.random() }); draw(); } }, '+ Blank page'),
      el('button', { class: 'btn', type: 'button', onclick: function () { sel = {}; items.forEach(function (it) { sel[it.key] = true; }); draw(); } }, 'Select all'));
    var save = el('button', { class: 'btn pri big', type: 'button', onclick: run }, 'Save PDF');
    view.body.append(el('p', { class: 'small mut', style: { marginTop: '12px' } }, 'Tip: drag a page to move it. Tap a page to select it. Add more PDFs to mix their pages.'), bar, grid, el('div', { class: 'run' }, save));
    var origAdd = view.addFiles;
    view.tool.onFiles = async function () {
      var known = {}; items.forEach(function (it) { if (it.f) known[it.f.id] = true; });
      for (var f of view.fileList()) {
        if (known[f.id]) continue;
        var d = await Pdf.openJs(f);
        for (var i = 0; i < d.numPages; i++) items.push({ f: f, i: i, rot: 0, key: f.id + ':' + i + ':' + Math.random() });
      }
      var ids = {}; view.fileList().forEach(function (f) { ids[f.id] = 1; });
      items = items.filter(function (it) { return it.blank || ids[it.f.id]; });
      draw();
    };
    function rotSel(a) { var any = false; items.forEach(function (it) { if (sel[it.key]) { it.rot = (it.rot + a) % 360; any = true; } }); if (!any) UI.toast('Select pages first (tap them).'); draw(); }
    function delSel() { var n = items.length; items = items.filter(function (it) { return !sel[it.key]; }); if (n === items.length) UI.toast('Select pages first (tap them).'); sel = {}; draw(); }
    var thumbCache = {};
    function draw() {
      grid.innerHTML = '';
      items.forEach(function (it, idx) {
        var pv = el('div', { class: 'pv' });
        var card = el('div', { class: 'pg' + (sel[it.key] ? ' sel' : '') + (it.blank ? ' blank' : ''), 'data-k': it.key, tabindex: '0', role: 'button', 'aria-label': 'Page ' + (idx + 1) + (sel[it.key] ? ', selected' : '') },
          pv, el('div', { class: 'lb' }, (idx + 1) + (it.blank ? ' · blank' : (view.fileList().length > 1 ? ' · ' + it.f.name : ''))),
          el('div', { class: 'pa' },
            el('button', { type: 'button', title: 'Rotate', 'aria-label': 'Rotate page ' + (idx + 1), onpointerdown: stop, onclick: function (e) { e.stopPropagation(); it.rot = (it.rot + 90) % 360; draw(); } }, '↻'),
            el('button', { type: 'button', title: 'Duplicate', 'aria-label': 'Duplicate page ' + (idx + 1), onpointerdown: stop, onclick: function (e) { e.stopPropagation(); items.splice(idx + 1, 0, Object.assign({}, it, { key: Math.random() })); draw(); } }, '⧉'),
            el('button', { type: 'button', title: 'Delete', 'aria-label': 'Delete page ' + (idx + 1), onpointerdown: stop, onclick: function (e) { e.stopPropagation(); items.splice(idx, 1); draw(); } }, '✕')));
        if (it.blank) pv.appendChild(el('div', { style: { transform: 'rotate(' + it.rot + 'deg)' } }));
        else {
          var ck = it.f.id + ':' + it.i;
          var show = function (img) { var c = img.cloneNode ? img : img; var im = el('img', { src: c, alt: '', draggable: 'false' }); im.style.transform = 'rotate(' + it.rot + 'deg)'; if (it.rot % 180) { im.style.maxWidth = '110px'; im.style.maxHeight = '110px'; } pv.innerHTML = ''; pv.appendChild(im); };
          if (thumbCache[ck]) show(thumbCache[ck]);
          else { pv.textContent = '…'; Pdf.thumb(it.f, it.i, 120, 150).then(function (c) { thumbCache[ck] = c.toDataURL('image/jpeg', 0.8); freeCanvas(c); show(thumbCache[ck]); }).catch(function () { pv.textContent = '?'; }); }
        }
        card.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(it); } if (e.key === 'Delete') { items.splice(idx, 1); draw(); } });
        dragCard(card, it);
        grid.appendChild(card);
      });
      save.disabled = !items.length;
    }
    function stop(e) { e.stopPropagation(); }
    function toggle(it) { if (sel[it.key]) delete sel[it.key]; else sel[it.key] = true; draw(); }
    function dragCard(card, it) {
      card.addEventListener('pointerdown', function (e) {
        if (e.button > 0) return;
        var sx = e.clientX, sy = e.clientY, dragging = false, ghost = null, target = -1, from = items.indexOf(it), timer = null, isTouch = e.pointerType === 'touch';
        var startDrag = function () {
          dragging = true; card.classList.add('drag');
          var r = card.getBoundingClientRect();
          ghost = card.cloneNode(true); ghost.classList.add('ghost'); ghost.style.width = r.width + 'px'; document.body.appendChild(ghost);
          move(lastE);
        };
        var lastE = e;
        if (isTouch) timer = setTimeout(startDrag, 280); // long-press to drag on touch, so the page can still scroll
        function move(ev) {
          ghost.style.left = (ev.clientX - ghost.offsetWidth / 2) + 'px'; ghost.style.top = (ev.clientY - 40) + 'px';
          var over = document.elementFromPoint(ev.clientX, ev.clientY), pg = over && over.closest('.pg');
          $$('.pg', grid).forEach(function (x) { x.style.outline = ''; });
          if (pg && pg.parentNode === grid) { target = $$('.pg', grid).indexOf(pg); pg.style.outline = '2px solid var(--fg)'; }
          if (ev.clientY < 60) window.scrollBy(0, -12); else if (ev.clientY > innerHeight - 60) window.scrollBy(0, 12);
        }
        function mv(ev) {
          lastE = ev;
          if (!dragging) { if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 8) { if (isTouch) { clearTimeout(timer); cleanup(); return; } startDrag(); } return; }
          ev.preventDefault(); move(ev);
        }
        function up() {
          clearTimeout(timer); cleanup();
          if (dragging) { ghost.remove(); card.classList.remove('drag'); if (target >= 0 && target !== from) { items.splice(from, 1); items.splice(target, 0, it); } draw(); }
          else if (Math.abs(lastE.clientX - sx) + Math.abs(lastE.clientY - sy) < 8) toggle(it);
        }
        function cleanup() { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); }
        document.addEventListener('pointermove', mv, { passive: false }); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      });
    }
    async function run() {
      if (!items.length) return;
      view.out.innerHTML = ''; save.disabled = true;
      try {
        var out = await Pdf.newDoc(), cache = {}, first = items.find(function (x) { return !x.blank; });
        for (var k = 0; k < items.length; k++) {
          var it = items[k]; view.progress(k / items.length, 'Building page ' + (k + 1));
          if (it.blank) {
            var ref = items.slice(0, k).reverse().find(function (x) { return !x.blank; }) || first, sz = [595.28, 841.89];
            if (ref) { var rp = (cache[ref.f.id] || (cache[ref.f.id] = await Pdf.openLib(ref.f))).getPage(ref.i); sz = Pdf.viewSize(rp); }
            var bp = out.addPage(sz); if (it.rot) bp.setRotation(PL.degrees(it.rot));
            continue;
          }
          var src = cache[it.f.id] || (cache[it.f.id] = await Pdf.openLib(it.f));
          if (k === 0) Pdf.copyInfo(src, out);
          var p = (await out.copyPages(src, [it.i]))[0];
          out.addPage(p);
          if (it.rot) p.setRotation(PL.degrees((Pdf.rot(p) + it.rot) % 360));
        }
        view.done();
        var f0 = view.fileList()[0];
        view.showResults([await UI.pdfOut(out, nameOf(f0, '_organized'))]);
      } catch (e) { view.done(); UI.showError(view.out, e); }
      save.disabled = false;
    }
    draw();
  } });

T({ id: 'rotate', cat: 'organize', name: 'Rotate PDF', desc: 'Turn pages 90°, 180° or 270° — all pages or only the ones you choose.', kw: 'turn orientation landscape portrait sideways upside', multiple: true, action: 'Rotate',
  opts: [{ k: 'angle', type: 'seg', label: 'Rotate', def: 90, options: [[90, '↻ 90° right'], [180, '180°'], [270, '↺ 90° left']] },
    { k: 'which', type: 'seg', label: 'Pages', def: 'all', options: [['all', 'All'], ['odd', 'Odd'], ['even', 'Even'], ['landscape', 'Landscape only'], ['portrait', 'Portrait only'], ['custom', 'Custom']] },
    { k: 'pages', type: 'pages', label: 'Custom pages', def: '', show: function (o) { return o.which === 'custom'; } }],
  run: async function (files, o, v) {
    var out = [];
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi], doc = await Pdf.openLib(f), pages = doc.getPages(), n = pages.length;
      v.progress(fi / files.length, 'Rotating ' + f.name);
      var idx = o.which === 'custom' ? parsePages(o.pages, n, { unique: true }) : o.which === 'odd' ? parsePages('odd', n) : o.which === 'even' ? (n > 1 ? parsePages('even', n) : []) : range(0, n);
      if (o.which === 'landscape' || o.which === 'portrait') idx = idx.filter(function (i) { var s = Pdf.viewSize(pages[i]); return o.which === 'landscape' ? s[0] > s[1] : s[1] >= s[0]; });
      idx.forEach(function (i) { pages[i].setRotation(PL.degrees((Pdf.rot(pages[i]) + (+o.angle)) % 360)); });
      out.push(await UI.pdfOut(doc, nameOf(f, '_rotated')));
    }
    return out;
  } });
T({ id: 'reverse', cat: 'organize', name: 'Reverse page order', desc: 'Flip the order of pages so the last page comes first.', kw: 'backwards invert order flip sequence', multiple: true, action: 'Reverse',
  run: async function (files, o, v) {
    var out = [];
    for (var f of files) { var src = await Pdf.openLib(f), d = await Pdf.newDoc(src); await Pdf.copyAll(d, src, src.getPageIndices().reverse()); out.push(await UI.pdfOut(d, nameOf(f, '_reversed'))); }
    return out;
  } });
T({ id: 'duplicate', cat: 'organize', name: 'Duplicate pages', desc: 'Make copies of pages — right after each page or at the end.', kw: 'copy repeat clone pages twice', action: 'Duplicate',
  opts: [{ k: 'pages', type: 'pages', label: 'Pages to duplicate', def: '' }, { k: 'copies', type: 'number', label: 'Extra copies', def: 1, min: 1, max: 50 },
    { k: 'where', type: 'seg', label: 'Place copies', def: 'after', options: [['after', 'Right after each page'], ['end', 'At the end']] }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), n = src.getPageCount(), idx = setOf(parsePages(o.pages, n, { unique: true })), c = clamp(Math.floor(+o.copies || 1), 1, 50), order = [], tail = [];
    for (var i = 0; i < n; i++) { order.push(i); if (idx[i]) for (var k = 0; k < c; k++) (o.where === 'after' ? order : tail).push(i); }
    var d = await Pdf.newDoc(src); await Pdf.copyAll(d, src, order.concat(tail));
    return [await UI.pdfOut(d, nameOf(f, '_duplicated'))];
  } });
T({ id: 'insert-blank', cat: 'organize', name: 'Insert blank pages', desc: 'Add empty pages at the start, the end, after a page, or after every page.', kw: 'add empty page white page notes', action: 'Insert pages',
  opts: [{ k: 'where', type: 'select', label: 'Where', def: 'end', options: [['start', 'At the beginning'], ['end', 'At the end'], ['after', 'After page…'], ['before', 'Before page…'], ['every', 'After every page'], ['everyN', 'After every N pages']] },
    { k: 'page', type: 'number', label: 'Page number', def: 1, min: 1, show: function (o) { return o.where === 'after' || o.where === 'before'; } },
    { k: 'every', type: 'number', label: 'N', def: 2, min: 1, show: function (o) { return o.where === 'everyN'; } },
    { k: 'count', type: 'number', label: 'How many blank pages each time', def: 1, min: 1, max: 100 },
    { k: 'size', type: 'select', label: 'Page size', def: 'same', options: pageSizeOptions([['same', 'Same as neighbouring page']]) }],
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), n = doc.getPageCount(), cnt = clamp(Math.floor(+o.count || 1), 1, 100), positions = [];
    if (o.where === 'start') positions = [0]; else if (o.where === 'end') positions = [n];
    else if (o.where === 'after' || o.where === 'before') { var p = Math.floor(+o.page || 1); if (p < 1 || p > n) throw new Error('Page ' + p + ' does not exist (1–' + n + ').'); positions = [o.where === 'after' ? p : p - 1]; }
    else if (o.where === 'every') positions = range(1, n + 1);
    else { var e = Math.max(1, Math.floor(+o.every || 1)); for (var k = e; k <= n; k += e) positions.push(k); }
    positions.sort(function (a, b) { return b - a; }).forEach(function (pos) {
      var ref = doc.getPage(clamp(pos - 1, 0, n - 1)), sz = o.size === 'same' ? Pdf.viewSize(ref) : PAGE_SIZES[o.size];
      for (var c = 0; c < cnt; c++) doc.insertPage(pos, sz);
    });
    return { files: [await UI.pdfOut(doc, nameOf(f, '_blank_added'))], note: 'Added ' + positions.length * cnt + ' blank page(s).' };
  } });
T({ id: 'insert-pdf', cat: 'organize', name: 'Insert PDF into PDF', desc: 'Put the pages of another PDF at any position inside your document.', kw: 'add pages from another file combine insert', action: 'Insert',
  opts: [{ k: 'other', type: 'file', label: 'PDF to insert', accept: PDF_ACCEPT }, { k: 'after', type: 'number', label: 'Insert after page (0 = at the very beginning)', def: 0, min: 0 },
    { k: 'pages', type: 'text', label: 'Pages of the inserted PDF (empty = all)', def: '', placeholder: 'e.g. 1-3' }],
  run: async function (files, o, v) {
    if (!o.other) throw new Error('Choose the PDF to insert.');
    var f = files[0], doc = await Pdf.openLib(f), n = doc.getPageCount(), after = Math.floor(+o.after || 0);
    if (after < 0 || after > n) throw new Error('Choose a position between 0 and ' + n + '.');
    var ins = await Pdf.openLib({ name: o.other.name, bytes: o.other.bytes });
    var idx = parsePages(o.pages, ins.getPageCount());
    var copied = await doc.copyPages(ins, idx);
    copied.forEach(function (p, i) { doc.insertPage(after + i, p); });
    return [await UI.pdfOut(doc, nameOf(f, '_inserted'))];
  } });
async function blankScores(entry, v) {
  var d = await Pdf.openJs(entry), out = [];
  for (var i = 1; i <= d.numPages; i++) {
    var p = await d.getPage(i), vp = p.getViewport({ scale: 1 }), s = 420 / Math.max(vp.width, vp.height);
    var c = await Pdf.render(p, s), g = c.getContext('2d'), data = g.getImageData(0, 0, c.width, c.height).data, ink = 0, mx = Math.floor(c.width * 0.03), my = Math.floor(c.height * 0.03);
    for (var y = my; y < c.height - my; y++) for (var x = mx; x < c.width - mx; x++) { var k = (y * c.width + x) * 4; if (data[k] + data[k + 1] + data[k + 2] < 690) ink++; }
    out.push(ink / ((c.width - 2 * mx) * (c.height - 2 * my)));
    freeCanvas(c); p.cleanup();
    if (v) v.progress(i / d.numPages * 0.8, 'Checking page ' + i + ' of ' + d.numPages);
  }
  return out;
}
T({ id: 'remove-blank', cat: 'organize', name: 'Remove blank pages', desc: 'Find and delete empty pages automatically — great for scanned documents.', kw: 'empty white pages scan cleanup detect', action: 'Remove blank pages',
  opts: [{ k: 'sens', type: 'range', label: 'Sensitivity', def: 3, min: 1, max: 10, fmt: function (v) { return v <= 2 ? 'only truly empty' : v >= 8 ? 'also nearly empty' : 'normal'; }, help: 'Higher = pages with a little noise or a page number also count as blank.' }],
  run: async function (files, o, v) {
    var f = files[0], sc = await blankScores(f, v), thr = 0.00005 * Math.pow(2, +o.sens - 1);
    var blank = []; sc.forEach(function (s, i) { if (s <= thr) blank.push(i); });
    if (!blank.length) return { note: 'No blank pages found.', files: [] , title: 'Nothing to remove' };
    if (blank.length === sc.length) throw new Error('Every page looks blank at this sensitivity. Lower the sensitivity.');
    var doc = await Pdf.openLib(f);
    for (var i = blank.length - 1; i >= 0; i--) doc.removePage(blank[i]);
    await Pdf.gc(doc);
    return { files: [await UI.pdfOut(doc, nameOf(f, '_no_blanks'))], note: 'Removed ' + blank.length + ' blank page(s): ' + blank.map(function (i) { return i + 1; }).join(', ') + '.' };
  } });
T({ id: 'alternate', cat: 'organize', name: 'Alternate & mix pages', desc: 'Interleave two PDFs page by page — e.g. scanned fronts and backs.', kw: 'interleave collate duplex scan front back odd even combine shuffle', multiple: true, min: 2, action: 'Mix pages',
  opts: [{ k: 'revB', type: 'check', label: 'Reverse the second file (backs scanned in reverse order)', def: true }, { k: 'info', type: 'info', text: 'Pages are taken alternately: 1st of file A, 1st of file B, 2nd of A, … Extra pages of the longer file go at the end.' }],
  run: async function (files, o, v) {
    if (files.length !== 2) throw new Error('Add exactly two PDFs: the fronts first, then the backs.');
    var a = await Pdf.openLib(files[0]), b = await Pdf.openLib(files[1]), d = await Pdf.newDoc(a);
    var ia = a.getPageIndices(), ib = b.getPageIndices(); if (o.revB) ib.reverse();
    var pa = await d.copyPages(a, ia), pb = await d.copyPages(b, ib);
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) { if (pa[i]) d.addPage(pa[i]); if (pb[i]) d.addPage(pb[i]); }
    return [await UI.pdfOut(d, nameOf(files[0], '_mixed'))];
  } });
T({ id: 'odd-even', cat: 'organize', name: 'Extract odd or even pages', desc: 'Keep only the odd pages or only the even pages.', kw: 'odd even alternate pages print duplex', action: 'Extract',
  opts: [{ k: 'which', type: 'seg', label: 'Keep', def: 'odd', options: [['odd', 'Odd pages (1, 3, 5…)'], ['even', 'Even pages (2, 4, 6…)']] }],
  run: async function (files, o, v) {
    var f = files[0], n = (await Pdf.openJs(f)).numPages;
    if (o.which === 'even' && n < 2) throw new Error('This PDF has only one page, so there are no even pages.');
    return splitGroups(f, [parsePages(o.which, n)], v, function () { return nameOf(f, '_' + o.which); });
  } });
T({ id: 'move', cat: 'organize', name: 'Move pages', desc: 'Move one or more pages to a new position.', kw: 'reorder relocate shift pages position', action: 'Move pages',
  opts: [{ k: 'pages', type: 'pages', label: 'Pages to move', def: '', placeholder: 'e.g. 5 or 5-7' }, { k: 'to', type: 'number', label: 'Put them before page (0 = at the end)', def: 1, min: 0 }],
  run: async function (files, o, v) {
    var f = files[0], src = await Pdf.openLib(f), n = src.getPageCount();
    if (!String(o.pages || '').trim()) throw new Error('Type the pages to move.');
    var mv = parsePages(o.pages, n, { unique: true }), ms = setOf(mv), to = Math.floor(+o.to || 0);
    if (to < 0 || to > n) throw new Error('Choose a target between 0 and ' + n + '.');
    var rest = range(0, n).filter(function (i) { return !ms[i]; }), pos = to === 0 ? rest.length : rest.filter(function (i) { return i < to - 1; }).length;
    if (to > 0 && ms[to - 1]) pos = rest.filter(function (i) { return i < to - 1; }).length;
    var order = rest.slice(0, pos).concat(mv, rest.slice(pos));
    var d = await Pdf.newDoc(src); await Pdf.copyAll(d, src, order);
    return [await UI.pdfOut(d, nameOf(f, '_moved'))];
  } });
T({ id: 'remove-duplicates', cat: 'organize', name: 'Remove duplicate pages', desc: 'Find pages that appear more than once and keep only the first copy.', kw: 'duplicates repeated same identical pages dedupe', action: 'Find & remove duplicates',
  run: async function (files, o, v) {
    var f = files[0], d = await Pdf.openJs(f), sigs = [], dup = [];
    for (var i = 1; i <= d.numPages; i++) {
      var p = await d.getPage(i), vp = p.getViewport({ scale: 1 }), tc = await p.getTextContent();
      var text = tc.items.map(function (x) { return x.str; }).join('').replace(/\s+/g, '');
      var c = await Pdf.render(p, 48 / Math.max(vp.width, vp.height) * 2), dd = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, px = [];
      for (var k = 0; k < dd.length; k += 4) px.push((dd[k] + dd[k + 1] + dd[k + 2]) / 3);
      var sig = { text: text, px: px, w: c.width, h: c.height };
      var match = sigs.findIndex(function (s) { if (s.w !== sig.w || s.h !== sig.h || s.text !== sig.text) return false; var diff = 0; for (var q = 0; q < px.length; q++) diff += Math.abs(px[q] - s.px[q]); return diff / px.length < 2.5; });
      if (match >= 0) dup.push(i - 1); else sigs.push(sig);
      freeCanvas(c); p.cleanup(); v.progress(i / d.numPages * 0.9, 'Comparing page ' + i);
    }
    if (!dup.length) return { title: 'No duplicates', note: 'Every page is unique.', files: [] };
    var doc = await Pdf.openLib(f);
    for (var j = dup.length - 1; j >= 0; j--) doc.removePage(dup[j]);
    await Pdf.gc(doc);
    return { files: [await UI.pdfOut(doc, nameOf(f, '_deduped'))], note: 'Removed ' + dup.length + ' duplicate page(s): ' + dup.map(function (x) { return x + 1; }).join(', ') + '.' };
  } });
