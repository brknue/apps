'use strict';
/* SECURITY tools */
var PERM_OPTS = [{ k: 'p_print', type: 'check', label: 'Allow printing', def: true }, { k: 'p_copy', type: 'check', label: 'Allow copying text & images', def: true }, { k: 'p_modify', type: 'check', label: 'Allow editing', def: true },
  { k: 'p_annotate', type: 'check', label: 'Allow comments', def: true }, { k: 'p_fill', type: 'check', label: 'Allow filling forms', def: true }, { k: 'p_assemble', type: 'check', label: 'Allow adding / removing pages', def: true }];
function permsFrom(o) { return { print: o.p_print, printHigh: o.p_print, copy: o.p_copy, access: true, modify: o.p_modify, annotate: o.p_annotate, fill: o.p_fill || o.p_annotate, assemble: o.p_assemble }; }
function pwStrength(p) { var s = 0; if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^\w]/.test(p)) s++; return ['very weak', 'weak', 'fair', 'good', 'strong', 'very strong'][s]; }
T({ id: 'protect', cat: 'security', name: 'Protect PDF', desc: 'Lock a PDF with a password using strong AES-256 encryption.', kw: 'password encrypt lock secure aes 256 protect private', multiple: true, action: 'Protect PDF',
  opts: [{ k: 'pw', type: 'password', label: 'Password to open', def: '', help: function (o) { return o.pw ? 'Strength: ' + pwStrength(o.pw) + '. Keep it safe — it cannot be recovered.' : 'Everyone will need this password to open the file.'; } },
    { k: 'pw2', type: 'password', label: 'Repeat password', def: '' }, { k: 'adv', type: 'check', label: 'Also restrict what people can do', def: false }].concat(PERM_OPTS.map(function (p) { return Object.assign({}, p, { show: function (o) { return o.adv; } }); })).concat([
    { k: 'owner', type: 'password', label: 'Owner password (to change restrictions)', def: '', show: function (o) { return o.adv; }, help: 'Leave empty to generate a random one.' }]),
  run: async function (files, o, v) {
    if (!o.pw) throw new Error('Type a password.');
    if (o.pw !== o.pw2) throw new Error('The two passwords are different.');
    var out = [];
    for (var f of files) {
      v.progress(0.2, 'Encrypting ' + f.name);
      var doc = await Pdf.openLib(f);
      var bytes = await Sec.encryptAndSave(doc, o.pw, o.adv && o.owner ? o.owner : (o.adv ? null : o.pw), o.adv ? permsFrom(o) : null);
      out.push(outFile(nameOf(f, '_protected'), bytes));
    }
    return { files: out, note: 'Encrypted with AES-256. Test it: open the file — it should ask for your password.' };
  } });
T({ id: 'unlock', cat: 'security', name: 'Unlock PDF', desc: 'Remove the password and restrictions from a PDF you have the password for.', kw: 'remove password decrypt unlock unprotect restrictions open', multiple: true, action: 'Unlock PDF',
  run: async function (files, o, v) {
    var out = [], notes = [];
    for (var f of files) {
      if (!Sec.isEncryptedBytes(f.bytes)) { notes.push(f.name + ' was not protected'); out.push(outFile(nameOf(f, '_unlocked'), f.bytes)); continue; }
      try {
        var doc = await Pdf.openLib(f);
        out.push(await UI.pdfOut(doc, nameOf(f, '_unlocked'), { updateFieldAppearances: false }));
        notes.push(f.name + ': unlocked' + (f.secInfo ? ' (' + ({ V2: 'RC4', AESV2: 'AES-128', AESV3: 'AES-256' }[f.secInfo.method] || f.secInfo.method) + ')' : ''));
      } catch (e) {
        if (e.cancel) throw e;
        // fall back to rendering with pdf.js (handles exotic encryption variants)
        v.progress(0.2, 'Using compatibility mode for ' + f.name);
        var rd = await Pdf.rasterize(f, { dpi: 200, quality: 0.9 }, function (p, m) { v.progress(0.2 + p * 0.75, m); });
        out.push(await UI.pdfOut(rd, nameOf(f, '_unlocked')));
        notes.push(f.name + ': unlocked in compatibility mode (pages saved as images)');
      }
    }
    return { files: out, note: notes.join(' · ') };
  } });
T({ id: 'permissions', cat: 'security', name: 'Restrict permissions', desc: 'Stop printing, copying or editing — the PDF still opens without a password.', kw: 'restrict permissions no print no copy no edit owner password rights', multiple: true, action: 'Apply restrictions',
  opts: PERM_OPTS.map(function (p) { return Object.assign({}, p, { def: p.k === 'p_print' }); }).concat([{ k: 'owner', type: 'password', label: 'Owner password (needed to remove the restrictions later)', def: '' }]),
  run: async function (files, o, v) {
    if (!o.owner) throw new Error('Set an owner password so only you can lift the restrictions.');
    var out = [];
    for (var f of files) { var doc = await Pdf.openLib(f); out.push(outFile(nameOf(f, '_restricted'), await Sec.encryptAndSave(doc, '', o.owner, permsFrom(o)))); }
    return { files: out, note: 'Restrictions are respected by standard PDF readers (Acrobat, Edge, Chrome, Preview). They are a polite lock, not a guarantee — for real secrecy use Protect PDF.' };
  } });
T({ id: 'sanitize', cat: 'security', name: 'Sanitize PDF', desc: 'Remove everything hidden or risky in one go: scripts, metadata, attachments, links, hidden layers.', kw: 'sanitize clean privacy hidden data scrub safe share remove all', multiple: true, action: 'Sanitize',
  opts: [{ k: 'js', type: 'check', label: 'Scripts & auto actions', def: true }, { k: 'meta', type: 'check', label: 'Metadata (author, software, dates)', def: true }, { k: 'att', type: 'check', label: 'Attached files', def: true },
    { k: 'links', type: 'check', label: 'Links to websites', def: false }, { k: 'comments', type: 'check', label: 'Comments & notes', def: false }, { k: 'layers', type: 'check', label: 'Hidden layers (optional content)', def: true }, { k: 'forms', type: 'check', label: 'Flatten form fields', def: false }],
  run: async function (files, o, v) {
    var out = [], notes = [];
    for (var f of files) {
      var doc = await Pdf.openLib(f), done = [];
      if (o.js) done.push(removeJs(doc) + ' scripts/actions');
      if (o.att) done.push(removeAttachments(doc) + ' attachments');
      if (o.forms) { try { done.push(flattenForm(doc) + ' fields flattened'); } catch (e) { } }
      if (o.links || o.comments) {
        var n = 0;
        doc.getPages().forEach(function (p) {
          var a = p.node.lookup(PN('Annots')); if (!(a instanceof PL.PDFArray)) return;
          var keep = a.asArray().filter(function (r) { var d = doc.context.lookup(r), s = d && d.lookup(PN('Subtype')); var drop = (o.links && s === PN('Link')) || (o.comments && s !== PN('Link') && s !== PN('Widget')); if (drop) n++; return !drop; });
          if (keep.length) p.node.set(PN('Annots'), doc.context.obj(keep)); else p.node.delete(PN('Annots'));
        });
        done.push(n + ' annotations');
      }
      if (o.layers && doc.catalog.get(PN('OCProperties'))) {
        var ocp = doc.catalog.lookup(PN('OCProperties')), d0 = ocp && ocp.lookup(PN('D')), off = d0 && d0.lookup(PN('OFF'));
        if (off instanceof PL.PDFArray && off.size()) {
          // render-based removal of hidden layers would be lossy; instead make every layer visible so nothing stays hidden
          d0.set(PN('OFF'), doc.context.obj([])); done.push(off.size() + ' hidden layer(s) made visible');
        }
      }
      if (o.meta) done.push(removeMetadata(doc));
      await Pdf.gc(doc);
      out.push(await UI.pdfOut(doc, nameOf(f, '_sanitized'), { updateFieldAppearances: false }));
      notes.push(f.name + ': ' + done.join(', '));
    }
    return { files: out, note: notes.join(' · ') };
  } });

/* ---------- redact ---------- */
CRB.editorTool({ id: 'redact', cat: 'security', name: 'Redact PDF', desc: 'Black out confidential text and images for good — the hidden content is really removed.', kw: 'redact black out censor hide confidential remove permanently privacy gdpr' },
  { tools: ['select', 'redact'], tool: 'redact', noStyle: true, hint: 'Drag black boxes over what must disappear, or search for words below. Pages with redactions are rebuilt so the covered content is gone.',
    onReady: function (ed, view) {
      var q = el('input', { type: 'text', class: 'field', placeholder: 'Find text to redact (e.g. a name, email or number)', style: { flex: '1', minWidth: '200px' } });
      var cs = el('input', { type: 'checkbox' });
      var go = el('button', { class: 'btn', type: 'button' }, 'Mark all matches');
      var pat = el('select', { class: 'field', style: { width: 'auto' } }, el('option', { value: '' }, 'or pick a pattern…'), el('option', { value: 'email' }, 'Email addresses'), el('option', { value: 'phone' }, 'Phone numbers'), el('option', { value: 'number' }, 'Long numbers (IDs, cards, IBAN)'));
      var box = el('div', { class: 'panel' }, el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } }, q, go, pat, el('label', { class: 'chk' }, cs, 'Match case')));
      view.body.insertBefore(box, view.body.firstChild);
      async function mark(re) {
        go.disabled = true; var js = await Pdf.openJs(ed.entry), count = 0;
        for (var i = 1; i <= js.numPages; i++) {
          var p = await js.getPage(i), t = await Pdf.textItems(p);
          t.items.forEach(function (it) {
            re.lastIndex = 0; var m;
            while ((m = re.exec(it.str))) {
              if (!m[0].length) { re.lastIndex++; continue; }
              var R = Pdf.subRect(it, m.index, m[0].length);
              ed.objs.push({ id: Math.random(), page: i - 1, type: 'redact', x: R[0], y: R[1], w: R[2], h: R[3] });
              count++;
            }
          });
          p.cleanup();
        }
        ed.redraw(); go.disabled = false;
        UI.toast(count ? count + ' match(es) marked. Check each page before saving.' : 'No matches found.');
      }
      go.onclick = function () { var s = q.value.trim(); if (!s) { UI.toast('Type something to find.'); return; } mark(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs.checked ? 'g' : 'gi')); };
      q.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
      pat.onchange = function () { var r = { email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, phone: /\+?\d[\d\s().-]{7,}\d/g, number: /\b(?:\d[ -]?){8,}\d\b|\b[A-Z]{2}\d{2}[A-Z0-9 ]{10,30}\b/g }[pat.value]; if (r) mark(r); pat.value = ''; };
      var meta = el('input', { type: 'checkbox', checked: true });
      view.body.insertBefore(el('label', { class: 'chk', style: { marginTop: '10px' } }, meta, 'Also remove metadata (author, title, software)'), view.body.lastChild);
      ed._meta = meta;
    },
    validate: function (ed) { return ed.objs.some(function (o) { return o.type === 'redact'; }) ? null : 'Mark something to redact first.'; }, action: 'Redact & save',
    save: async function (ed, f, view) {
      var pagesWith = {}; ed.objs.forEach(function (o) { if (o.type === 'redact') pagesWith[o.page] = true; });
      var doc = await Pdf.rasterize(f, { dpi: 200, quality: 0.92, only: pagesWith, draw: function (g, vp, i) {
        g.fillStyle = '#000';
        ed.objs.forEach(function (o) { if (o.page === i && o.type === 'redact') g.fillRect(Math.floor(o.x * vp.scale), Math.floor(o.y * vp.scale), Math.ceil(o.w * vp.scale) + 1, Math.ceil(o.h * vp.scale) + 1); });
      } }, function (p, m) { view.progress(0.1 + p * 0.85, m); });
      if (ed._meta.checked) removeMetadata(doc);
      removeJs(doc);
      return { files: [await UI.pdfOut(doc, nameOf(f, '_redacted'))], note: Object.keys(pagesWith).length + ' page(s) redacted. On those pages text can no longer be selected — that is what guarantees the covered content is gone. Other pages are unchanged.' };
    } });

/* ---------- checksum ---------- */
T({ id: 'checksum', cat: 'security', name: 'File checksum (hash)', desc: 'Calculate MD5, SHA-1, SHA-256 and SHA-512 fingerprints to verify a file is unchanged.', kw: 'hash checksum md5 sha256 sha1 verify integrity fingerprint', accept: '*', acceptLabel: 'any file', multiple: true, action: 'Calculate',
  opts: [{ k: 'expect', type: 'text', label: 'Compare with a known hash (optional)', def: '', placeholder: 'paste a hash to check' }],
  run: async function (files, o, v) {
    var rows = [], txt = [], exp = String(o.expect || '').trim().toLowerCase().replace(/\s+/g, ''), matched = null;
    for (var f of files) {
      v.progress(0.2, 'Hashing ' + f.name);
      var h = { 'MD5': bytesHex(Sec.md5(f.bytes)), 'SHA-1': bytesHex(await Sec.sha('SHA-1', f.bytes)), 'SHA-256': bytesHex(await Sec.sha('SHA-256', f.bytes)), 'SHA-512': bytesHex(await Sec.sha('SHA-512', f.bytes)) };
      rows.push(el('tr', null, el('th', { colspan: '2', style: { color: 'var(--fg)', fontWeight: 700 } }, f.name + ' (' + fmtSize(f.size) + ')')));
      txt.push(f.name);
      Object.keys(h).forEach(function (k) {
        var hit = exp && h[k] === exp; if (hit) matched = f.name + ' ' + k;
        rows.push(el('tr', null, el('th', null, k), el('td', { style: { fontFamily: 'ui-monospace,Consolas,monospace', fontSize: '12px', background: hit ? 'rgba(26,127,55,.15)' : '' } }, h[k], ' ', el('button', { class: 'btn sm', type: 'button', onclick: function () { navigator.clipboard.writeText(h[k]).then(function () { UI.toast(k + ' copied'); }); } }, 'Copy'))));
        txt.push('  ' + k + ': ' + h[k]);
      });
    }
    var note = exp ? (matched ? '✓ Match: ' + matched + ' — the file is identical.' : '✗ No match — the file is different from the one the hash belongs to.') : null;
    return { title: 'Checksums', el: el('table', { class: 'kv' }, rows), note: note, files: [outFile('checksums.txt', new Blob([txt.join('\n')], { type: 'text/plain' }))] };
  } });

/* ---------- compare ---------- */
function wordDiff(a, b) {
  var A = a.split(/(\s+)/).filter(function (x) { return x.trim(); }), B = b.split(/(\s+)/).filter(function (x) { return x.trim(); });
  if (A.length * B.length > 4e6) return null;
  var n = A.length, m = B.length, dp = new Array(n + 1);
  for (var i = 0; i <= n; i++) { dp[i] = new Uint16Array(m + 1); }
  for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  var out = [], x = 0, y = 0;
  while (x < n && y < m) { if (A[x] === B[y]) { out.push([0, A[x]]); x++; y++; } else if (dp[x + 1][y] >= dp[x][y + 1]) out.push([-1, A[x++]]); else out.push([1, B[y++]]); }
  while (x < n) out.push([-1, A[x++]]); while (y < m) out.push([1, B[y++]]);
  return out;
}
T({ id: 'compare', cat: 'security', name: 'Compare PDFs', desc: 'Spot every difference between two versions — text changes and visual changes, page by page.', kw: 'diff difference compare versions changes redline revisions', multiple: true, min: 2,
  ui: function (view) {
    view.tool.onFiles = async function (files) {
      view.body.innerHTML = '';
      if (files.length < 2) { view.body.appendChild(el('p', { class: 'mut small', style: { marginTop: '12px' } }, 'Add two PDFs: the original first, then the changed version.')); return; }
      if (files.length > 2) { view.body.appendChild(el('div', { class: 'msg' }, 'Only the first two files are compared.')); }
      var A = files[0], B = files[1], ja = await Pdf.openJs(A), jb = await Pdf.openJs(B), n = Math.max(ja.numPages, jb.numPages), page = 0;
      var summary = el('div', { class: 'panel' }, 'Comparing…'), nav = el('div', { class: 'vw-bar' }), fig = el('div', { class: 'cmp' }), diffBox = el('div', { class: 'panel diff', style: { fontSize: '14px', lineHeight: '1.7' } });
      view.body.append(summary, nav, fig, diffBox);
      var texts = [];
      async function textOf(js, i) { if (i >= js.numPages) return ''; var p = await js.getPage(i + 1), t = await p.getTextContent(); return t.items.map(function (x) { return x.str + (x.hasEOL ? ' ' : ''); }).join(' ').replace(/\s+/g, ' ').trim(); }
      var changed = [];
      for (var i = 0; i < n; i++) { var ta = await textOf(ja, i), tb = await textOf(jb, i); texts.push([ta, tb]); if (ta !== tb) changed.push(i); view.progress(i / n, 'Reading page ' + (i + 1)); }
      view.done();
      summary.innerHTML = '';
      summary.append(el('b', null, A.name), ' (' + ja.numPages + ' pages) vs ', el('b', null, B.name), ' (' + jb.numPages + ' pages). ',
        changed.length ? el('span', null, 'Text differs on ' + changed.length + ' page(s): ' + changed.slice(0, 30).map(function (x) { return x + 1; }).join(', ') + (changed.length > 30 ? '…' : '') + '.') : el('span', { class: 'ok' }, 'The text of every page is identical.'));
      var prev = el('button', { class: 'btn sm', type: 'button', onclick: function () { if (page > 0) { page--; show(); } } }, '‹ Prev'), lbl = el('span'), next = el('button', { class: 'btn sm', type: 'button', onclick: function () { if (page < n - 1) { page++; show(); } } }, 'Next ›');
      var nextChange = el('button', { class: 'btn sm', type: 'button', onclick: function () { var c = changed.find(function (x) { return x > page; }); if (c != null) { page = c; show(); } else UI.toast('No more changed pages.'); } }, 'Next change ⤓');
      nav.append(prev, lbl, next, nextChange);
      async function rend(js, i, w) { if (i >= js.numPages) return null; var p = await js.getPage(i + 1), vp = p.getViewport({ scale: 1 }); return Pdf.render(p, w / vp.width); }
      var token = 0;
      async function show() {
        var my = ++token; lbl.textContent = 'Page ' + (page + 1) + ' / ' + n; prev.disabled = page === 0; next.disabled = page === n - 1;
        var w = 700, ca = await rend(ja, page, w), cb = await rend(jb, page, w); if (my !== token) return;
        fig.innerHTML = '';
        var mk = function (c, cap) { var f2 = el('figure', null, el('figcaption', null, cap)); if (c) f2.appendChild(c); else f2.appendChild(el('p', { class: 'mut' }, '(no page)')); return f2; };
        var dc = null;
        if (ca && cb) {
          dc = newCanvas(Math.max(ca.width, cb.width), Math.max(ca.height, cb.height));
          var g = dc.getContext('2d'), da = ca.getContext('2d').getImageData(0, 0, dc.width, dc.height).data, db = cb.getContext('2d').getImageData(0, 0, dc.width, dc.height).data, od = g.createImageData(dc.width, dc.height), o = od.data, diffPx = 0;
          for (var k = 0; k < o.length; k += 4) {
            var la = (da[k] + da[k + 1] + da[k + 2]) / 3, lb = (db[k] + db[k + 1] + db[k + 2]) / 3, dd = Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]);
            if (dd > 60) { diffPx++; if (la < lb) { o[k] = 220; o[k + 1] = 30; o[k + 2] = 30; } else { o[k] = 20; o[k + 1] = 150; o[k + 2] = 40; } o[k + 3] = 255; }
            else { var l = 235 + Math.min(la, lb) / 255 * 20; o[k] = o[k + 1] = o[k + 2] = Math.min(255, 255 - (255 - Math.min(la, lb)) * 0.25); o[k + 3] = 255; }
          }
          g.putImageData(od, 0, 0);
          fig.append(mk(ca, 'Original'), mk(cb, 'Changed'), mk(dc, diffPx ? 'Differences (red = removed, green = added)' : 'No visual differences'));
        } else fig.append(mk(ca, 'Original'), mk(cb, 'Changed'));
        diffBox.innerHTML = '';
        var t = texts[page];
        if (t[0] === t[1]) { diffBox.appendChild(el('span', { class: 'mut' }, t[0] ? 'Text on this page is identical.' : 'No text on this page.')); return; }
        var d = wordDiff(t[0], t[1]);
        if (!d) { diffBox.appendChild(el('span', { class: 'mut' }, 'Page text is too long for a word-by-word comparison; see the visual comparison.')); return; }
        d.forEach(function (x) { diffBox.append(x[0] === 0 ? document.createTextNode(x[1] + ' ') : el(x[0] < 0 ? 'del' : 'ins', null, x[1]), x[0] ? ' ' : ''); });
      }
      show();
    };
    view.body.appendChild(el('p', { class: 'mut small', style: { marginTop: '12px' } }, 'Add two PDFs: the original first, then the changed version.'));
  } });

/* ---------- inspector ---------- */
T({ id: 'inspect', cat: 'security', name: 'PDF inspector', desc: 'See everything about a PDF: version, security, fonts, images, metadata, forms, scripts.', kw: 'info properties details analyze version fonts encryption metadata report audit', action: 'Inspect',
  run: async function (files, o, v) {
    var f = files[0], js = await Pdf.openJs(f), md = await js.getMetadata(), doc = null, rows = [], add = function (k, val) { if (val !== '' && val != null) rows.push([k, String(val)]); };
    try { doc = await Pdf.openLib(f); } catch (e) { }
    var head = new TextDecoder('latin1').decode(f.bytes.subarray(0, 1024)), ver = (/%PDF-(\d\.\d)/.exec(head) || [])[1];
    add('File name', f.name); add('File size', fmtSize(f.size) + ' (' + f.size.toLocaleString() + ' bytes)'); add('PDF version', ver || md.info.PDFFormatVersion);
    add('Pages', js.numPages);
    var sizes = {};
    for (var i = 1; i <= js.numPages; i++) { var vp = (await js.getPage(i)).getViewport({ scale: 1 }); var k = Math.round(pt2mm(vp.width)) + ' × ' + Math.round(pt2mm(vp.height)) + ' mm'; var named = Object.keys(PAGE_SIZES).find(function (n) { var s = PAGE_SIZES[n]; return (Math.abs(s[0] - vp.width) < 3 && Math.abs(s[1] - vp.height) < 3) || (Math.abs(s[1] - vp.width) < 3 && Math.abs(s[0] - vp.height) < 3); }); k += named ? ' (' + named + (vp.width > vp.height ? ' landscape' : '') + ')' : ''; sizes[k] = (sizes[k] || 0) + 1; if (i % 50 === 0) v.progress(i / js.numPages * 0.5, 'Measuring pages'); }
    add('Page sizes', Object.keys(sizes).map(function (k) { return k + ' × ' + sizes[k]; }).join('; '));
    ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'].forEach(function (k) { add(k, md.info[k]); });
    var dt = function (s) { if (!s) return ''; var m = /D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(s); return m ? m[1] + '-' + (m[2] || '01') + '-' + (m[3] || '01') + (m[4] ? ' ' + m[4] + ':' + (m[5] || '00') : '') : s; };
    add('Created', dt(md.info.CreationDate)); add('Modified', dt(md.info.ModDate));
    var enc = Sec.isEncryptedBytes(f.bytes);
    add('Encryption', enc ? (f.secInfo ? ({ V2: 'RC4', AESV2: 'AES-128', AESV3: 'AES-256' }[f.secInfo.method] || f.secInfo.method) + ' (revision ' + f.secInfo.R + ')' + (f.password ? ', open password set' : ', no open password (restrictions only)') : 'Yes') : 'None');
    if (enc && f.secInfo) Sec.describePerms(f.secInfo.P).forEach(function (p) { add('  ' + p[0], p[1]); });
    var perms = await js.getPermissions(); if (!enc && !perms) add('Restrictions', 'None');
    if (md.metadata) { var pa = md.metadata.get('pdfaid:part'); if (pa) add('PDF/A', 'Claims PDF/A-' + pa + (md.metadata.get('pdfaid:conformance') || '').toLowerCase()); }
    var mi = doc && doc.catalog.lookup(PN('MarkInfo')); add('Tagged (accessible)', mi instanceof PL.PDFDict && mi.lookup(PN('Marked')) === PL.PDFBool.True ? 'Yes' : 'No');
    add('Linearized (fast web view)', md.info.IsLinearized ? 'Yes' : 'No');
    add('Form fields', md.info.IsAcroFormPresent ? (doc ? doc.getForm().getFields().length : 'Yes') : 'None');
    add('XFA form', md.info.IsXFAPresent ? 'Yes (dynamic XFA — limited support in most readers)' : 'No');
    var outline = await js.getOutline(); add('Bookmarks', outline ? 'Yes (' + outline.length + ' top-level)' : 'None');
    var att = await js.getAttachments(); add('Attachments', att ? Object.keys(att).length + ': ' + Object.keys(att).map(function (k) { return att[k].filename; }).join(', ') : 'None');
    var jsActions = await js.getJSActions(); add('JavaScript', jsActions && Object.keys(jsActions).length ? 'Yes — ' + Object.keys(jsActions).length + ' script(s) (use Remove JavaScript to strip)' : 'None found');
    var ocg = await js.getOptionalContentConfig(); var groups = ocg && ocg.getGroups ? ocg.getGroups() : null; add('Layers', groups ? Object.keys(groups).length : 'None');
    if (doc) {
      var fonts = {}, images = 0, imgBytes = 0;
      doc.context.enumerateIndirectObjects().forEach(function (p) {
        var d = p[1];
        if (d instanceof PL.PDFRawStream && d.dict.lookup(PN('Subtype')) === PN('Image')) { images++; imgBytes += d.contents.length; }
        if (d instanceof PL.PDFDict && d.lookup(PN('Type')) === PN('Font') && d.lookup(PN('Subtype')) !== PN('Type0')) {
          var bn = d.lookup(PN('BaseFont')), name = bn ? bn.asString().slice(1).replace(/^[A-Z]{6}\+/, '') : '(unnamed)', fd = d.lookup(PN('FontDescriptor'));
          var emb = fd instanceof PL.PDFDict && (fd.get(PN('FontFile')) || fd.get(PN('FontFile2')) || fd.get(PN('FontFile3')));
          var st = d.lookup(PN('Subtype')); fonts[name] = (st ? st.asString().slice(1) : '') + (emb ? ', embedded' : d.lookup(PN('Subtype')) === PN('Type3') ? '' : ', NOT embedded');
        }
      });
      add('Images', images + (images ? ' (' + fmtSize(imgBytes) + ' total)' : ''));
      add('Fonts', Object.keys(fonts).length ? Object.keys(fonts).sort().map(function (k) { return k + ' (' + fonts[k] + ')'; }).join('; ') : 'None');
      add('Objects', doc.context.enumerateIndirectObjects().length);
    }
    add('SHA-256', bytesHex(await Sec.sha('SHA-256', f.bytes)));
    var table = el('table', { class: 'kv' }, rows.map(function (r) { return el('tr', null, el('th', null, r[0]), el('td', null, r[1])); }));
    return { title: 'PDF report', el: table, files: [outFile(nameOf(f, '_report', 'txt'), new Blob([rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n')], { type: 'text/plain' }))] };
  } });
