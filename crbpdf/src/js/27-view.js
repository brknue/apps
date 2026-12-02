'use strict';
/* VIEW & ANALYZE tools */
function hlRects(items, re) {
  var out = [];
  items.forEach(function (it) {
    re.lastIndex = 0; var m;
    while ((m = re.exec(it.str))) { if (!m[0].length) { re.lastIndex++; continue; } out.push(Pdf.subRect(it, m.index, m[0].length)); }
  });
  return out;
}
function makeRe(q, o) { var s = o.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (o.whole) s = '\\b' + s + '\\b'; return new RegExp(s, o.cs ? 'g' : 'gi'); }
T({ id: 'viewer', cat: 'view', name: 'PDF reader', desc: 'Open and read any PDF with zoom, search, bookmarks and night mode.', kw: 'open view read viewer reader display show look',
  ui: function (view) {
    view.tool.onFiles = async function (files) {
      view.body.innerHTML = ''; if (!files.length) return;
      var f = files[0], js = await Pdf.openJs(f), zoom = 1, dpr = Math.min(2, devicePixelRatio || 1), wraps = [], sizes = [], night = false, hits = {};
      for (var i = 1; i <= js.numPages; i++) { var vp = (await js.getPage(i)).getViewport({ scale: 1 }); sizes.push([vp.width, vp.height]); }
      var stage = el('div', { class: 'vw', tabindex: '0' });
      var pageIn = el('input', { type: 'number', min: 1, max: js.numPages, value: 1, class: 'field', style: { width: '70px', minHeight: '32px' }, 'aria-label': 'Page number' });
      var q = el('input', { type: 'search', class: 'field', placeholder: 'Search in document', style: { width: '200px', minHeight: '32px' } }), hitLbl = el('span', { class: 'small mut' });
      var ol = el('select', { class: 'field', style: { width: 'auto', minHeight: '32px', maxWidth: '220px' }, 'aria-label': 'Bookmarks' }, el('option', { value: '' }, 'Bookmarks…'));
      var bar = el('div', { class: 'vw-bar' },
        el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Zoom out', onclick: function () { setZoom(zoom / 1.2); } }, '−'),
        el('button', { class: 'btn sm', type: 'button', onclick: function () { fitW(); } }, 'Fit width'),
        el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Zoom in', onclick: function () { setZoom(zoom * 1.2); } }, '+'),
        pageIn, el('span', { class: 'small mut' }, '/ ' + js.numPages), q, hitLbl, ol,
        el('button', { class: 'btn sm', type: 'button', onclick: function () { night = !night; stage.style.filter = night ? 'invert(0.92) hue-rotate(180deg)' : ''; } }, '☾ Night'));
      view.body.append(bar, stage);
      try { (await CRB.readOutline(f)).forEach(function (b) { if (b.page != null) ol.appendChild(el('option', { value: b.page }, ' '.repeat(b.level * 3) + b.title.slice(0, 60))); }); } catch (e) { }
      if (ol.options.length === 1) ol.classList.add('hidden');
      ol.onchange = function () { if (ol.value !== '') go(+ol.value); ol.value = ''; };
      function fitW() { var w = stage.clientWidth - 30; zoom = clamp(w / Math.max.apply(0, sizes.map(function (s) { return s[0]; })), 0.2, 4); layout(); }
      function setZoom(z) { var cur = curPage(); zoom = clamp(z, 0.2, 5); layout(); go(cur); }
      var io = new IntersectionObserver(function (ents) { ents.forEach(function (e) { if (e.isIntersecting) draw(+e.target.dataset.i); }); }, { root: stage, rootMargin: '400px 0px' });
      function layout() {
        stage.innerHTML = ''; wraps = [];
        sizes.forEach(function (s, i) { var w = el('div', { class: 'pgw', 'data-i': i }); w.style.width = (s[0] * zoom) + 'px'; w.style.height = (s[1] * zoom) + 'px'; wraps.push(w); stage.appendChild(w); io.observe(w); });
      }
      var drawn = {};
      async function draw(i) {
        var w = wraps[i]; if (!w || w._z === zoom) return; w._z = zoom;
        var p = await js.getPage(i + 1), c = await Pdf.render(p, safeScale(sizes[i][0], sizes[i][1], zoom * dpr));
        if (w._z !== zoom) return;
        w.innerHTML = ''; w.appendChild(c); p.cleanup(); paintHits(i);
      }
      function paintHits(i) {
        var w = wraps[i]; if (!w) return; $$('.hl', w).forEach(function (x) { x.remove(); });
        (hits[i] || []).forEach(function (r) { w.appendChild(el('div', { class: 'hl', style: { left: (r[0] * zoom) + 'px', top: (r[1] * zoom) + 'px', width: (r[2] * zoom) + 'px', height: (r[3] * zoom) + 'px' } })); });
      }
      function curPage() { var top = stage.scrollTop + 20, acc = 0; for (var i = 0; i < wraps.length; i++) { acc += wraps[i].offsetHeight + 12; if (acc > top) return i; } return 0; }
      function go(i) { i = clamp(i, 0, wraps.length - 1); stage.scrollTop = wraps[i].offsetTop - 12; pageIn.value = i + 1; }
      stage.addEventListener('scroll', function () { pageIn.value = curPage() + 1; }, { passive: true });
      pageIn.onchange = function () { go((+pageIn.value || 1) - 1); };
      var texts = null, hitList = [], hitIdx = -1;
      async function search() {
        var s = q.value.trim(); hits = {}; hitList = []; hitIdx = -1;
        if (s) {
          if (!texts) { texts = []; for (var i = 1; i <= js.numPages; i++) { var p = await js.getPage(i); texts.push((await Pdf.textItems(p)).items); } }
          var re = makeRe(s, {}); texts.forEach(function (items, i) { var r = hlRects(items, re); if (r.length) { hits[i] = r; r.forEach(function () { hitList.push(i); }); } });
        }
        wraps.forEach(function (w, i) { paintHits(i); });
        hitLbl.textContent = s ? hitList.length + ' found' : '';
        if (hitList.length) { hitIdx = 0; go(hitList[0]); }
      }
      q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (hitList.length && q.value.trim() === q._last) { hitIdx = (hitIdx + 1) % hitList.length; go(hitList[hitIdx]); hitLbl.textContent = (hitIdx + 1) + ' / ' + hitList.length; } else { q._last = q.value.trim(); search(); } } });
      stage.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'PageDown') { go(curPage() + 1); e.preventDefault(); } if (e.key === 'ArrowLeft' || e.key === 'PageUp') { go(curPage() - 1); e.preventDefault(); } });
      fitW(); stage.focus();
    };
  } });
T({ id: 'search', cat: 'view', name: 'Search in PDFs', desc: 'Find words or phrases across one or many PDFs and see every match in context.', kw: 'find search text word phrase locate grep look up', multiple: true, action: 'Search',
  opts: [{ k: 'q', type: 'text', label: 'Search for', def: '' }, { k: 'cs', type: 'check', label: 'Match case', def: false }, { k: 'whole', type: 'check', label: 'Whole words only', def: false }, { k: 'regex', type: 'check', label: 'Regular expression (advanced)', def: false }],
  run: async function (files, o, v) {
    if (!String(o.q || '').trim()) throw new Error('Type what to search for.');
    var re; try { re = makeRe(o.q.trim(), o); } catch (e) { throw new Error('That pattern is not valid: ' + e.message); }
    var box = el('div', { class: 'hits' }), total = 0, csv = [['file', 'page', 'context']];
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi], pages = await Pdf.allText(f, function (p, m) { v.progress((fi + p) / files.length, f.name + ': ' + m); });
      pages.forEach(function (pg) {
        var text = pg.lines.map(function (l) { return l.text; }).join(' '); re.lastIndex = 0; var m;
        while ((m = re.exec(text))) {
          if (!m[0].length) { re.lastIndex++; continue; }
          total++;
          var a = Math.max(0, m.index - 60), b = Math.min(text.length, m.index + m[0].length + 60);
          var ctx = (a ? '…' : '') + text.slice(a, m.index), after = text.slice(m.index + m[0].length, b) + (b < text.length ? '…' : '');
          csv.push([f.name, pg.index + 1, ctx + m[0] + after]);
          if (total <= 500) {
            var page = pg.index, file = f, word = m[0];
            box.appendChild(el('button', { type: 'button', onclick: function () { showHit(file, page, word); } }, el('b', null, (files.length > 1 ? f.name + ' · ' : '') + 'p. ' + (pg.index + 1) + ': '), ctx, el('mark', null, m[0]), after));
          }
        }
      });
    }
    async function showHit(file, page, word) {
      var js = await Pdf.openJs(file), p = await js.getPage(page + 1), vp = p.getViewport({ scale: 1 }), w = Math.min(760, innerWidth - 80), s = w / vp.width;
      var c = await Pdf.render(p, s * Math.min(2, devicePixelRatio || 1)); c.style.width = w + 'px';
      var wrap = el('div', { style: { position: 'relative', display: 'inline-block' } }, c);
      hlRects((await Pdf.textItems(p)).items, makeRe(word, { cs: true })).forEach(function (r) { wrap.appendChild(el('div', { class: 'hl', style: { position: 'absolute', left: (r[0] * s) + 'px', top: (r[1] * s) + 'px', width: (r[2] * s) + 'px', height: (r[3] * s) + 'px', background: 'rgba(255,213,0,.5)' } })); });
      UI.modal({ title: file.name + ' — page ' + (page + 1), wide: true, body: el('div', { style: { textAlign: 'center', maxHeight: '70vh', overflow: 'auto' } }, wrap) });
    }
    var q = function (c) { c = String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
    return { title: total + ' match' + (total === 1 ? '' : 'es'), note: total > 500 ? 'Showing the first 500. All matches are in the CSV.' : (total ? 'Tap a result to see it on the page.' : 'Nothing found. Scanned PDFs (images) cannot be searched without text recognition.'), el: total ? box : null, files: total ? [outFile('search_results.csv', new Blob(['\ufeff' + csv.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv' }))] : [] };
  } });
var STOP = 'the and for are but not you all any can her was one our out his has have had him how its may new now see two who did get let put say she too use that this with from they will would there their what about which when your into than them then these some been were also more such only over very just like other could should here where while after before because being under again'.split(' ');
T({ id: 'word-count', cat: 'view', name: 'Word count', desc: 'Count words, characters and pages, and estimate reading time.', kw: 'count words characters statistics length reading time stats', multiple: true, action: 'Count',
  run: async function (files, o, v) {
    var rows = [], freq = {}, T0 = { w: 0, c: 0, cn: 0, p: 0 };
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi], pages = await Pdf.allText(f, function (p, m) { v.progress((fi + p) / files.length, m); });
      var text = pages.map(function (p) { return p.lines.map(function (l) { return l.text; }).join('\n'); }).join('\n');
      var words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
      words.forEach(function (w) { var k = w.toLowerCase(); if (k.length > 2 && STOP.indexOf(k) < 0 && !/^\d+$/.test(k)) freq[k] = (freq[k] || 0) + 1; });
      var c = text.replace(/\n/g, '').length, cn = text.replace(/\s/g, '').length;
      rows.push([f.name, pages.length, words.length, c, cn]); T0.w += words.length; T0.c += c; T0.cn += cn; T0.p += pages.length;
    }
    var mins = function (w, wpm) { var m = Math.round(w / wpm); return m < 1 ? '< 1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
    var kv = [['Words', T0.w.toLocaleString()], ['Characters (with spaces)', T0.c.toLocaleString()], ['Characters (no spaces)', T0.cn.toLocaleString()], ['Pages', T0.p], ['Words per page', T0.p ? Math.round(T0.w / T0.p) : 0], ['Reading time', mins(T0.w, 230)], ['Speaking time', mins(T0.w, 140)]];
    var top = Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 15);
    var wrap = el('div', null, el('table', { class: 'kv' }, kv.map(function (r) { return el('tr', null, el('th', null, r[0]), el('td', null, String(r[1]))); })));
    if (files.length > 1) wrap.appendChild(el('div', { class: 'tablewrap', style: { marginTop: '10px' } }, el('table', null, el('tr', null, ['File', 'Pages', 'Words', 'Chars', 'Chars (no spaces)'].map(function (h) { return el('th', null, h); })), rows.map(function (r) { return el('tr', null, r.map(function (x) { return el('td', null, typeof x === 'number' ? x.toLocaleString() : x); })); }))));
    if (top.length) wrap.appendChild(el('p', { class: 'small mut', style: { marginTop: '10px' } }, 'Most used words: ' + top.map(function (w) { return w + ' (' + freq[w] + ')'; }).join(', ')));
    return { title: T0.w.toLocaleString() + ' words', el: wrap, note: T0.w ? null : 'No text found — scanned PDFs contain images, not text.' };
  } });
T({ id: 'read-aloud', cat: 'view', name: 'Read PDF aloud', desc: 'Listen to a PDF with your device’s built-in voices.', kw: 'text to speech tts listen audio read aloud voice accessibility',
  ui: function (view) {
    view.tool.onFiles = async function (files) {
      view.body.innerHTML = ''; if (!files.length) return;
      if (!('speechSynthesis' in window)) { view.body.appendChild(el('div', { class: 'msg' }, 'This device does not offer built-in voices to apps. Try the PC version or a browser like Chrome, Edge or Safari.')); return; }
      var f = files[0], pages = await Pdf.allText(f, view.progress); view.done();
      var all = await (async function () { var body = Pdf.bodySize([].concat.apply([], pages.map(function (p) { return p.lines; }))); return pages.map(function (p) { return Pdf.toParagraphs(p.lines, body).map(function (x) { return x.text; }).join('\n'); }); })();
      if (!all.join('').trim()) { view.body.appendChild(el('div', { class: 'msg' }, 'No text found in this PDF (it may be scanned images).')); return; }
      var synth = window.speechSynthesis, voiceSel = el('select', { class: 'field' }), rate = el('input', { type: 'range', min: 0.6, max: 2, step: 0.1, value: 1 }), start = el('input', { type: 'number', class: 'field', min: 1, max: pages.length, value: 1 });
      var now = el('div', { class: 'panel', style: { minHeight: '80px', fontSize: '17px', lineHeight: '1.6' } }, 'Press Play to start.');
      function fillVoices() { var vs = synth.getVoices(); voiceSel.innerHTML = ''; vs.forEach(function (x, i) { voiceSel.appendChild(el('option', { value: i, selected: x.default }, x.name + ' (' + x.lang + ')')); }); if (!vs.length) voiceSel.appendChild(el('option', null, 'Default voice')); }
      fillVoices(); synth.onvoiceschanged = fillVoices;
      var queue = [], idx = 0, playing = false;
      function build() { queue = []; for (var p = (+start.value || 1) - 1; p < pages.length; p++) all[p].split(/(?<=[.!?])\s+|\n+/).forEach(function (s) { if (s.trim()) queue.push({ p: p, s: s.trim() }); }); idx = 0; }
      function speakNext() {
        if (!playing || idx >= queue.length) { playing = false; play.textContent = '▶ Play'; return; }
        var it = queue[idx], u = new SpeechSynthesisUtterance(it.s), vs = synth.getVoices();
        if (vs[+voiceSel.value]) u.voice = vs[+voiceSel.value]; u.rate = +rate.value;
        u.onend = function () { idx++; speakNext(); }; u.onerror = function () { idx++; speakNext(); };
        now.innerHTML = ''; now.append(el('div', { class: 'small mut' }, 'Page ' + (it.p + 1)), it.s);
        synth.speak(u);
      }
      var play = el('button', { class: 'btn pri', type: 'button', onclick: function () {
        if (playing) { playing = false; synth.cancel(); play.textContent = '▶ Play'; return; }
        if (!queue.length || idx >= queue.length) build();
        playing = true; play.textContent = '⏸ Pause'; speakNext();
      } }, '▶ Play');
      var stop = el('button', { class: 'btn', type: 'button', onclick: function () { playing = false; synth.cancel(); queue = []; idx = 0; play.textContent = '▶ Play'; now.textContent = 'Stopped.'; } }, '■ Stop');
      start.onchange = function () { queue = []; };
      view.body.append(el('div', { class: 'opts' }, el('div', { class: 'opt' }, el('label', null, 'Voice'), voiceSel), el('div', { class: 'opt' }, el('label', null, 'Speed'), rate), el('div', { class: 'opt' }, el('label', null, 'Start at page'), start)), el('div', { class: 'run' }, play, stop), now);
      UI.onLeave(function () { synth.cancel(); });
    };
  } });
T({ id: 'extract-links', cat: 'view', name: 'Extract links', desc: 'List every web link and email address in a PDF.', kw: 'urls links hyperlinks emails extract list addresses', action: 'Find links',
  run: async function (files, o, v) {
    var f = files[0], js = await Pdf.openJs(f), found = {}, list = [];
    function add(url, page, kind) { var k = url.trim(); if (!k) return; if (!found[k]) { found[k] = { url: k, pages: [], kind: kind }; list.push(found[k]); } if (found[k].pages.indexOf(page) < 0) found[k].pages.push(page); }
    for (var i = 1; i <= js.numPages; i++) {
      var p = await js.getPage(i), an = await p.getAnnotations();
      an.forEach(function (a) { if (a.subtype === 'Link' && a.url) add(a.url, i, 'link'); else if (a.subtype === 'Link' && a.unsafeUrl) add(a.unsafeUrl, i, 'link'); });
      var t = (await p.getTextContent()).items.map(function (x) { return x.str + (x.hasEOL ? '\n' : ''); }).join('');
      (t.match(/\bhttps?:\/\/[^\s<>"')\]]+|\bwww\.[^\s<>"')\]]+/gi) || []).forEach(function (u) { add(u.replace(/[.,;:]+$/, ''), i, 'text'); });
      (t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []).forEach(function (m) { add('mailto:' + m, i, 'email'); });
      p.cleanup(); v.progress(i / js.numPages, 'Page ' + i);
    }
    if (!list.length) return { title: 'No links found', files: [], note: 'This PDF contains no links or web addresses.' };
    var tbl = el('div', { class: 'tablewrap' }, el('table', null, el('tr', null, el('th', null, 'Link'), el('th', null, 'Pages')), list.map(function (l) { return el('tr', null, el('td', { style: { whiteSpace: 'normal', wordBreak: 'break-all' } }, l.url), el('td', null, l.pages.join(', '))); })));
    var txt = list.map(function (l) { return l.url + '\t(page ' + l.pages.join(', ') + ')'; }).join('\n');
    return { title: list.length + ' link(s)', el: tbl, files: [outFile(nameOf(f, '_links', 'txt'), new Blob([txt], { type: 'text/plain' }))] };
  } });
T({ id: 'list-fonts', cat: 'view', name: 'List fonts', desc: 'See which fonts a PDF uses, whether they are embedded, and on which pages.', kw: 'fonts typefaces embedded missing typography check', action: 'List fonts',
  run: async function (files, o, v) {
    var f = files[0], doc = await Pdf.openLib(f), ctx = doc.context, fonts = {};
    doc.getPages().forEach(function (p, pi) {
      var seen = {};
      (function walk(res, depth) {
        if (!(res instanceof PL.PDFDict) || depth > 6) return;
        var F = res.lookup(PN('Font'));
        if (F instanceof PL.PDFDict) F.entries().forEach(function (e) {
          var d = ctx.lookup(e[1]); if (!(d instanceof PL.PDFDict)) return;
          var key = e[1] instanceof PL.PDFRef ? e[1].tag : Math.random(), bn = d.lookup(PN('BaseFont')), st = d.lookup(PN('Subtype')), fd = d.lookup(PN('FontDescriptor')), enc = d.lookup(PN('Encoding'));
          if (st === PN('Type0')) { var df = d.lookup(PN('DescendantFonts')), d0 = df instanceof PL.PDFArray ? df.lookup(0) : null; if (d0 instanceof PL.PDFDict) fd = d0.lookup(PN('FontDescriptor')); }
          var name = bn ? bn.asString().slice(1) : '(Type 3 font)';
          var emb = st === PN('Type3') ? 'n/a' : (fd instanceof PL.PDFDict && (fd.get(PN('FontFile')) || fd.get(PN('FontFile2')) || fd.get(PN('FontFile3'))) ? 'Yes' : 'No');
          if (!fonts[key]) fonts[key] = { name: name.replace(/^[A-Z]{6}\+/, ''), subset: /^[A-Z]{6}\+/.test(name), type: st ? st.asString().slice(1) : '?', emb: emb, enc: enc instanceof PL.PDFName ? enc.asString().slice(1) : enc ? 'Custom' : '', pages: [] };
          if (!seen[key]) { seen[key] = 1; fonts[key].pages.push(pi + 1); }
        });
        var X = res.lookup(PN('XObject'));
        if (X instanceof PL.PDFDict) X.entries().forEach(function (e) { var x = ctx.lookup(e[1]); if (x instanceof PL.PDFStream && x.dict.lookup(PN('Subtype')) === PN('Form')) walk(x.dict.lookup(PN('Resources')), depth + 1); });
      })(p.node.Resources(), 0);
    });
    var list = Object.keys(fonts).map(function (k) { return fonts[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!list.length) return { title: 'No fonts', note: 'This PDF uses no fonts (it may contain only images).', files: [] };
    var pr = function (p) { if (p.length > 12) return p.slice(0, 12).join(', ') + '… (' + p.length + ' pages)'; return p.join(', '); };
    var tbl = el('div', { class: 'tablewrap' }, el('table', null, el('tr', null, ['Font', 'Type', 'Embedded', 'Subset', 'Encoding', 'Pages'].map(function (h) { return el('th', null, h); })), list.map(function (x) { return el('tr', null, el('td', null, x.name), el('td', null, x.type), el('td', { class: x.emb === 'No' ? 'err' : '' }, x.emb), el('td', null, x.subset ? 'Yes' : 'No'), el('td', null, x.enc), el('td', null, pr(x.pages))); })));
    var missing = list.filter(function (x) { return x.emb === 'No'; }).length;
    return { title: list.length + ' font(s)', el: tbl, note: missing ? missing + ' font(s) are not embedded — they may look different on other computers.' : 'All fonts are embedded.', files: [outFile(nameOf(f, '_fonts', 'txt'), new Blob([list.map(function (x) { return x.name + ' | ' + x.type + ' | embedded: ' + x.emb + ' | pages: ' + x.pages.join(','); }).join('\n')], { type: 'text/plain' }))] };
  } });
T({ id: 'page-count', cat: 'view', name: 'Count pages', desc: 'Count the pages of many PDFs at once — with a total and a CSV list.', kw: 'page count number of pages total batch how many', multiple: true, action: 'Count pages',
  run: async function (files, o, v) {
    var rows = [], total = 0;
    for (var i = 0; i < files.length; i++) { v.progress(i / files.length, files[i].name); var n = '?'; try { n = (await Pdf.openJs(files[i])).numPages; total += n; } catch (e) { if (e.cancel) n = 'locked'; } rows.push([files[i].name, n, fmtSize(files[i].size)]); }
    var tbl = el('div', { class: 'tablewrap' }, el('table', null, el('tr', null, el('th', null, 'File'), el('th', null, 'Pages'), el('th', null, 'Size')), rows.map(function (r) { return el('tr', null, r.map(function (x) { return el('td', null, String(x)); })); }), el('tr', null, el('th', null, 'Total'), el('th', null, String(total)), el('th', null, ''))));
    return { title: total + ' pages in ' + files.length + ' file(s)', el: tbl, files: [outFile('page_count.csv', new Blob(['\ufefffile,pages,size\r\n' + rows.map(function (r) { return '"' + String(r[0]).replace(/"/g, '""') + '",' + r[1] + ',' + r[2]; }).join('\r\n')], { type: 'text/csv' }))] };
  } });
