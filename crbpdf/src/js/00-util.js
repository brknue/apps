'use strict';
/* CrbPDF — shared helpers. Everything runs locally; nothing here touches the network. */
var CRB = window.CRB = { tools: [], toolMap: {} };
var PL = window.PDFLib;

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function el(tag, attrs) {
  var e = document.createElement(tag);
  if (attrs) for (var k in attrs) {
    var v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k in e && typeof v !== 'string' && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (var i = 2; i < arguments.length; i++) appendKids(e, arguments[i]);
  return e;
}
function appendKids(e, k) {
  if (k == null || k === false) return;
  if (Array.isArray(k)) { k.forEach(function (x) { appendKids(e, x); }); return; }
  e.append(k.nodeType ? k : String(k));
}
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function fmtSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  return (n / 1048576).toFixed(n < 10485760 ? 2 : 1) + ' MB';
}
function baseName(name) { return String(name || 'file').replace(/\.[^.\/\\]+$/, '') || 'file'; }
function extOf(name) { var m = /\.([^.\/\\]+)$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
function safeName(s) { return String(s).replace(/[\\\/:*?"<>|\x00-\x1f]+/g, '_').slice(0, 150) || 'file'; }
function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function isMobile() { return isIOS() || /Android/i.test(navigator.userAgent); }
var MAX_CANVAS_AREA = isMobile() ? 16000000 : 40000000;
var MAX_CANVAS_DIM = isIOS() ? 4096 * 2 : 16000;
/* Pick a render scale that keeps a canvas inside device limits. */
function safeScale(w, h, scale) {
  var s = scale;
  if (w * s * h * s > MAX_CANVAS_AREA) s = Math.sqrt(MAX_CANVAS_AREA / (w * h));
  if (w * s > MAX_CANVAS_DIM) s = MAX_CANVAS_DIM / w;
  if (h * s > MAX_CANVAS_DIM) s = MAX_CANVAS_DIM / h;
  return s;
}

var MIME = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml',
  txt: 'text/plain', html: 'text/html', md: 'text/markdown', csv: 'text/csv', json: 'application/json', xml: 'application/xml',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', epub: 'application/epub+zip'
};
function mimeOf(name) { return MIME[extOf(name)] || 'application/octet-stream'; }

function readBytes(file) {
  if (file.arrayBuffer) return file.arrayBuffer().then(function (b) { return new Uint8Array(b); });
  return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(new Uint8Array(r.result)); }; r.onerror = rej; r.readAsArrayBuffer(file); });
}
function readText(file) { return readBytes(file).then(decodeText); }
function decodeText(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\ufeff/, ''); }
  catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
}
function u8(x) { return x instanceof Uint8Array ? x : new Uint8Array(x); }
function concatBytes(arr) {
  var n = 0; arr.forEach(function (a) { n += a.length; });
  var out = new Uint8Array(n), o = 0;
  arr.forEach(function (a) { out.set(a, o); o += a.length; });
  return out;
}
function strBytes(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
function bytesHex(b) { var s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
function hexBytes(h) { h = h.replace(/[^0-9a-f]/gi, ''); if (h.length % 2) h += '0'; var b = new Uint8Array(h.length / 2); for (var i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; }
function randomBytes(n) { var b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
function b64ToBytes(b64) { var s = atob(b64), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

function mm2pt(mm) { return mm * 72 / 25.4; }
function pt2mm(pt) { return pt * 25.4 / 72; }
var PAGE_SIZES = {
  A3: [841.89, 1190.55], A4: [595.28, 841.89], A5: [419.53, 595.28], A6: [297.64, 419.53],
  B4: [708.66, 1000.63], B5: [498.9, 708.66], Letter: [612, 792], Legal: [612, 1008], Tabloid: [792, 1224], Executive: [522, 756]
};
function pageSizeOptions(extra) {
  var o = (extra || []).slice();
  Object.keys(PAGE_SIZES).forEach(function (k) { o.push([k, k + ' (' + Math.round(pt2mm(PAGE_SIZES[k][0])) + '×' + Math.round(pt2mm(PAGE_SIZES[k][1])) + ' mm)']); });
  return o;
}
function hexToRgb(hex) {
  var m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex || '#000000');
  var h = m ? m[1] : '000000';
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return { r: parseInt(h.substr(0, 2), 16) / 255, g: parseInt(h.substr(2, 2), 16) / 255, b: parseInt(h.substr(4, 2), 16) / 255 };
}
function pdfColor(hex) { var c = hexToRgb(hex); return PL.rgb(c.r, c.g, c.b); }

/* ---- page ranges ---------------------------------------------------- */
/* "1-3, 5, 8-", "odd", "even", "last", "all". Returns 0-based indices in the order given. */
function parsePages(str, total, opt) {
  opt = opt || {};
  var s = String(str == null ? '' : str).trim().toLowerCase();
  if (!s || s === 'all' || s === '*') return range(0, total);
  s = s.replace(/\s*([-–—:])\s*/g, '$1');
  var out = [];
  s.split(/[,;]+|\s+(?=\d|last|odd|even)/).forEach(function (tok) {
    tok = tok.trim(); if (!tok) return;
    if (tok === 'odd') { for (var i = 0; i < total; i += 2) out.push(i); return; }
    if (tok === 'even') { for (var j = 1; j < total; j += 2) out.push(j); return; }
    if (tok === 'all') { out = out.concat(range(0, total)); return; }
    tok = tok.replace(/last|end|z/g, String(total));
    var m = /^(\d*)\s*[-–—:]\s*(\d*)$/.exec(tok);
    if (m) {
      var a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : total;
      check(a); check(b);
      if (a <= b) for (var k = a; k <= b; k++) out.push(k - 1); else for (var q = a; q >= b; q--) out.push(q - 1);
      return;
    }
    if (/^\d+$/.test(tok)) { check(+tok); out.push(+tok - 1); return; }
    throw new Error('Could not read the page range “' + tok + '”. Use something like 1-3, 5, 8-last.');
  });
  function check(n) { if (n < 1 || n > total) throw new Error('Page ' + n + ' does not exist — this document has ' + total + ' page' + (total === 1 ? '' : 's') + '.'); }
  if (opt.unique) { var seen = {}; out = out.filter(function (i) { if (seen[i]) return false; seen[i] = 1; return true; }); }
  if (opt.sorted) out.sort(function (a, b) { return a - b; });
  if (!out.length) throw new Error('No pages selected.');
  return out;
}
/* "1-3, 4-6, 7" -> [[0,1,2],[3,4,5],[6]] */
function parseGroups(str, total) {
  var s = String(str || '').trim();
  if (!s) throw new Error('Enter at least one range, for example 1-3, 4-6.');
  return s.split(/[,;]+/).map(function (part) { return parsePages(part, total); });
}
function range(a, b) { var r = []; for (var i = a; i < b; i++) r.push(i); return r; }
function setOf(arr) { var o = {}; arr.forEach(function (i) { o[i] = true; }); return o; }

/* ---- images --------------------------------------------------------- */
function loadImage(src) {
  return new Promise(function (res, rej) {
    var url = typeof src === 'string' ? src : URL.createObjectURL(src);
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () { res(img); if (typeof src !== 'string') setTimeout(function () { URL.revokeObjectURL(url); }, 2000); };
    img.onerror = function () { rej(new Error('This image could not be read by your browser.')); };
    img.src = url;
  });
}
function canvasToBlob(canvas, type, q) {
  return new Promise(function (res, rej) {
    if (canvas.toBlob) canvas.toBlob(function (b) { b ? res(b) : rej(new Error('Could not encode image (it may be too large for this device).')); }, type || 'image/png', q);
    else { try { var d = canvas.toDataURL(type, q); res(new Blob([b64ToBytes(d.split(',')[1])], { type: type })); } catch (e) { rej(e); } }
  });
}
function canvasToBytes(canvas, type, q) { return canvasToBlob(canvas, type, q).then(function (b) { return b.arrayBuffer(); }).then(u8); }
function newCanvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function freeCanvas(c) { if (c) { c.width = 1; c.height = 1; } }
/* JPEG EXIF orientation (1 = normal). */
function jpegOrientation(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8) return 1;
  var o = 2;
  while (o + 4 < b.length) {
    if (b[o] !== 0xFF) return 1;
    var mk = b[o + 1], len = (b[o + 2] << 8) | b[o + 3];
    if (mk === 0xE1 && b[o + 4] === 0x45 && b[o + 5] === 0x78 && b[o + 6] === 0x69 && b[o + 7] === 0x66) {
      var t = o + 10, le = b[t] === 0x49;
      var r16 = function (p) { return le ? b[p] | (b[p + 1] << 8) : (b[p] << 8) | b[p + 1]; };
      var r32 = function (p) { return le ? (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0 : ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; };
      var ifd = t + r32(t + 4), n = r16(ifd);
      for (var i = 0; i < n; i++) { var e = ifd + 2 + i * 12; if (r16(e) === 0x0112) return r16(e + 8) || 1; }
      return 1;
    }
    if (mk === 0xDA) return 1;
    o += 2 + len;
  }
  return 1;
}
/* Embed any browser-readable image into a pdf-lib document. Returns {img, width, height}. */
async function embedAnyImage(doc, bytes, name, opt) {
  opt = opt || {};
  var ext = extOf(name);
  var isJpg = bytes[0] === 0xFF && bytes[1] === 0xD8;
  var isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  if (isJpg && !opt.filter && jpegOrientation(bytes) === 1) {
    try { var j = await doc.embedJpg(bytes); return { img: j, width: j.width, height: j.height }; } catch (e) { /* fall through */ }
  }
  if (isPng && !opt.filter) {
    try { var p = await doc.embedPng(bytes); return { img: p, width: p.width, height: p.height }; } catch (e) { /* fall through */ }
  }
  var im = await loadImage(new Blob([bytes], { type: MIME[ext] || (isJpg ? 'image/jpeg' : isPng ? 'image/png' : '') }));
  var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
  if (!w || !h) { w = 1000; h = 1000; }
  var s = Math.min(1, safeScale(w, h, opt.maxScale || 1));
  if (ext === 'svg' && opt.svgScale) s = safeScale(w, h, opt.svgScale);
  var c = newCanvas(w * s, h * s), g = c.getContext('2d');
  if (opt.background || opt.filter) { g.fillStyle = opt.background || '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(im, 0, 0, c.width, c.height);
  if (opt.filter) opt.filter(g, c.width, c.height);
  var out;
  if (opt.jpeg || isJpg) out = await doc.embedJpg(await canvasToBytes(c, 'image/jpeg', opt.quality || 0.92));
  else out = await doc.embedPng(await canvasToBytes(c, 'image/png'));
  freeCanvas(c);
  return { img: out, width: w, height: h };
}

/* ---- pixel filters (shared by scan / grayscale / b&w / invert) ---- */
var Px = {
  gray: function (d) { for (var i = 0; i < d.length; i += 4) { var y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y; } },
  invert: function (d) { for (var i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } },
  threshold: function (d, t) { for (var i = 0; i < d.length; i += 4) { var y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y > t ? 255 : 0; } },
  /* Otsu's method — picks a good black/white split automatically. */
  otsu: function (d) {
    var hist = new Array(256).fill(0), n = 0;
    for (var i = 0; i < d.length; i += 4) { hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++; n++; }
    var sum = 0; for (var t = 0; t < 256; t++) sum += t * hist[t];
    var sB = 0, wB = 0, best = 0, thr = 128;
    for (var k = 0; k < 256; k++) { wB += hist[k]; if (!wB) continue; var wF = n - wB; if (!wF) break; sB += k * hist[k]; var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; thr = k; } }
    return thr;
  },
  /* Stretch contrast using the 1st/99th percentile — used by "Enhance" in scans. */
  autoContrast: function (d) {
    var hist = new Array(256).fill(0), n = d.length / 4;
    for (var i = 0; i < d.length; i += 4) hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++;
    var lo = 0, hi = 255, acc = 0;
    for (lo = 0; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.01) break; }
    acc = 0; for (hi = 255; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.01) break; }
    if (hi - lo < 10) return;
    var sc = 255 / (hi - lo);
    for (var j = 0; j < d.length; j += 4) for (var c = 0; c < 3; c++) d[j + c] = clamp((d[j + c] - lo) * sc, 0, 255);
  },
  /* Document-scan look: whiten paper, keep ink. */
  scan: function (d, w, h) {
    Px.autoContrast(d);
    for (var i = 0; i < d.length; i += 4) {
      var y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (y > 200) { d[i] = d[i + 1] = d[i + 2] = 255; }
      else { var f = 0.85; d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; }
    }
  }
};
function applyFilter(ctx, w, h, fn, arg) { var id = ctx.getImageData(0, 0, w, h); fn(id.data, arg, w, h); ctx.putImageData(id, 0, 0); }

/* ---- zip / output -------------------------------------------------- */
async function zipFiles(files, onProg) {
  var z = new JSZip(), used = {};
  files.forEach(function (f) {
    var n = f.name, i = 1; while (used[n.toLowerCase()]) { n = baseName(f.name) + ' (' + (++i) + ')' + (extOf(f.name) ? '.' + extOf(f.name) : ''); }
    used[n.toLowerCase()] = 1;
    z.file(n, f.blob);
  });
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } }, function (m) { if (onProg) onProg(m.percent / 100); });
}
function outFile(name, data, type) {
  var blob = data instanceof Blob ? data : new Blob([data], { type: type || mimeOf(name) });
  return { name: safeName(name), blob: blob, size: blob.size };
}
function dateStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2); }
function wait2() { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); }
