'use strict';
/* App shell: menu, search, tool pages, file intake, options, results, saving on PC / phone / tablet. */
var UI = CRB.UI = {};
var CATS = [
  ['organize', 'Organize pages'], ['optimize', 'Optimize & clean'], ['to', 'Convert to PDF'], ['from', 'Convert from PDF'],
  ['edit', 'Edit & annotate'], ['layout', 'Page layout'], ['security', 'Security'], ['view', 'View & analyze'], ['create', 'Create']
];
var POPULAR = ['merge', 'split', 'compress', 'pdf-to-word', 'word-to-pdf', 'jpg-to-pdf', 'pdf-to-jpg', 'edit', 'sign', 'organize', 'protect', 'unlock'];
function T(def) {
  if (CRB.toolMap[def.id]) throw new Error('duplicate tool ' + def.id);
  def.accept = def.accept == null ? '.pdf,application/pdf' : def.accept;
  CRB.tools.push(def); CRB.toolMap[def.id] = def;
}
CRB.T = T;
var PDF_ACCEPT = '.pdf,application/pdf';
var IMG_ACCEPT = 'image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg,.heic,.heif,.avif';
var ST = { files: [], tool: null, opts: {}, results: null, carry: null, busy: false };

/* ---------- small UI pieces ---------- */
UI.toast = function (msg, ms) {
  var t = el('div', { class: 'toast', role: 'status' }, msg); document.body.appendChild(t);
  setTimeout(function () { t.remove(); }, ms || 2600);
};
UI.modal = function (o) {
  return new Promise(function (resolve) {
    var prevFocus = document.activeElement;
    var dlg = el('div', { class: 'dlg' + (o.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title || 'Dialog' });
    var wrap = el('div', { class: 'modal' }, dlg);
    function close(v) { wrap.remove(); document.removeEventListener('keydown', onKey); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(v); }
    function onKey(e) { if (e.key === 'Escape') close(null); }
    if (o.title) dlg.appendChild(el('h3', null, o.title));
    if (o.text) dlg.appendChild(el('p', null, o.text));
    if (o.body) dlg.appendChild(o.body);
    var row = el('div', { class: 'row' });
    (o.buttons || [{ label: 'OK', value: true, primary: true }]).forEach(function (b) {
      row.appendChild(el('button', { class: 'btn' + (b.primary ? ' pri' : ''), type: 'button', onclick: async function () { var v = typeof b.value === 'function' ? b.value() : b.value; if (v && typeof v.then === 'function') { this.disabled = true; try { v = await v; } finally { this.disabled = false; } } if (v !== undefined) close(v); } }, b.label));
    });
    dlg.appendChild(row);
    wrap.addEventListener('mousedown', function (e) { if (e.target === wrap && o.dismiss !== false) close(null); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    var f = dlg.querySelector('input,textarea,select') || row.lastChild; if (f) setTimeout(function () { f.focus(); }, 30);
    if (o.onOpen) o.onOpen(dlg, close);
  });
};
UI.askPassword = function (name, wrong) {
  var inp = el('input', { type: 'password', class: 'field', autocomplete: 'off', placeholder: 'Password' });
  var body = el('div', null, el('p', null, (wrong ? 'That password was not right. ' : '') + '“' + name + '” is password-protected. Enter its password to open it. The password stays on this device.'), inp);
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); body.closest('.dlg').querySelector('.btn.pri').click(); } });
  return UI.modal({ title: 'Password needed', body: body, buttons: [{ label: 'Cancel', value: null }, { label: 'Open', primary: true, value: function () { return inp.value; } }] });
};
UI.confirm = function (title, text, ok) { return UI.modal({ title: title, text: text, buttons: [{ label: 'Cancel', value: false }, { label: ok || 'OK', value: true, primary: true }] }); };

/* ---------- saving / sharing ---------- */
function cap() { return window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? window.Capacitor : null; }
function blobToB64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1]); }; r.onerror = rej; r.readAsDataURL(blob); }); }
UI.save = async function (f) {
  var C = cap();
  if (C && C.Plugins && C.Plugins.Filesystem) {
    var FS = C.Plugins.Filesystem, data = await blobToB64(f.blob);
    try {
      var name = f.name, r;
      for (var i = 2; i < 200; i++) {
        try { await FS.stat({ path: 'CrbPDF/' + name, directory: 'DOCUMENTS' }); name = baseName(f.name) + ' (' + i + ')' + (extOf(f.name) ? '.' + extOf(f.name) : ''); } catch (e) { break; }
      }
      r = await FS.writeFile({ path: 'CrbPDF/' + name, data: data, directory: 'DOCUMENTS', recursive: true });
      UI.toast('Saved to Documents/CrbPDF/' + name);
      return r;
    } catch (e) { return UI.share(f); }
  }
  var url = URL.createObjectURL(f.blob);
  var a = el('a', { href: url, download: f.name, style: 'display:none' });
  document.body.appendChild(a); a.click();
  setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 60000);
};
UI.canShare = function (f) {
  if (cap() && cap().Plugins && cap().Plugins.Share) return true;
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File([f.blob], f.name, { type: f.blob.type })] })); } catch (e) { return false; }
};
UI.share = async function (f) {
  var C = cap();
  if (C && C.Plugins && C.Plugins.Share && C.Plugins.Filesystem) {
    var w = await C.Plugins.Filesystem.writeFile({ path: f.name, data: await blobToB64(f.blob), directory: 'CACHE' });
    try { await C.Plugins.Share.share({ title: f.name, files: [w.uri], dialogTitle: 'Share ' + f.name }); } catch (e) { }
    return;
  }
  try { await navigator.share({ files: [new File([f.blob], f.name, { type: f.blob.type })], title: f.name }); }
  catch (e) { if (e && e.name !== 'AbortError') UI.save(f); }
};

/* ---------- preview ---------- */
UI.preview = async function (f) {
  var body = el('div', { style: { maxHeight: '70vh', overflow: 'auto', background: 'var(--stage)', borderRadius: '8px', padding: '10px', textAlign: 'center' } });
  var ext = extOf(f.name);
  UI.modal({ title: f.name, wide: true, body: body, buttons: [{ label: 'Close', value: true }, { label: 'Download', primary: true, value: function () { UI.save(f); } }] });
  if (ext === 'pdf') {
    var entry = { name: f.name, bytes: u8(await f.blob.arrayBuffer()) };
    try {
      var d = await Pdf.openJs(entry);
      for (var i = 1; i <= Math.min(d.numPages, 50); i++) {
        if (!body.isConnected) break;
        var p = await d.getPage(i), vp = p.getViewport({ scale: 1 });
        var w = Math.min(body.clientWidth - 20 || 600, 800), c = await Pdf.render(p, (w / vp.width) * Math.min(2, devicePixelRatio || 1));
        c.style.width = w + 'px'; c.style.maxWidth = '100%'; c.style.boxShadow = 'var(--shadow)'; c.style.margin = '0 auto 10px'; c.style.display = 'block';
        body.appendChild(c); p.cleanup();
      }
      if (d.numPages > 50) body.appendChild(el('p', { class: 'mut' }, 'Showing the first 50 of ' + d.numPages + ' pages.'));
      Pdf.closeJs(entry);
    } catch (e) { body.appendChild(el('p', { class: 'err' }, e.message)); }
  } else if (/^image\//.test(f.blob.type)) {
    var u = URL.createObjectURL(f.blob); body.appendChild(el('img', { src: u, style: { maxWidth: '100%' } }));
  } else if (/^(text|application\/json)/.test(f.blob.type) || /^(txt|md|csv|json|html|xml)$/.test(ext)) {
    body.style.textAlign = 'left';
    body.appendChild(el('pre', { class: 'text', style: { maxHeight: 'none' } }, (await f.blob.text()).slice(0, 200000)));
  } else body.appendChild(el('p', { class: 'mut' }, 'No preview for this file type. Use Download to open it in another app.'));
};

/* ---------- shell ---------- */
var app, mainEl, sideEl, searchInput;
UI.init = function () {
  app = $('#app'); app.innerHTML = '';
  searchInput = el('input', { type: 'search', placeholder: 'Search ' + CRB.tools.length + ' tools…', 'aria-label': 'Search tools', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  var clr = el('button', { class: 'clr hidden', type: 'button', 'aria-label': 'Clear search', onclick: function () { searchInput.value = ''; onSearch(); searchInput.focus(); } }, '×');
  var themeBtn = el('button', { class: 'iconbtn', id: 'themeBtn', type: 'button', 'aria-label': 'Switch light / dark', onclick: toggleTheme });
  var top = el('header', { class: 'top' }, el('div', { class: 'top-in' },
    el('button', { class: 'iconbtn', id: 'menuBtn', type: 'button', 'aria-label': 'Menu', onclick: function () { sideEl.classList.toggle('open'); } }, '☰'),
    el('button', { class: 'logo', type: 'button', onclick: function () { go('#/'); }, 'aria-label': 'CrbPDF home' }, el('img', { src: $('link[rel=icon]').href, alt: '' }), el('span', { class: 'lt' }, 'CrbPDF')),
    el('div', { class: 'search' }, svgSearch(), searchInput, clr),
    themeBtn));
  sideEl = el('nav', { class: 'side', 'aria-label': 'Categories' });
  mainEl = el('main', { class: 'main', id: 'main' });
  app.append(top, el('div', { class: 'shell' }, sideEl, mainEl));
  searchInput.addEventListener('input', function () { clr.classList.toggle('hidden', !searchInput.value); onSearch(); });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { var f = $('.tile', mainEl); if (f) { e.preventDefault(); f.click(); } }
    if (e.key === 'Escape') { searchInput.value = ''; clr.classList.add('hidden'); onSearch(); }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName) && !document.activeElement.isContentEditable) { e.preventDefault(); searchInput.focus(); searchInput.select(); }
  });
  document.addEventListener('click', function (e) { if (sideEl.classList.contains('open') && !sideEl.contains(e.target) && e.target.id !== 'menuBtn') sideEl.classList.remove('open'); });
  paintTheme(); buildSide();
  window.addEventListener('hashchange', route);
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
  route();
  Pdf.lib().catch(function () { });
};
function svgSearch() { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'; return s; }
function theme() { return document.documentElement.getAttribute('data-theme'); }
function paintTheme() {
  var d = theme() === 'dark';
  $('#themeBtn').textContent = d ? '☀' : '☾';
  var m = $('#themeColor'); if (m) m.setAttribute('content', d ? '#0b0b0b' : '#ffffff');
}
function toggleTheme() { var t = theme() === 'dark' ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('plain.theme', t); } catch (e) { } paintTheme(); }
function go(h) { if (location.hash === h) route(); else { UI._internal = true; location.hash = h; } }
UI.go = go;
function buildSide() {
  sideEl.innerHTML = '';
  sideEl.appendChild(el('h3', null, 'Categories'));
  sideEl.appendChild(el('button', { type: 'button', onclick: function () { searchInput.value = ''; go('#/'); sideEl.classList.remove('open'); window.scrollTo(0, 0); } }, 'All tools', el('span', null, String(CRB.tools.length))));
  CATS.forEach(function (c) {
    var n = CRB.tools.filter(function (t) { return t.cat === c[0]; }).length;
    sideEl.appendChild(el('button', { type: 'button', onclick: function () { sideEl.classList.remove('open'); searchInput.value = ''; if (location.hash !== '#/' && location.hash !== '') { go('#/'); setTimeout(function () { scrollToCat(c[0]); }, 60); } else { route(); scrollToCat(c[0]); } } }, c[1], el('span', null, String(n))));
  });
  sideEl.appendChild(el('p', { class: 'small mut', style: { margin: '18px 10px 0' } }, 'Private: files never leave this device. No AI. No account. Works offline.'));
}
function scrollToCat(id) { var s = document.getElementById('cat-' + id); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function route() {
  var h = location.hash || '#/';
  var m = /^#\/tool\/([\w-]+)/.exec(h);
  cleanupTool();
  if (m && CRB.toolMap[m[1]]) openTool(CRB.toolMap[m[1]]);
  else renderHome();
  window.scrollTo(0, 0);
}
function tile(t) {
  return el('button', { class: 'tile', type: 'button', onclick: function () { go('#/tool/' + t.id); } }, el('b', null, t.name), el('small', null, t.desc));
}
function recent() { try { return JSON.parse(localStorage.getItem('crbpdf.recent') || '[]').filter(function (id) { return CRB.toolMap[id]; }); } catch (e) { return []; } }
function pushRecent(id) { try { var r = recent().filter(function (x) { return x !== id; }); r.unshift(id); localStorage.setItem('crbpdf.recent', JSON.stringify(r.slice(0, 8))); } catch (e) { } }
function renderHome() {
  document.title = 'CrbPDF — ' + CRB.tools.length + ' free PDF tools';
  mainEl.innerHTML = '';
  if (searchInput.value.trim()) { onSearch(); return; }
  mainEl.appendChild(el('div', { class: 'intro' },
    el('h1', null, CRB.tools.length + ' PDF tools, all on your device'),
    el('p', null, 'Pick a tool or search for one. Your files are processed right here and are never uploaded.'),
    el('div', { class: 'pills' }, el('span', { class: 'pill' }, 'Free'), el('span', { class: 'pill' }, 'No uploads'), el('span', { class: 'pill' }, 'No AI'), el('span', { class: 'pill' }, 'Works offline'), el('span', { class: 'pill' }, 'v' + window.CRB_VERSION))));
  var rec = recent();
  if (rec.length) mainEl.appendChild(section('recent', 'Recently used', rec.map(function (id) { return CRB.toolMap[id]; })));
  mainEl.appendChild(section('popular', 'Most popular', POPULAR.map(function (id) { return CRB.toolMap[id]; }).filter(Boolean)));
  CATS.forEach(function (c) { mainEl.appendChild(section(c[0], c[1], CRB.tools.filter(function (t) { return t.cat === c[0]; }))); });
  mainEl.appendChild(el('div', { class: 'foot' }, 'CrbPDF ' + window.CRB_VERSION + ' · Everything runs locally with open-source engines (pdf.js, pdf-lib). No data is sent anywhere — the app blocks all network access. Shortcut: press / to search.'));
}
function section(id, title, tools) {
  return el('section', { class: 'cat', id: 'cat-' + id }, el('h2', null, title, el('span', null, tools.length + ' tools')), el('div', { class: 'grid' }, tools.map(tile)));
}
function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function scoreTool(t, q) {
  var name = norm(t.name), kw = norm((t.kw || '') + ' ' + t.id.replace(/-/g, ' ')), d = norm(t.desc), cat = norm((CATS.find(function (c) { return c[0] === t.cat; }) || [])[1] || '');
  var words = q.split(/\s+/).filter(Boolean), s = 0;
  if (name === q) s += 100; if (name.indexOf(q) === 0) s += 50; if (name.indexOf(q) >= 0) s += 30;
  for (var i = 0; i < words.length; i++) {
    var w = words[i], hit = 0;
    if (name.indexOf(w) >= 0) hit = 12; else if (kw.indexOf(w) >= 0) hit = 8; else if (cat.indexOf(w) >= 0) hit = 4; else if (d.indexOf(w) >= 0) hit = 3;
    else if (w.length > 3 && fuzzy(name + ' ' + kw, w)) hit = 2;
    if (!hit) return 0;
    s += hit;
  }
  return s;
}
function fuzzy(hay, w) { // allow one typo
  var parts = hay.split(/[^a-z0-9]+/);
  return parts.some(function (p) { if (Math.abs(p.length - w.length) > 1) return false; var e = 0, i = 0, j = 0; while (i < p.length && j < w.length) { if (p[i] === w[j]) { i++; j++; } else { e++; if (e > 1) return false; if (p.length > w.length) i++; else if (w.length > p.length) j++; else { i++; j++; } } } return e + (p.length - i) + (w.length - j) <= 1; });
}
function onSearch() {
  var q = norm(searchInput.value.trim());
  if (/^#\/tool\//.test(location.hash) && q) { history.replaceState(null, '', '#/'); cleanupTool(); }
  if (!q) { renderHome(); return; }
  var res = CRB.tools.map(function (t) { return [t, scoreTool(t, q)]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; });
  mainEl.innerHTML = '';
  mainEl.appendChild(el('div', { class: 'cat' }, el('h2', null, 'Results', el('span', null, res.length + ' tool' + (res.length === 1 ? '' : 's') + ' for “' + searchInput.value.trim() + '”')),
    res.length ? el('div', { class: 'grid' }, res.map(function (x) { return tile(x[0]); })) : el('div', { class: 'empty' }, 'No tool matches. Try a simpler word like “merge”, “image”, “word”, “password” or “rotate”.')));
}

/* ---------- tool page ---------- */
var toolCleanup = [];
function cleanupTool() {
  toolCleanup.forEach(function (f) { try { f(); } catch (e) { } }); toolCleanup = [];
  ST.files.forEach(function (f) { Pdf.closeJs(f); if (f.thumbUrl) URL.revokeObjectURL(f.thumbUrl); });
  ST.files = []; ST.tool = null; ST.results = null; ST.busy = false;
}
UI.onLeave = function (f) { toolCleanup.push(f); };
function openTool(t) {
  ST.tool = t; ST.opts = {};
  pushRecent(t.id);
  document.title = t.name + ' — CrbPDF';
  mainEl.innerHTML = '';
  var root = el('div', { class: 'tool' });
  root.append(
    el('button', { class: 'back', type: 'button', onclick: function () { if (UI._internal) history.back(); else go('#/'); } }, '← All tools'),
    el('h1', null, t.name), el('p', { class: 'desc' }, t.long || t.desc),
    el('div', { class: 'priv' }, '🔒 Processed on this device — nothing is uploaded.'));
  mainEl.appendChild(root);
  var view = buildToolView(t, root);
  if (t.ui) {
    Promise.resolve(t.ui(view)).catch(function (e) { showError(view, e); });
  }
  if (ST.carry) {
    var carry = ST.carry; ST.carry = null;
    view.addFiles(carry.map(function (f) { return new File([f.blob], f.name, { type: f.blob.type }); }));
  }
}

/* Builds the standard tool UI. Custom tools get the same helpers through `view`. */
function buildToolView(t, root) {
  var view = { root: root, tool: t, files: ST.files, opts: ST.opts };
  var drop = null, list = null, optsEl = null, runRow = null, prog = null, out = null, runBtn = null, fileInput = null;
  view.fileList = function () { return ST.files; };
  if (!t.noFile) {
    fileInput = el('input', { type: 'file', accept: t.accept, multiple: !!t.multiple, style: 'display:none' });
    fileInput.addEventListener('change', function () { if (fileInput.files.length) view.addFiles(Array.from(fileInput.files)); fileInput.value = ''; });
    var btns = el('div', { class: 'btns' }, el('button', { class: 'btn pri big', type: 'button', onclick: function () { fileInput.click(); } }, t.multiple ? 'Choose files' : 'Choose file'));
    if (t.camera) {
      var cam = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none' });
      cam.addEventListener('change', function () { if (cam.files.length) view.addFiles(Array.from(cam.files)); cam.value = ''; });
      btns.appendChild(el('button', { class: 'btn big', type: 'button', onclick: function () { cam.click(); } }, '📷 Take photo'));
      root.appendChild(cam);
    }
    drop = el('div', { class: 'drop' }, btns, el('p', null, (isMobile() ? '' : 'or drop ' + (t.multiple ? 'files' : 'a file') + ' here · ') + acceptLabel(t)));
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) view.addFiles(Array.from(e.dataTransfer.files)); });
    list = el('ul', { class: 'files', 'aria-label': 'Selected files' });
    root.append(fileInput, drop, list);
  }
  view.body = el('div'); root.appendChild(view.body);
  if (!t.ui) {
    optsEl = el('div', { class: 'opts' });
    runBtn = el('button', { class: 'btn pri big', type: 'button', onclick: function () { view.run(); } }, t.action || t.name);
    runRow = el('div', { class: 'run' }, runBtn);
    root.append(optsEl, runRow);
  }
  prog = el('div', { class: 'prog', 'aria-live': 'polite' }, el('div', { class: 'bar' }, el('i')), el('small'));
  out = el('div', { class: 'out' });
  root.append(prog, out);
  view.out = out;

  view.addFiles = async function (files) {
    var accepted = files.filter(function (f) { return acceptOk(t, f); });
    if (accepted.length < files.length) UI.toast((files.length - accepted.length) + ' file' + (files.length - accepted.length > 1 ? 's' : '') + ' skipped — wrong type for this tool.');
    if (!t.multiple) { ST.files.forEach(function (f) { Pdf.closeJs(f); }); ST.files.length = 0; accepted = accepted.slice(0, 1); }
    for (var i = 0; i < accepted.length; i++) {
      var f = accepted[i];
      var entry = { id: Math.random().toString(36).slice(2), file: f, name: f.name || ('file' + (i + 1)), size: f.size, type: f.type, bytes: null, kind: kindOf(f) };
      try { entry.bytes = await readBytes(f); } catch (e) { UI.toast('Could not read ' + f.name); continue; }
      ST.files.push(entry);
    }
    out.innerHTML = '';
    view.renderFiles();
    if (t.onFiles) { try { await t.onFiles(ST.files, view); } catch (e) { if (!e.cancel) showError(out, e); } }
    view.renderOpts();
  };
  view.renderFiles = function () {
    if (!list) return;
    list.innerHTML = '';
    if (drop) drop.querySelector('.btn.pri').textContent = ST.files.length ? (t.multiple ? 'Add more files' : 'Choose another file') : (t.multiple ? 'Choose files' : 'Choose file');
    ST.files.forEach(function (f, i) {
      var th = el('div', { class: 'th' }, extOf(f.name).toUpperCase() || 'FILE');
      var info = el('small', null, fmtSize(f.size));
      var li = el('li', { class: 'file', 'data-id': f.id },
        t.multiple && ST.files.length > 1 ? el('span', { class: 'handle', title: 'Drag to reorder', 'aria-hidden': 'true' }, '⠿') : null,
        th, el('div', { class: 'nm' }, el('b', { title: f.name }, f.name), info),
        el('div', { class: 'ac' },
          t.multiple && ST.files.length > 1 ? el('button', { type: 'button', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: function () { move(i, i - 1); } }, '↑') : null,
          t.multiple && ST.files.length > 1 ? el('button', { type: 'button', title: 'Move down', 'aria-label': 'Move down', disabled: i === ST.files.length - 1, onclick: function () { move(i, i + 1); } }, '↓') : null,
          el('button', { type: 'button', title: 'Remove', 'aria-label': 'Remove ' + f.name, onclick: function () { Pdf.closeJs(f); ST.files.splice(ST.files.indexOf(f), 1); view.renderFiles(); view.renderOpts(); if (t.onFiles) t.onFiles(ST.files, view); } }, '✕')));
      list.appendChild(li);
      fillThumb(f, th, info);
      var h = $('.handle', li); if (h) dragSort(h, li, list, function (from, to) { move(from, to); });
    });
  };
  function move(a, b) { if (b < 0 || b >= ST.files.length) return; var x = ST.files.splice(a, 1)[0]; ST.files.splice(b, 0, x); view.renderFiles(); }
  async function fillThumb(f, th, info) {
    try {
      if (f.kind === 'pdf') {
        var d = await Pdf.openJs(f);
        info.textContent = fmtSize(f.size) + ' · ' + d.numPages + ' page' + (d.numPages === 1 ? '' : 's');
        var c = await Pdf.thumb(f, 0, 42, 54); th.innerHTML = ''; th.appendChild(c);
        view.renderOpts(true);
      } else if (f.kind === 'image' && !/heic|heif/i.test(f.name)) {
        if (!f.thumbUrl) f.thumbUrl = URL.createObjectURL(new Blob([f.bytes], { type: f.type || mimeOf(f.name) }));
        th.innerHTML = ''; th.appendChild(el('img', { src: f.thumbUrl, alt: '' }));
      }
    } catch (e) { if (e && e.cancel) { UI.toast('Removed ' + f.name + ' (no password given).'); ST.files.splice(ST.files.indexOf(f), 1); view.renderFiles(); } else info.textContent = fmtSize(f.size) + ' · ' + (e.message || 'unreadable').slice(0, 80); }
  }

  /* options */
  view.renderOpts = function (keepValues) {
    if (!optsEl) return;
    var defs = typeof t.opts === 'function' ? t.opts(ST.files, ST.opts) : (t.opts || []);
    defs.forEach(function (d) { if (!(d.k in ST.opts)) ST.opts[d.k] = typeof d.def === 'function' ? d.def(ST.files) : d.def; });
    optsEl.innerHTML = '';
    defs.forEach(function (d) {
      if (d.show && !d.show(ST.opts, ST.files)) return;
      optsEl.appendChild(optControl(d, ST.opts, function () { view.renderOpts(true); }));
    });
  };
  view.setOpt = function (k, v) { ST.opts[k] = v; view.renderOpts(true); };
  view.progress = function (f, msg) {
    prog.classList.add('on');
    $('i', prog).style.width = Math.round(clamp(f || 0, 0, 1) * 100) + '%';
    $('small', prog).textContent = msg || (Math.round((f || 0) * 100) + '%');
  };
  view.done = function () { prog.classList.remove('on'); };
  view.busy = function (b) { ST.busy = b; if (runBtn) { runBtn.disabled = b; runBtn.textContent = b ? 'Working…' : (t.action || t.name); } };
  view.run = async function () {
    if (ST.busy) return;
    out.innerHTML = '';
    var min = t.min != null ? t.min : (t.noFile ? 0 : 1);
    if (ST.files.length < min) { showError(out, new Error(min > 1 ? 'Add at least ' + min + ' files first.' : 'Choose a file first.')); return; }
    view.busy(true); view.progress(0, 'Starting…');
    var t0 = Date.now();
    try {
      await wait2();
      var res = await t.run(ST.files, ST.opts, view);
      view.done();
      if (res) view.showResults(res, Date.now() - t0);
    } catch (e) { view.done(); if (!e.cancel) { console.error(e); showError(out, e); } }
    finally { view.busy(false); }
  };
  view.showResults = function (res, ms) {
    out.innerHTML = '';
    if (Array.isArray(res)) res = { files: res };
    var box = el('div', { class: 'res' });
    var files = res.files || [];
    box.appendChild(el('h3', null, res.title || (files.length ? 'Done' + (ms ? ' in ' + (ms / 1000).toFixed(1) + ' s' : '') : 'Result')));
    if (res.note) box.appendChild(el('p', { class: 'note' }, res.note));
    if (res.el) box.appendChild(res.el);
    if (files.length) {
      var ul = el('ul');
      files.forEach(function (f) {
        ul.appendChild(el('li', null, el('span', { class: 'n', title: f.name }, f.name), el('span', { class: 's' }, fmtSize(f.blob.size)),
          el('button', { class: 'btn sm', type: 'button', onclick: function () { UI.preview(f); } }, 'View'),
          UI.canShare(f) ? el('button', { class: 'btn sm', type: 'button', onclick: function () { UI.share(f); } }, 'Share') : null,
          el('button', { class: 'btn sm pri', type: 'button', onclick: function () { UI.save(f); } }, 'Download')));
      });
      box.appendChild(ul);
      var all = el('div', { class: 'all' });
      if (files.length > 1) all.appendChild(el('button', { class: 'btn pri', type: 'button', onclick: async function () { this.disabled = true; var z = await zipFiles(files); this.disabled = false; UI.save(outFile((res.zipName || baseName(files[0].name)) + '.zip', z)); } }, 'Download all (.zip)'));
      var next = el('select', { class: 'field', style: { width: 'auto', minHeight: '40px' }, 'aria-label': 'Continue with another tool' });
      next.appendChild(el('option', { value: '' }, 'Continue with another tool…'));
      var compatible = CRB.tools.filter(function (x) { return x !== t && !x.noFile && files.every(function (f) { return acceptOk(x, f); }) && (x.multiple || files.length === 1); });
      CATS.forEach(function (c) { var g = el('optgroup', { label: c[1] }); compatible.filter(function (x) { return x.cat === c[0]; }).forEach(function (x) { g.appendChild(el('option', { value: x.id }, x.name)); }); if (g.children.length) next.appendChild(g); });
      next.addEventListener('change', function () { if (!next.value) return; ST.carry = files; go('#/tool/' + next.value); });
      if (compatible.length) all.appendChild(next);
      box.appendChild(all);
    }
    out.appendChild(box);
    setTimeout(function () { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 50);
  };
  view.renderOpts();
  return view;
}
UI.buildToolView = buildToolView;
function showError(where, e) {
  var msg = (e && e.message) || String(e);
  if (/out of memory|allocation|Array buffer allocation/i.test(msg)) msg = 'This device ran out of memory for this file. Try fewer pages, a lower quality setting, or a computer.';
  where.innerHTML = ''; where.appendChild(el('div', { class: 'msg e', role: 'alert' }, msg));
}
UI.showError = showError;
function kindOf(f) {
  var e = extOf(f.name), t = f.type || '';
  if (e === 'pdf' || t === 'application/pdf') return 'pdf';
  if (/^image\//.test(t) || /^(jpe?g|png|webp|gif|bmp|svg|heic|heif|avif)$/.test(e)) return 'image';
  return e || 'other';
}
function acceptOk(t, f) {
  if (!t.accept || t.accept === '*') return true;
  var e = '.' + extOf(f.name), type = (f.type || (f.blob && f.blob.type) || '').toLowerCase();
  return t.accept.split(',').some(function (a) {
    a = a.trim().toLowerCase();
    if (a[0] === '.') return e === a;
    if (/\/\*$/.test(a)) return type.indexOf(a.slice(0, -1)) === 0;
    return type === a;
  });
}
UI.acceptOk = acceptOk;
function acceptLabel(t) {
  if (t.acceptLabel) return t.acceptLabel;
  var a = t.accept;
  if (a === PDF_ACCEPT) return t.multiple ? 'PDF files' : 'PDF file';
  if (a === IMG_ACCEPT) return 'JPG, PNG, WEBP, GIF, BMP, SVG' + (isIOS() ? ', HEIC' : '');
  if (a === '*') return 'any file';
  return a.split(',').filter(function (x) { return x[0] === '.'; }).map(function (x) { return x.slice(1).toUpperCase(); }).join(', ');
}

/* drag-to-reorder for list items (mouse + touch) */
function dragSort(handle, item, container, onMove) {
  handle.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    var items = $$('.file', container), from = items.indexOf(item), to = from;
    item.classList.add('dragging');
    function mv(ev) {
      var over = document.elementFromPoint(ev.clientX, ev.clientY), li = over && over.closest('.file');
      if (li && li.parentNode === container) to = $$('.file', container).indexOf(li);
      $$('.file', container).forEach(function (x, i) { x.style.borderColor = i === to && to !== from ? 'var(--fg)' : ''; });
    }
    function up() { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); item.classList.remove('dragging'); if (to !== from) onMove(from, to); else $$('.file', container).forEach(function (x) { x.style.borderColor = ''; }); }
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
}
UI.dragSort = dragSort;

/* ---------- option controls ---------- */
function optControl(d, o, rerender) {
  var id = 'o_' + d.k, wrap = el('div', { class: 'opt' + (d.wide ? ' wide' : '') });
  var set = function (v, re) { o[d.k] = v; if (d.onChange) d.onChange(v, o); if (re || d.rerender !== false) rerender(); };
  var lbl = d.label ? el('label', { for: id }, d.label) : null;
  var c;
  switch (d.type) {
    case 'select':
      c = el('select', { id: id });
      d.options.forEach(function (op) { c.appendChild(el('option', { value: op[0] }, op[1])); });
      c.value = o[d.k]; c.addEventListener('change', function () { set(c.value); });
      wrap.append(lbl, c); break;
    case 'seg':
      lbl = el('div', { class: 'lbl' }, d.label);
      c = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': d.label });
      d.options.forEach(function (op) {
        var r = el('input', { type: 'radio', name: id, value: op[0], checked: String(o[d.k]) === String(op[0]) });
        var l = el('label', { class: String(o[d.k]) === String(op[0]) ? 'on' : '' }, r, op[1]);
        r.addEventListener('change', function () { set(typeof d.def === 'number' ? +op[0] : op[0]); });
        c.appendChild(l);
      });
      wrap.append(lbl, c); break;
    case 'check':
      c = el('input', { type: 'checkbox', id: id, checked: !!o[d.k] });
      c.addEventListener('change', function () { set(c.checked); });
      wrap.append(el('label', { class: 'chk' }, c, d.label)); lbl = null; break;
    case 'range':
      var vv = el('span', { class: 'rangev' }, fmtR(d, o[d.k]));
      lbl = el('label', { for: id }, d.label + ' ', vv);
      c = el('input', { type: 'range', id: id, min: d.min, max: d.max, step: d.step || 1, value: o[d.k] });
      c.addEventListener('input', function () { o[d.k] = +c.value; vv.textContent = fmtR(d, +c.value); });
      c.addEventListener('change', function () { set(+c.value, false); });
      wrap.append(lbl, c); break;
    case 'color':
      c = el('input', { type: 'color', id: id, value: o[d.k] });
      c.addEventListener('input', function () { o[d.k] = c.value; });
      wrap.append(lbl, c); break;
    case 'textarea':
      c = el('textarea', { id: id, placeholder: d.placeholder || '', rows: d.rows || 6, spellcheck: d.spell ? 'true' : 'false' });
      c.value = o[d.k] || ''; c.addEventListener('input', function () { o[d.k] = c.value; });
      wrap.append(lbl, c); wrap.classList.add('wide'); break;
    case 'number':
      c = el('input', { type: 'number', id: id, min: d.min, max: d.max, step: d.step || 'any', value: o[d.k], inputmode: 'decimal' });
      c.addEventListener('input', function () { o[d.k] = c.value === '' ? '' : +c.value; });
      c.addEventListener('change', function () { if (d.min != null && o[d.k] !== '' && o[d.k] < d.min) { o[d.k] = d.min; c.value = d.min; } if (d.max != null && o[d.k] > d.max) { o[d.k] = d.max; c.value = d.max; } if (d.rerender) rerender(); });
      wrap.append(lbl, c); break;
    case 'file':
      var fi = el('input', { type: 'file', accept: d.accept || '*', multiple: !!d.multiple, style: 'display:none' });
      var label = function () { var v = o[d.k]; if (!v || (Array.isArray(v) && !v.length)) return 'No file chosen'; return Array.isArray(v) ? v.map(function (x) { return x.name; }).join(', ') : v.name; };
      var name = el('span', { class: 'small mut' }, label());
      fi.addEventListener('change', async function () {
        var fl = Array.from(fi.files); if (!fl.length) return;
        var vals = []; for (var q = 0; q < fl.length; q++) vals.push({ name: fl[q].name, bytes: await readBytes(fl[q]), type: fl[q].type });
        o[d.k] = d.multiple ? (o[d.k] || []).concat(vals) : vals[0];
        name.textContent = label(); fi.value = ''; if (d.onChange) d.onChange(o[d.k], o);
      });
      lbl = el('div', { class: 'lbl' }, d.label);
      wrap.append(lbl, el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, el('button', { class: 'btn sm', type: 'button', onclick: function () { fi.click(); } }, 'Choose…'), name), fi); break;
    case 'info':
      wrap.classList.add('wide'); wrap.append(el('div', { class: 'help', style: { fontSize: '13px' } }, typeof d.text === 'function' ? d.text(o, ST.files) : d.text)); break;
    default: // text, password, pages, url, date
      c = el('input', { type: d.type === 'password' ? 'password' : d.type === 'date' ? 'date' : d.type === 'url' ? 'url' : 'text', id: id, placeholder: d.placeholder || (d.type === 'pages' ? 'e.g. 1-3, 5, 8-last' : ''), autocomplete: 'off', spellcheck: 'false' });
      c.value = o[d.k] == null ? '' : o[d.k];
      c.addEventListener('input', function () { o[d.k] = c.value; });
      wrap.append(lbl, c);
  }
  var help = typeof d.help === 'function' ? d.help(o, ST.files) : d.help;
  if (d.type === 'pages' && !help) { var n = ST.files[0] && ST.files[0].pages; help = n ? 'This document has ' + n + ' page' + (n === 1 ? '' : 's') + '. Leave empty for all.' : 'Leave empty for all pages.'; }
  if (help) wrap.appendChild(el('div', { class: 'help' }, help));
  return wrap;
}
function fmtR(d, v) { return d.fmt ? d.fmt(v) : v + (d.unit || ''); }
UI.optControl = optControl;

/* Shared helpers used by many tools */
UI.pdfOut = async function (doc, name, opt) { return outFile(name, await Pdf.save(doc, opt)); };
UI.need = function (files, n) { if (files.length < n) throw new Error(n > 1 ? 'Add at least ' + n + ' files.' : 'Choose a file first.'); };
CRB.PDF_ACCEPT = PDF_ACCEPT; CRB.IMG_ACCEPT = IMG_ACCEPT;
