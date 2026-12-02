'use strict';
/* Visual page editor: place text, images, signatures, shapes, highlights, links, notes and form fields on pages. */
var TOOLDEF = {
  select: ['Select', '⬚'], text: ['Text', 'T'], image: ['Image', '🖼'], signature: ['Signature', '✍'], rect: ['Rectangle', '▭'], ellipse: ['Ellipse', '◯'],
  line: ['Line', '╱'], arrow: ['Arrow', '➚'], pen: ['Draw', '✎'], highlight: ['Highlight', '▮'], whiteout: ['White-out', '◻'], redact: ['Redact', '■'],
  link: ['Link', '🔗'], note: ['Note', '🗨'], 'field-text': ['Text field', '⎕'], 'field-check': ['Checkbox', '☑'], 'field-date': ['Date field', '📅'], crop: ['Crop area', '⛶'], check: ['Check mark', '✓'], cross: ['Cross', '✗'], date: ['Date', '📆']
};
CRB.pushAnnot = function (page, ref) { var arr = page.node.lookup(PL.PDFName.of('Annots')); if (arr instanceof PL.PDFArray) arr.push(ref); else page.node.set(PL.PDFName.of('Annots'), page.doc.context.obj([ref])); };
var FONTS_CSS = { Helvetica: 'Helvetica, Arial, sans-serif', Times: '"Times New Roman", Times, serif', Courier: '"Courier New", Courier, monospace' };

CRB.Editor = function (host, entry, cfg) {
  cfg = cfg || {};
  var E = { objs: [], page: 0, zoom: 1, tool: cfg.tool || cfg.tools[0], sel: null, entry: entry, sizes: [] };
  var style = { color: cfg.color || '#000000', fill: cfg.fill || '', size: cfg.size || 14, width: 2, font: 'Helvetica', bold: false, italic: false, opacity: 1 };
  var js, pageCanvas, pageWrap, layer, propsEl, pageLbl, stage, renderToken = 0, idn = 1;
  var bar = el('div', { class: 'ed-bar', role: 'toolbar', 'aria-label': 'Editor tools' });
  propsEl = el('div', { class: 'ed-props' });
  stage = el('div', { class: 'ed-stage' });
  var hint = el('div', { class: 'ed-hint' }, cfg.hint || 'Choose a tool, then tap or drag on the page. Drag objects to move them; use the blue dot to resize.');
  var nav = el('div', { class: 'ed-nav' });
  var root = el('div', { class: 'ed' }, bar, propsEl, hint, stage, nav);
  host.appendChild(root);

  /* toolbar */
  var toolBtns = {};
  cfg.tools.forEach(function (t) {
    var d = TOOLDEF[t];
    var b = el('button', { class: 'btn sm', type: 'button', title: d[0], 'aria-pressed': 'false', onclick: function () { setTool(t); } }, d[1] + ' ' + d[0]);
    toolBtns[t] = b; bar.appendChild(b);
  });
  if (!cfg.noStyle) {
    bar.appendChild(el('span', { class: 'sep' }));
    var colorIn = el('input', { type: 'color', value: style.color, title: 'Color', 'aria-label': 'Color' });
    colorIn.addEventListener('input', function () { style.color = colorIn.value; if (E.sel && E.sel.type !== 'image' && E.sel.type !== 'signature') { if (E.sel.type === 'highlight') E.sel.fill = colorIn.value; else E.sel.color = colorIn.value; draw(); } });
    bar.appendChild(colorIn);
  }
  function setTool(t) {
    E.tool = t;
    Object.keys(toolBtns).forEach(function (k) { toolBtns[k].classList.toggle('on', k === t); toolBtns[k].setAttribute('aria-pressed', k === t ? 'true' : 'false'); });
    if (layer) layer.classList.toggle('pan', t === 'select');
    if (t === 'image') pickImage();
    if (t === 'signature') CRB.signaturePad().then(function (img) { if (img) addImageObj(img.bytes, img.mime, 'signature', img.w, img.h); setTool('select'); });
  }

  /* nav */
  var prevB = el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Previous page', onclick: function () { gotoPage(E.page - 1); } }, '‹ Prev');
  var nextB = el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Next page', onclick: function () { gotoPage(E.page + 1); } }, 'Next ›');
  pageLbl = el('span');
  var zoomOut = el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Zoom out', onclick: function () { setZoom(E.zoom / 1.25); } }, '−');
  var zoomIn = el('button', { class: 'btn sm', type: 'button', 'aria-label': 'Zoom in', onclick: function () { setZoom(E.zoom * 1.25); } }, '+');
  var fitB = el('button', { class: 'btn sm', type: 'button', onclick: function () { fit(); render(); } }, 'Fit');
  nav.append(el('div', { class: 'grp' }, prevB, pageLbl, nextB), el('div', { class: 'grp' }, zoomOut, fitB, zoomIn));

  function setZoom(z) { E.zoom = clamp(z, 0.2, 5); render(); }
  function fit() { var s = E.sizes[E.page]; if (!s) return; var w = Math.max(200, stage.clientWidth - 34); E.zoom = clamp(Math.min(w / s[0], 3), 0.2, 3); }
  async function gotoPage(p) { if (p < 0 || p >= E.sizes.length) return; commitText(); E.sel = null; E.page = p; fit(); await render(); }

  async function render() {
    var my = ++renderToken;
    var pg = await js.getPage(E.page + 1), vp1 = pg.getViewport({ scale: 1 });
    var dpr = Math.min(2.5, window.devicePixelRatio || 1);
    var c = await Pdf.render(pg, safeScale(vp1.width, vp1.height, E.zoom * dpr));
    if (my !== renderToken) return;
    c.className = 'base'; c.style.width = (vp1.width * E.zoom) + 'px'; c.style.height = (vp1.height * E.zoom) + 'px';
    if (!pageWrap) {
      pageWrap = el('div', { class: 'ed-page' });
      layer = el('div', { class: 'ed-layer' + (E.tool === 'select' ? ' pan' : '') });
      pageWrap.appendChild(layer); stage.appendChild(pageWrap);
      bindLayer();
    }
    if (pageCanvas) { pageCanvas.remove(); freeCanvas(pageCanvas); }
    pageCanvas = c; pageWrap.insertBefore(c, layer);
    pageWrap.style.width = c.style.width; pageWrap.style.height = c.style.height;
    pageLbl.textContent = 'Page ' + (E.page + 1) + ' / ' + E.sizes.length;
    prevB.disabled = E.page === 0; nextB.disabled = E.page >= E.sizes.length - 1;
    draw();
  }

  /* objects → DOM */
  function draw() {
    if (!layer) return;
    layer.innerHTML = '';
    var z = E.zoom;
    E.objs.filter(function (o) { return o.page === E.page; }).forEach(function (o) {
      var d = el('div', { class: 'ed-obj' + (o === E.sel ? ' sel' : ''), 'data-id': o.id });
      d.style.left = (o.x * z) + 'px'; d.style.top = (o.y * z) + 'px';
      if (o.type !== 'text' && o.type !== 'date') { d.style.width = (o.w * z) + 'px'; d.style.height = (o.h * z) + 'px'; }
      d.style.opacity = o.opacity == null ? 1 : o.opacity;
      switch (o.type) {
        case 'text': case 'date': {
          var t = el('div', { class: 'txt', spellcheck: 'false' });
          t.textContent = o.text;
          Object.assign(t.style, { fontSize: (o.size * z) + 'px', color: o.color, fontFamily: FONTS_CSS[o.font] || FONTS_CSS.Helvetica, fontWeight: o.bold ? '700' : '400', fontStyle: o.italic ? 'italic' : 'normal' });
          if (o.editing) { t.contentEditable = 'true'; setTimeout(function () { t.focus(); placeCaretEnd(t); }, 0); }
          t.addEventListener('input', function () { o.text = t.innerText.replace(/\n$/, ''); measure(o, t); });
          t.addEventListener('blur', function () { o.text = t.innerText.replace(/\n$/, ''); o.editing = false; t.contentEditable = 'false'; if (!o.text.trim()) { removeObj(o); } else measure(o, t); });
          t.addEventListener('dblclick', function () { o.editing = true; t.contentEditable = 'true'; t.focus(); });
          d.appendChild(t);
          setTimeout(function () { measure(o, t); }, 0);
          break;
        }
        case 'image': case 'signature': d.appendChild(el('img', { src: o.url, alt: '', draggable: 'false' })); break;
        case 'rect': d.style.border = (o.width * z) + 'px solid ' + o.color; if (o.fill) d.style.background = o.fill; break;
        case 'whiteout': d.style.background = '#fff'; d.style.boxShadow = '0 0 0 1px rgba(0,0,0,.15)'; break;
        case 'redact': d.style.background = '#000'; break;
        case 'highlight': d.style.background = o.fill || '#ffe600'; d.style.mixBlendMode = 'multiply'; d.style.opacity = 0.45; break;
        case 'crop': d.style.outline = '2px dashed #1e6fff'; d.style.boxShadow = '0 0 0 10000px rgba(0,0,0,.35)'; break;
        case 'link': d.style.border = '1.5px dashed #1e6fff'; d.style.background = 'rgba(30,111,255,.08)'; d.title = o.url || ''; d.appendChild(el('div', { style: { fontSize: '11px', color: '#1e6fff', padding: '1px 3px', overflow: 'hidden', whiteSpace: 'nowrap' } }, o.url ? (o.url.length > 40 ? o.url.slice(0, 40) + '…' : o.url) : 'link')); break;
        case 'field-text': case 'field-check': case 'field-date': d.style.border = '1.5px solid #6a5acd'; d.style.background = 'rgba(106,90,205,.08)'; d.appendChild(el('div', { style: { fontSize: '11px', color: '#6a5acd', padding: '1px 3px', overflow: 'hidden', whiteSpace: 'nowrap' } }, o.type === 'field-check' ? '☑' : o.name)); break;
        case 'note': d.style.background = '#ffd84d'; d.style.border = '1px solid #b08d00'; d.style.borderRadius = '4px'; d.title = o.text; d.appendChild(el('div', { style: { textAlign: 'center', lineHeight: (o.h * z) + 'px', fontSize: (12 * z) + 'px' } }, '🗨')); break;
        case 'ellipse': case 'line': case 'arrow': case 'pen': case 'check': case 'cross': d.innerHTML = svgFor(o); break;
      }
      if (o === E.sel && o.type !== 'note') {
        if (!/^(text|date|line|arrow|pen)$/.test(o.type)) d.appendChild(el('div', { class: 'ed-h', 'data-h': '1', title: 'Resize' }));
        if (o.type !== 'crop') d.appendChild(el('button', { class: 'ed-x', type: 'button', title: 'Delete', 'aria-label': 'Delete object', onpointerdown: function (e) { e.stopPropagation(); }, onclick: function (e) { e.stopPropagation(); removeObj(o); } }, '✕'));
      } else if (o === E.sel) d.appendChild(el('button', { class: 'ed-x', type: 'button', 'aria-label': 'Delete note', onpointerdown: function (e) { e.stopPropagation(); }, onclick: function (e) { e.stopPropagation(); removeObj(o); } }, '✕'));
      layer.appendChild(d);
    });
    drawProps();
  }
  function svgFor(o) {
    var z = E.zoom, w = Math.max(1, o.w * z), h = Math.max(1, o.h * z), sw = (o.width || 2) * z, c = o.color;
    if (o.type === 'ellipse') return '<svg viewBox="0 0 ' + w + ' ' + h + '"><ellipse cx="' + w / 2 + '" cy="' + h / 2 + '" rx="' + Math.max(0, w / 2 - sw / 2) + '" ry="' + Math.max(0, h / 2 - sw / 2) + '" fill="' + (o.fill || 'none') + '" stroke="' + c + '" stroke-width="' + sw + '"/></svg>';
    if (o.type === 'check') return '<svg viewBox="0 0 24 24" preserveAspectRatio="none"><path d="M3 13l6 6L21 5" fill="none" stroke="' + c + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (o.type === 'cross') return '<svg viewBox="0 0 24 24" preserveAspectRatio="none"><path d="M4 4l16 16M20 4L4 20" fill="none" stroke="' + c + '" stroke-width="3" stroke-linecap="round"/></svg>';
    var pts = (o.pts || []).map(function (p) { return ((p[0] - o.x) * z) + ',' + ((p[1] - o.y) * z); }).join(' ');
    var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" style="overflow:visible"><polyline points="' + pts + '" fill="none" stroke="' + c + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/>';
    if (o.type === 'arrow' && o.pts.length === 2) { var ah = arrowHead(o); s += '<polyline points="' + ah.map(function (p) { return ((p[0] - o.x) * z) + ',' + ((p[1] - o.y) * z); }).join(' ') + '" fill="none" stroke="' + c + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
    return s + '</svg>';
  }
  function arrowHead(o) {
    var a = o.pts[0], b = o.pts[1], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(8, (o.width || 2) * 4);
    return [[b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45)], b, [b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45)]];
  }
  function bbox(o) { var xs = o.pts.map(function (p) { return p[0]; }), ys = o.pts.map(function (p) { return p[1]; }); if (o.type === 'arrow') arrowHead(o).forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); o.x = Math.min.apply(0, xs); o.y = Math.min.apply(0, ys); o.w = Math.max(1, Math.max.apply(0, xs) - o.x); o.h = Math.max(1, Math.max.apply(0, ys) - o.y); }
  function measure(o, t) { o.w = t.offsetWidth / E.zoom; o.h = t.offsetHeight / E.zoom; }
  function placeCaretEnd(n) { try { var r = document.createRange(); r.selectNodeContents(n); r.collapse(false); var s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { } }
  function commitText() { var a = document.activeElement; if (a && a.classList && a.classList.contains('txt')) a.blur(); }
  function removeObj(o) { E.objs = E.objs.filter(function (x) { return x !== o; }); if (E.sel === o) E.sel = null; draw(); }
  E.remove = removeObj;

  /* properties of the selected object */
  function drawProps() {
    propsEl.innerHTML = '';
    var o = E.sel; if (!o) return;
    var add = function (label, ctl) { propsEl.append(el('span', { class: 'mut' }, label), ctl); };
    if (o.type === 'text' || o.type === 'date') {
      var fs = el('select', { 'aria-label': 'Font' }); ['Helvetica', 'Times', 'Courier'].forEach(function (f) { fs.appendChild(el('option', { value: f }, f === 'Helvetica' ? 'Sans' : f === 'Times' ? 'Serif' : 'Mono')); });
      fs.value = o.font; fs.onchange = function () { o.font = fs.value; style.font = fs.value; draw(); };
      var sz = el('input', { type: 'number', min: 4, max: 300, value: o.size, 'aria-label': 'Font size' }); sz.onchange = function () { o.size = clamp(+sz.value || 12, 4, 300); style.size = o.size; draw(); };
      var b = el('button', { class: 'btn sm' + (o.bold ? ' on' : ''), type: 'button', style: { fontWeight: 700 } }, 'B'); b.onclick = function () { o.bold = !o.bold; style.bold = o.bold; draw(); };
      var it = el('button', { class: 'btn sm' + (o.italic ? ' on' : ''), type: 'button', style: { fontStyle: 'italic' } }, 'I'); it.onclick = function () { o.italic = !o.italic; style.italic = o.italic; draw(); };
      var ed = el('button', { class: 'btn sm', type: 'button' }, 'Edit text'); ed.onclick = function () { o.editing = true; draw(); };
      add('Font', fs); add('Size', sz); propsEl.append(b, it, ed);
    }
    if (/^(rect|ellipse|line|arrow|pen)$/.test(o.type)) {
      var w = el('input', { type: 'number', min: 0.5, max: 40, step: 0.5, value: o.width, 'aria-label': 'Line width' }); w.onchange = function () { o.width = clamp(+w.value || 1, 0.5, 40); style.width = o.width; if (o.pts) bbox(o); draw(); };
      add('Line', w);
      if (o.type === 'rect' || o.type === 'ellipse') {
        var fl = el('input', { type: 'color', value: o.fill || '#ffffff', 'aria-label': 'Fill color' }); fl.oninput = function () { o.fill = fl.value; draw(); };
        var nf = el('button', { class: 'btn sm', type: 'button' }, 'No fill'); nf.onclick = function () { o.fill = ''; draw(); };
        add('Fill', fl); propsEl.append(nf);
      }
    }
    if (o.type !== 'redact' && o.type !== 'whiteout' && o.type !== 'crop' && !/^field|link|note/.test(o.type)) {
      var op = el('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: o.opacity == null ? 1 : o.opacity, style: { width: '90px' }, 'aria-label': 'Opacity' }); op.oninput = function () { o.opacity = +op.value; style.opacity = o.opacity; draw(); };
      add('Opacity', op);
    }
    if (o.type === 'link') {
      var u = el('input', { type: 'text', value: o.url || '', placeholder: 'https://… or page number', style: { height: '32px', border: '1px solid var(--line)', borderRadius: '8px', padding: '0 8px', minWidth: '220px', background: 'var(--bg)' } });
      u.oninput = function () { o.url = u.value.trim(); }; u.onchange = draw; add('Link to', u);
    }
    if (/^field/.test(o.type)) {
      var n = el('input', { type: 'text', value: o.name, style: { height: '32px', border: '1px solid var(--line)', borderRadius: '8px', padding: '0 8px', background: 'var(--bg)' } });
      n.oninput = function () { o.name = n.value.replace(/[.\s]+/g, '_'); }; n.onchange = draw; add('Field name', n);
    }
    if (o.type === 'note') {
      var nt = el('button', { class: 'btn sm', type: 'button' }, 'Edit note'); nt.onclick = function () { askNote(o.text).then(function (v) { if (v != null) { o.text = v; draw(); } }); }; propsEl.append(nt);
    }
    if (o.type === 'image' || o.type === 'signature') {
      var dup = el('button', { class: 'btn sm', type: 'button' }, 'Put on all pages'); dup.onclick = function () { for (var p = 0; p < E.sizes.length; p++) if (p !== o.page) E.objs.push(Object.assign({}, o, { id: idn++, page: p, x: Math.min(o.x, E.sizes[p][0] - o.w), y: Math.min(o.y, E.sizes[p][1] - o.h) })); UI.toast('Copied to ' + (E.sizes.length - 1) + ' other page(s).'); };
      if (E.sizes.length > 1) propsEl.append(dup);
    }
  }

  /* pointer interactions */
  function pt(e) { var r = layer.getBoundingClientRect(); return [(e.clientX - r.left) / E.zoom, (e.clientY - r.top) / E.zoom]; }
  function bindLayer() {
    layer.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      var objEl = e.target.closest('.ed-obj'), p = pt(e);
      var o = objEl ? E.objs.find(function (x) { return String(x.id) === objEl.getAttribute('data-id'); }) : null;
      if (o && o.editing) return;
      if (e.target.getAttribute && e.target.getAttribute('data-h')) { e.preventDefault(); startResize(o, e); return; }
      if (o) { e.preventDefault(); commitText(); E.sel = o; draw(); startMove(o, e, p); return; }
      if (E.tool === 'select') { if (E.sel) { commitText(); E.sel = null; draw(); } return; }
      e.preventDefault(); commitText();
      create(E.tool, p, e);
    });
    document.addEventListener('keydown', onKey);
    UI.onLeave(function () { document.removeEventListener('keydown', onKey); });
  }
  function onKey(e) {
    if (!E.sel || !root.isConnected) return;
    var a = document.activeElement; if (a && (a.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeObj(E.sel); }
    var step = e.shiftKey ? 10 : 1, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) { e.preventDefault(); shift(E.sel, mv[0], mv[1]); draw(); }
  }
  function shift(o, dx, dy) { o.x += dx; o.y += dy; if (o.pts) o.pts = o.pts.map(function (q) { return [q[0] + dx, q[1] + dy]; }); }
  function track(e, mv, up) {
    var id = e.pointerId;
    try { layer.setPointerCapture(id); } catch (err) { }
    function m(ev) { if (ev.pointerId === id) mv(ev); }
    function u(ev) { if (ev.pointerId !== id) return; layer.removeEventListener('pointermove', m); layer.removeEventListener('pointerup', u); layer.removeEventListener('pointercancel', u); up(ev); }
    layer.addEventListener('pointermove', m); layer.addEventListener('pointerup', u); layer.addEventListener('pointercancel', u);
  }
  function startMove(o, e, p0) {
    var last = p0, moved = false, S = E.sizes[E.page];
    track(e, function (ev) {
      var p = pt(ev), dx = p[0] - last[0], dy = p[1] - last[1];
      if (!moved && Math.abs(p[0] - p0[0]) + Math.abs(p[1] - p0[1]) < 1) return;
      moved = true;
      var nx = clamp(o.x + dx, -o.w + 5, S[0] - 5), ny = clamp(o.y + dy, -o.h + 5, S[1] - 5);
      shift(o, nx - o.x, ny - o.y); last = p;
      var d = layer.querySelector('[data-id="' + o.id + '"]'); if (d) { d.style.left = (o.x * E.zoom) + 'px'; d.style.top = (o.y * E.zoom) + 'px'; }
    }, function () {
      if (!moved && (o.type === 'text' || o.type === 'date') && E._lastTap && E._lastTap.o === o && Date.now() - E._lastTap.t < 400) { o.editing = true; draw(); }
      E._lastTap = { o: o, t: Date.now() };
      if (!moved && o.type === 'note') askNote(o.text).then(function (v) { if (v != null) { o.text = v; draw(); } });
    });
  }
  function startResize(o, e) {
    var p0 = pt(e), w0 = o.w, h0 = o.h, keep = (o.type === 'image' || o.type === 'signature' || o.type === 'check' || o.type === 'cross') && !e.shiftKey;
    track(e, function (ev) {
      var p = pt(ev), w = Math.max(6, w0 + p[0] - p0[0]), h = Math.max(6, h0 + p[1] - p0[1]);
      if (keep) { var r = w0 / h0; if (w / h > r) h = w / r; else w = h * r; }
      o.w = w; o.h = h; draw();
    }, function () { });
  }
  function create(tool, p, e) {
    var S = E.sizes[E.page];
    if (tool === 'text' || tool === 'date') {
      var o = { id: idn++, page: E.page, type: tool, x: p[0], y: p[1] - style.size * 0.6, w: 10, h: style.size * 1.2, text: tool === 'date' ? new Date().toLocaleDateString() : '', size: style.size, color: style.color, font: style.font, bold: style.bold, italic: style.italic, opacity: style.opacity, editing: tool === 'text' };
      E.objs.push(o); E.sel = o; draw();
      if (tool === 'date') setTool('select');
      return;
    }
    if (tool === 'note') { askNote('').then(function (v) { if (v) { var n = { id: idn++, page: E.page, type: 'note', x: p[0] - 10, y: p[1] - 10, w: 20, h: 20, text: v }; E.objs.push(n); E.sel = n; draw(); } }); return; }
    if (tool === 'check' || tool === 'cross') { var c = { id: idn++, page: E.page, type: tool, x: p[0] - 9, y: p[1] - 9, w: 18, h: 18, color: style.color, opacity: style.opacity }; E.objs.push(c); E.sel = c; draw(); return; }
    if (tool === 'pen' || tool === 'line' || tool === 'arrow') {
      var o2 = { id: idn++, page: E.page, type: tool, pts: [p, p], color: style.color, width: style.width, opacity: style.opacity };
      bbox(o2); E.objs.push(o2); E.sel = o2; draw();
      track(e, function (ev) {
        var q = pt(ev); q = [clamp(q[0], 0, S[0]), clamp(q[1], 0, S[1])];
        if (tool === 'pen') { var l = o2.pts[o2.pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.8 / E.zoom) o2.pts.push(q); } else o2.pts[1] = q;
        bbox(o2); draw();
      }, function () { if (o2.pts.length < 2 || (o2.w < 2 && o2.h < 2 && tool !== 'pen')) removeObj(o2); else if (tool === 'pen' && o2.pts.length === 2 && o2.w < 1 && o2.h < 1) { o2.pts[1] = [o2.pts[0][0] + 0.5, o2.pts[0][1] + 0.5]; bbox(o2); draw(); } });
      return;
    }
    // rectangle-like tools: drag to size, tap for a default size
    var defs = { rect: [120, 70], ellipse: [100, 70], highlight: [150, 16], whiteout: [120, 24], redact: [120, 18], link: [140, 22], 'field-text': [160, 22], 'field-date': [110, 22], 'field-check': [14, 14], crop: [S[0] * 0.8, S[1] * 0.8] };
    if (tool === 'crop') { E.objs = E.objs.filter(function (x) { return !(x.type === 'crop' && x.page === E.page); }); }
    var r = { id: idn++, page: E.page, type: tool, x: p[0], y: p[1], w: 1, h: 1, color: style.color, width: style.width, fill: tool === 'highlight' ? (style.color === '#000000' ? '#ffe600' : style.color) : (tool === 'rect' || tool === 'ellipse' ? style.fill : ''), opacity: tool === 'rect' || tool === 'ellipse' ? style.opacity : 1 };
    if (/^field/.test(tool)) r.name = uniqueName(tool === 'field-check' ? 'check' : tool === 'field-date' ? 'date' : 'text');
    E.objs.push(r); E.sel = r;
    var dragged = false;
    track(e, function (ev) {
      var q = pt(ev); dragged = true;
      r.x = Math.min(p[0], q[0]); r.y = Math.min(p[1], q[1]); r.w = Math.abs(q[0] - p[0]); r.h = Math.abs(q[1] - p[1]);
      if (tool === 'field-check') { r.w = r.h = Math.max(r.w, r.h); }
      draw();
    }, function () {
      if (!dragged || (r.w < 4 && r.h < 4)) { var d0 = defs[tool] || [100, 40]; r.w = d0[0]; r.h = d0[1]; r.x = clamp(p[0] - (tool === 'crop' ? r.w / 2 : 0), 0, Math.max(0, S[0] - r.w)); r.y = clamp(p[1] - r.h / 2, 0, Math.max(0, S[1] - r.h)); }
      if (tool === 'link' && !r.url) { draw(); setTimeout(function () { var i = propsEl.querySelector('input[type=text]'); if (i) i.focus(); }, 50); }
      draw();
    });
    draw();
  }
  function uniqueName(base) { var n = 1, names = E.objs.map(function (o) { return o.name; }); while (names.indexOf(base + n) >= 0) n++; return base + n; }
  function askNote(v) {
    var ta = el('textarea', { class: 'field', rows: 4, style: { minHeight: '100px' } }); ta.value = v || '';
    return UI.modal({ title: 'Note', body: ta, buttons: [{ label: 'Cancel', value: null }, { label: 'Save', primary: true, value: function () { return ta.value; } }] });
  }
  function pickImage() {
    var fi = el('input', { type: 'file', accept: 'image/*' });
    fi.addEventListener('change', async function () {
      var f = fi.files[0]; if (!f) return;
      try {
        var im = await loadImage(f), w = im.naturalWidth, h = im.naturalHeight;
        var c = newCanvas(Math.min(w, 2400), Math.min(w, 2400) * h / w); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        var isPng = /png|gif|webp|svg/i.test(f.type), bytes = await canvasToBytes(c, isPng ? 'image/png' : 'image/jpeg', 0.92);
        addImageObj(bytes, isPng ? 'image/png' : 'image/jpeg', 'image', w, h);
      } catch (e) { UI.toast(e.message); }
      setTool('select');
    });
    fi.click();
  }
  function addImageObj(bytes, mime, type, w, h) {
    var S = E.sizes[E.page], max = type === 'signature' ? S[0] * 0.3 : S[0] * 0.5, s = Math.min(1, max / w, (S[1] * 0.5) / h);
    var o = { id: idn++, page: E.page, type: type, x: (S[0] - w * s) / 2, y: (S[1] - h * s) / 2, w: w * s, h: h * s, bytes: bytes, mime: mime, url: URL.createObjectURL(new Blob([bytes], { type: mime })), opacity: 1 };
    E.objs.push(o); E.sel = o; draw();
    setTimeout(function () { var d = layer && layer.querySelector('[data-id="' + o.id + '"]'); if (d) d.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }, 60);
    return o;
  }
  E.addImage = addImageObj;
  E.addObj = function (o) { o.id = idn++; E.objs.push(o); draw(); return o; };
  E.redraw = draw;
  E.setTool = setTool;
  E.current = function () { return E.page; };

  /* Write all objects into a pdf-lib document. */
  E.apply = async function (doc, opt) {
    opt = opt || {};
    commitText();
    var pages = doc.getPages(), imgCache = {}, form = null;
    var texts = E.objs.filter(function (o) { return o.type === 'text' || o.type === 'date'; }).map(function (o) { return o.text; }).join('');
    var F = texts ? await Pdf.fonts(doc, texts) : null;
    for (var i = 0; i < E.objs.length; i++) {
      var o = E.objs[i], page = pages[o.page]; if (!page) continue;
      if (opt.skip && opt.skip(o)) continue;
      var op = o.opacity == null ? 1 : o.opacity;
      switch (o.type) {
        case 'text': case 'date': {
          var font;
          if (F.uni) font = o.bold ? F.bold : F.reg;
          else font = o.font === 'Times' ? (o.bold ? (o.italic ? await doc.embedFont(PL.StandardFonts.TimesRomanBoldItalic) : F.serifBold) : (o.italic ? await doc.embedFont(PL.StandardFonts.TimesRomanItalic) : F.serif)) :
            o.font === 'Courier' ? (o.bold ? (o.italic ? await doc.embedFont(PL.StandardFonts.CourierBoldOblique) : F.monoBold) : (o.italic ? await doc.embedFont(PL.StandardFonts.CourierOblique) : F.mono)) :
              (o.bold ? (o.italic ? F.boldital : F.bold) : (o.italic ? F.ital : F.reg));
          Pdf.clean(o.text, F).split('\n').forEach(function (ln, k) {
            if (!ln) return;
            var tOpt = { size: o.size, font: font, color: pdfColor(o.color), opacity: op };
            if (o.italic && F.uni) tOpt.ySkew = PL.degrees(12);
            Pdf.V.text(page, ln, o.x, o.y + o.size * (0.1 + 0.83) + k * o.size * 1.2, tOpt);
          });
          break;
        }
        case 'image': case 'signature': {
          var key = o.url;
          if (!imgCache[key]) imgCache[key] = o.mime === 'image/png' ? await doc.embedPng(o.bytes) : await doc.embedJpg(o.bytes);
          Pdf.V.image(page, imgCache[key], o.x, o.y, o.w, o.h, { opacity: op });
          break;
        }
        case 'rect': Pdf.V.rect(page, o.x + o.width / 2, o.y + o.width / 2, Math.max(0.1, o.w - o.width), Math.max(0.1, o.h - o.width), { borderColor: pdfColor(o.color), borderWidth: o.width, color: o.fill ? pdfColor(o.fill) : undefined, opacity: op, borderOpacity: op }); break;
        case 'whiteout': Pdf.V.rect(page, o.x, o.y, o.w, o.h, { color: PL.rgb(1, 1, 1) }); break;
        case 'redact': Pdf.V.rect(page, o.x, o.y, o.w, o.h, { color: PL.rgb(0, 0, 0) }); break;
        case 'highlight': Pdf.V.rect(page, o.x, o.y, o.w, o.h, { color: pdfColor(o.fill || '#ffe600'), opacity: 0.4, blendMode: PL.BlendMode.Multiply }); break;
        case 'ellipse': {
          var n = 48, pts = [];
          for (var k = 0; k < n; k++) { var a = k / n * Math.PI * 2; pts.push([o.x + o.w / 2 + Math.cos(a) * (o.w / 2 - o.width / 2), o.y + o.h / 2 + Math.sin(a) * (o.h / 2 - o.width / 2)]); }
          Pdf.V.path(page, pts, { borderColor: pdfColor(o.color), borderWidth: o.width, color: o.fill ? pdfColor(o.fill) : undefined, opacity: op, borderOpacity: op }, true);
          break;
        }
        case 'line': case 'pen': Pdf.V.path(page, o.pts, { borderColor: pdfColor(o.color), borderWidth: o.width, borderOpacity: op, borderLineCap: PL.LineCapStyle.Round }); break;
        case 'arrow': Pdf.V.path(page, o.pts, { borderColor: pdfColor(o.color), borderWidth: o.width, borderOpacity: op, borderLineCap: PL.LineCapStyle.Round }); Pdf.V.path(page, arrowHead(o), { borderColor: pdfColor(o.color), borderWidth: o.width, borderOpacity: op, borderLineCap: PL.LineCapStyle.Round }); break;
        case 'check': Pdf.V.path(page, [[o.x + o.w * 0.12, o.y + o.h * 0.54], [o.x + o.w * 0.38, o.y + o.h * 0.8], [o.x + o.w * 0.88, o.y + o.h * 0.2]], { borderColor: pdfColor(o.color), borderWidth: Math.max(1, o.w / 8), borderOpacity: op, borderLineCap: PL.LineCapStyle.Round }); break;
        case 'cross': Pdf.V.path(page, [[o.x + o.w * 0.15, o.y + o.h * 0.15], [o.x + o.w * 0.85, o.y + o.h * 0.85]], { borderColor: pdfColor(o.color), borderWidth: Math.max(1, o.w / 8), borderOpacity: op, borderLineCap: PL.LineCapStyle.Round }); Pdf.V.path(page, [[o.x + o.w * 0.85, o.y + o.h * 0.15], [o.x + o.w * 0.15, o.y + o.h * 0.85]], { borderColor: pdfColor(o.color), borderWidth: Math.max(1, o.w / 8), borderOpacity: op, borderLineCap: PL.LineCapStyle.Round }); break;
        case 'link': addLinkAnnot(doc, page, Pdf.V.rectToUser(page, o.x, o.y, o.w, o.h), o.url || '', pages); break;
        case 'note': addNoteAnnot(doc, page, Pdf.V.rectToUser(page, o.x, o.y, o.w, o.h), o.text || ''); break;
        case 'field-text': case 'field-date': case 'field-check': {
          form = form || doc.getForm();
          var r = Pdf.V.rectToUser(page, o.x, o.y, o.w, o.h), name = o.name || ('field' + o.id), nn = name, q = 2;
          while (true) { try { form.getField(nn); nn = name + '_' + (q++); } catch (e) { break; } }
          if (o.type === 'field-check') { var cb = form.createCheckBox(nn); cb.addToPage(page, { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1], borderWidth: 1, borderColor: PL.rgb(0.3, 0.3, 0.3) }); }
          else { var tf = form.createTextField(nn); if (o.type === 'field-date') tf.setText(''); tf.addToPage(page, { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1], borderWidth: 1, borderColor: PL.rgb(0.55, 0.55, 0.55), backgroundColor: PL.rgb(0.95, 0.96, 1) }); try { tf.setFontSize(Math.max(6, Math.min(14, (r[3] - r[1]) * 0.6))); } catch (e) { } }
          break;
        }
      }
    }
  };
  function addLinkAnnot(doc, page, r, url, pages) {
    var ctx = doc.context, a = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: r, Border: [0, 0, 0] });
    var pn = /^\s*(?:page\s*)?(\d+)\s*$/i.exec(url);
    if (pn && +pn[1] >= 1 && +pn[1] <= pages.length) a.set(PL.PDFName.of('Dest'), ctx.obj([pages[+pn[1] - 1].ref, 'Fit']));
    else {
      if (!url) return;
      if (!/^[a-z][\w+.-]*:/i.test(url)) url = (/@/.test(url) && !/\//.test(url) ? 'mailto:' : 'https://') + url;
      var act = ctx.obj({ Type: 'Action', S: 'URI' }); act.set(PL.PDFName.of('URI'), PL.PDFString.of(url)); a.set(PL.PDFName.of('A'), act);
    }
    pushAnnot(page, ctx.register(a));
  }
  function addNoteAnnot(doc, page, r, text) {
    var ctx = doc.context, a = ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: r, Name: 'Comment', Open: false, C: [1, 0.85, 0.3], F: 4 });
    a.set(PL.PDFName.of('Contents'), PL.PDFHexString.fromText(text));
    a.set(PL.PDFName.of('T'), PL.PDFHexString.fromText('CrbPDF'));
    a.set(PL.PDFName.of('M'), PL.PDFString.fromDate(new Date()));
    pushAnnot(page, ctx.register(a));
  }
  var pushAnnot = CRB.pushAnnot;

  E.ready = (async function () {
    js = await Pdf.openJs(entry);
    for (var i = 1; i <= js.numPages; i++) { var p = await js.getPage(i), vp = p.getViewport({ scale: 1 }); E.sizes.push([vp.width, vp.height]); }
    setTool(E.tool);
    fit(); await render();
    var ro = new ResizeObserver(function () { if (!root.isConnected) { ro.disconnect(); return; } var old = E.zoom; fit(); if (Math.abs(old - E.zoom) > 0.02) render(); else E.zoom = old; });
    ro.observe(stage);
  })();
  return E;
};

/* Signature pad: draw, type or upload. Resolves {bytes, mime, w, h} (PNG with transparent background) or null. */
CRB.signaturePad = function () {
  var mode = 'draw', color = '#111111';
  var tabs = el('div', { class: 'tabs' });
  var panes = {};
  var canvas = el('canvas', { class: 'sigpad', 'aria-label': 'Draw your signature here' });
  var typed = el('input', { type: 'text', class: 'field', placeholder: 'Type your name', style: { fontSize: '20px' } });
  var fontSel = el('select', { class: 'field', style: { marginTop: '8px' } });
  [['"Segoe Script","Brush Script MT","Snell Roundhand","Apple Chancery",cursive', 'Script'], ['"Lucida Handwriting","Bradley Hand","Comic Sans MS",cursive', 'Handwriting'], ['Georgia,"Times New Roman",serif', 'Serif italic'], ['Helvetica,Arial,sans-serif', 'Plain']].forEach(function (f) { fontSel.appendChild(el('option', { value: f[0] }, f[1])); });
  var prev = el('div', { style: { border: '1px solid var(--line)', borderRadius: '10px', background: '#fff', height: '110px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '8px', color: '#111', fontSize: '42px', overflow: 'hidden', whiteSpace: 'nowrap' } });
  var up = el('input', { type: 'file', accept: 'image/*', class: 'field' }), upImg = null, upPrev = el('div', { style: { marginTop: '8px', textAlign: 'center' } });
  var removeBg = el('input', { type: 'checkbox', checked: true });
  panes.draw = el('div', null, canvas, el('div', { style: { display: 'flex', gap: '8px', marginTop: '8px', alignItems: 'center', flexWrap: 'wrap' } },
    el('button', { class: 'btn sm', type: 'button', onclick: function () { clearPad(); } }, 'Clear'),
    el('span', { class: 'small mut' }, 'Ink:'), ['#111111', '#1a3fbf', '#b00020'].map(function (c, i) { return el('button', { class: 'swatch' + (i === 0 ? ' on' : ''), type: 'button', 'aria-label': ['Black', 'Blue', 'Red'][i] + ' ink', style: { background: c }, onclick: function () { color = c; var me = this; $$('.swatch', me.parentNode).forEach(function (b) { b.classList.toggle('on', b === me); }); } }); })));
  panes.type = el('div', null, typed, fontSel, prev);
  panes.upload = el('div', null, up, el('label', { class: 'chk', style: { marginTop: '8px' } }, removeBg, 'Remove white background'), upPrev);
  [['draw', 'Draw'], ['type', 'Type'], ['upload', 'Upload image']].forEach(function (t) {
    tabs.appendChild(el('button', { type: 'button', class: t[0] === mode ? 'on' : '', onclick: function () { mode = t[0]; $$('button', tabs).forEach(function (b) { b.classList.toggle('on', b === this); }, this); Object.keys(panes).forEach(function (k) { panes[k].classList.toggle('hidden', k !== mode); }); if (mode === 'draw') sizePad(); } }, t[1]));
  });
  var body = el('div', null, tabs, panes.draw, panes.type, panes.upload);
  panes.type.classList.add('hidden'); panes.upload.classList.add('hidden');
  function upd() { prev.style.fontFamily = fontSel.value; prev.textContent = typed.value || 'Your name'; prev.style.fontStyle = /Georgia/.test(fontSel.value) ? 'italic' : 'normal'; }
  typed.addEventListener('input', upd); fontSel.addEventListener('change', upd); upd();
  up.addEventListener('change', async function () { if (!up.files[0]) return; upImg = await loadImage(up.files[0]); upPrev.innerHTML = ''; upPrev.appendChild(el('img', { src: upImg.src, style: { maxWidth: '100%', maxHeight: '140px' } })); });
  var g, drawing = false, last = null, inked = false;
  function sizePad() { var r = canvas.getBoundingClientRect(); if (!r.width) return; var d = Math.min(3, devicePixelRatio || 1); if (canvas.width !== Math.round(r.width * d)) { canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d); g = canvas.getContext('2d'); g.scale(d, d); g.lineCap = 'round'; g.lineJoin = 'round'; inked = false; } }
  function clearPad() { var d = Math.min(3, devicePixelRatio || 1); g.clearRect(0, 0, canvas.width / d, canvas.height / d); inked = false; }
  function p(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); sizePad(); drawing = true; last = p(e); canvas.setPointerCapture(e.pointerId); g.fillStyle = color; g.beginPath(); g.arc(last[0], last[1], 1.3, 0, 7); g.fill(); inked = true; });
  canvas.addEventListener('pointermove', function (e) { if (!drawing) return; var q = p(e); g.strokeStyle = color; g.lineWidth = e.pressure && e.pointerType === 'pen' ? 1 + e.pressure * 3 : 2.6; g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(q[0], q[1]); g.stroke(); last = q; });
  ['pointerup', 'pointercancel'].forEach(function (ev) { canvas.addEventListener(ev, function () { drawing = false; }); });
  function trim(c) {
    var ctx = c.getContext('2d'), d = ctx.getImageData(0, 0, c.width, c.height).data, x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    var pd = 6, o = newCanvas(x1 - x0 + 1 + pd * 2, y1 - y0 + 1 + pd * 2); o.getContext('2d').drawImage(c, x0 - pd, y0 - pd, o.width, o.height, 0, 0, o.width, o.height);
    return o;
  }
  async function result() {
    var c;
    if (mode === 'draw') { if (!inked) { UI.toast('Draw your signature first.'); return undefined; } c = trim(canvas); }
    else if (mode === 'type') {
      if (!typed.value.trim()) { UI.toast('Type your name first.'); return undefined; }
      c = newCanvas(1600, 300); var x = c.getContext('2d'); x.font = (/Georgia/.test(fontSel.value) ? 'italic ' : '') + '150px ' + fontSel.value; x.fillStyle = '#111'; x.textBaseline = 'middle';
      var w = x.measureText(typed.value).width; if (w > 1560) { c.width = Math.ceil(w + 60); x = c.getContext('2d'); x.font = (/Georgia/.test(fontSel.value) ? 'italic ' : '') + '150px ' + fontSel.value; x.fillStyle = '#111'; x.textBaseline = 'middle'; }
      x.fillText(typed.value, 20, 150); c = trim(c);
    } else {
      if (!upImg) { UI.toast('Choose an image first.'); return undefined; }
      var s = Math.min(1, 1600 / upImg.naturalWidth); c = newCanvas(upImg.naturalWidth * s, upImg.naturalHeight * s); var cx = c.getContext('2d'); cx.drawImage(upImg, 0, 0, c.width, c.height);
      if (removeBg.checked) { var id = cx.getImageData(0, 0, c.width, c.height), d = id.data; for (var i = 0; i < d.length; i += 4) { var l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 215) d[i + 3] = 0; else if (l > 160) d[i + 3] = Math.round(d[i + 3] * (215 - l) / 55); } cx.putImageData(id, 0, 0); c = trim(c) || c; }
    }
    if (!c) { UI.toast('Nothing to use yet.'); return undefined; }
    return { bytes: await canvasToBytes(c, 'image/png'), mime: 'image/png', w: c.width, h: c.height };
  }
  return UI.modal({ title: 'Create your signature', body: body, dismiss: false, buttons: [{ label: 'Cancel', value: null }, { label: 'Use signature', primary: true, value: function () { return result(); } }], onOpen: function () { setTimeout(sizePad, 50); } }).then(function (v) { return v && v.then ? v : v; });
};
