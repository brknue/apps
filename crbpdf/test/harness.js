/* Test harness: builds sample files and runs every non-interactive tool, validating each output. */
window.makeFixtures = async function () {
  const S = PL.StandardFonts, BS = String.fromCharCode(92), CRLF = String.fromCharCode(13, 10), T = (s) => new TextEncoder().encode(s);
  const d = await PL.PDFDocument.create(); d.setTitle('Fixture Title'); d.setAuthor('Tester');
  const f = await d.embedFont(S.Helvetica), fb = await d.embedFont(S.HelveticaBold);
  const c = newCanvas(200, 120), g = c.getContext('2d'); g.fillStyle = '#e33'; g.fillRect(0, 0, 200, 120); g.fillStyle = '#33e'; g.fillRect(40, 30, 120, 60);
  const png = await canvasToBytes(c, 'image/png'), jpg = await canvasToBytes(c, 'image/jpeg', 0.9);
  const big = newCanvas(1600, 1000), bg = big.getContext('2d'); for (let i = 0; i < 400; i++) { bg.fillStyle = 'hsl(' + (i * 37 % 360) + ',70%,50%)'; bg.fillRect((i * 97) % 1600, (i * 53) % 1000, 120, 80); }
  const bigJpg = await canvasToBytes(big, 'image/jpeg', 0.95);
  const im = await d.embedPng(png), imj = await d.embedJpg(jpg), imBig = await d.embedJpg(bigJpg);
  for (let i = 1; i <= 4; i++) {
    const p = d.addPage(PAGE_SIZES.A4);
    p.drawText('Chapter ' + i + ' Heading', { x: 50, y: 780, size: 24, font: fb });
    for (let k = 0; k < 12; k++) p.drawText('Lorem ipsum dolor sit amet line ' + k + ' on page ' + i + ', value ' + (k * 13.5), { x: 50, y: 740 - k * 16, size: 11, font: f, color: PL.rgb(0.1, 0.3, 0.6) });
    p.drawText('Name', { x: 50, y: 500, size: 11, font: fb }); p.drawText('Qty', { x: 110, y: 500, size: 11, font: fb }); p.drawText('Price', { x: 160, y: 500, size: 11, font: fb });
    p.drawText('Apple', { x: 50, y: 484, size: 11, font: f }); p.drawText('3', { x: 110, y: 484, size: 11, font: f }); p.drawText('1.20', { x: 160, y: 484, size: 11, font: f });
    p.drawText('Pear', { x: 50, y: 468, size: 11, font: f }); p.drawText('5', { x: 110, y: 468, size: 11, font: f }); p.drawText('2.40', { x: 160, y: 468, size: 11, font: f });
    p.drawImage(i % 2 ? im : imj, { x: 300, y: 300, width: 200, height: 120 });
    if (i === 4) p.drawImage(imBig, { x: 50, y: 120, width: 480, height: 300 });
    p.drawText('Contact me at test@example.com or https://example.com/page', { x: 50, y: 100, size: 10, font: f });
  }
  d.getPage(2).setRotation(PL.degrees(90));
  const form = d.getForm(); const tf = form.createTextField('name'); tf.setText('Alice'); tf.addToPage(d.getPage(0), { x: 50, y: 200, width: 200, height: 20 });
  const cb = form.createCheckBox('agree'); cb.addToPage(d.getPage(0), { x: 50, y: 170, width: 14, height: 14 });
  const dd = form.createDropdown('color'); dd.addOptions(['Red', 'Green']); dd.select('Red'); dd.addToPage(d.getPage(0), { x: 50, y: 140, width: 100, height: 20 });
  const ctx = d.context; const la = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [50, 95, 300, 110], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI' } });
  la.lookup(PL.PDFName.of('A')).set(PL.PDFName.of('URI'), PL.PDFString.of('https://example.com/link')); CRB.pushAnnot(d.getPage(1), ctx.register(la));
  const hl = ctx.obj({ Type: 'Annot', Subtype: 'Square', Rect: [40, 40, 140, 80], C: [1, 0, 0], F: 4 }); CRB.pushAnnot(d.getPage(0), ctx.register(hl));
  CRB.writeOutline(d, [{ title: 'Part A', page: 0, level: 0 }, { title: 'Sub A1', page: 1, level: 1 }, { title: 'Part B', page: 2, level: 0 }]);
  await d.attach(T('attached file content'), 'notes.txt', { mimeType: 'text/plain' });
  const pdfA = await d.save();
  const d2 = await PL.PDFDocument.create(); const f2 = await d2.embedFont(S.Helvetica);
  for (let i = 1; i <= 2; i++) { const p = d2.addPage(PAGE_SIZES.Letter); p.drawText('Other doc page ' + i + ' Lorem ipsum changed text', { x: 50, y: 700, size: 14, font: f2 }); }
  const pdfB = await d2.save();
  const enc = await Sec.encryptAndSave(await PL.PDFDocument.load(pdfB), 'pw', 'owner', null);
  const blank = await (async () => { const x = await PL.PDFDocument.create(); x.addPage(); const p = x.addPage(); p.drawText('X', { x: 50, y: 50, size: 30, font: await x.embedFont(S.Helvetica) }); x.addPage(); return x.save(); })();
  const docx = u8(await (await Office.writeDocx([{ text: 'Doc Title', level: 1 }, { text: 'Hello Word paragraph with bold', bold: true }, { text: 'Bullet one', bullet: true }, { image: { bytes: jpg, ext: 'jpeg', w: 150, h: 90 } }, { text: 'Second page text', pageBreakBefore: true }])).arrayBuffer());
  const xlsx = u8(await (await Office.writeXlsx([{ name: 'Sheet A', rows: [['Item', 'Qty', 'Price'], ['Apple', 3, 1.2], ['Pear', 5, 2.4]], boldFirst: true }, { name: 'Wide', rows: [Array.from({ length: 9 }, (_, i) => 'Col' + i), Array.from({ length: 9 }, (_, i) => i * 10)] }])).arrayBuffer());
  const pptx = u8(await (await Office.writePptx([{ bytes: jpg, ext: 'jpeg', w: 720, h: 405 }, { bytes: jpg, ext: 'jpeg', w: 720, h: 405 }])).arrayBuffer());
  const epub = u8(await (await Office.writeEpub([{ title: 'Ch 1', html: '<h1>Chapter One</h1><p>Once upon a time.</p>' }, { title: 'Ch 2', html: '<h2>Two</h2><p>The end.</p>' }], { title: 'Book' })).arrayBuffer());
  const eml = T(['From: Bob <bob@example.com>', 'To: alice@example.com', 'Subject: =?utf-8?B?SGVsbG8gV29ybGQ=?=', 'Date: Mon, 1 Jan 2024 10:00:00 +0000', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="xx"', '', '--xx', 'Content-Type: text/plain; charset=utf-8', '', 'Plain body', '--xx', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '', '<p>Hello <b>HTML</b> body =E2=9C=93</p>', '--xx--', ''].join(CRLF));
  const rtf = T('{' + BS + 'rtf1' + BS + 'ansi{' + BS + 'fonttbl{' + BS + 'f0 Arial;}}' + BS + 'f0 Hello {' + BS + 'b bold} world' + BS + 'par Second para' + BS + 'par}');
  const NL = String.fromCharCode(10);
  window.FX = {
    pdfA, pdfB, enc, blank, png, jpg, docx, xlsx, pptx, epub, eml, rtf,
    svg: T('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#09c"/><circle cx="100" cy="50" r="30" fill="#fff"/></svg>'),
    html: T('<html><head><title>T</title></head><body><h1>Heading</h1><p>Para with <b>bold</b> and <a href="https://x.com">link</a>.</p><ul><li>One</li><li>Two<ul><li>Nested</li></ul></li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><pre>code  block</pre></body></html>'),
    md: T(['# Title', '', 'Some **bold** and *italic* and `code`.', '', '- a', '- b', '  - c', '', '1. one', '2. two', '', '| x | y |', '|---|---|', '| 1 | 2 |', '', '> quote', '', '```', 'code', '```', ''].join(NL)),
    txt: T(['Hello plain text', 'Second line', '', 'New paragraph with Ünïcode ✓ and Ελληνικά'].join(NL)),
    csv: T(['Name,Qty,Price', 'Apple,3,1.20', '"Pear, green",5,2.40', ''].join(NL)),
    json: T('{"a":1,"b":[1,2,{"c":"d"}]}'), code: T(['function hi(){', '  return 42;', '}', ''].join(NL)),
    formjson: T('{"name":"Bob","agree":true,"color":"Green"}')
  };
  return Object.keys(FX).map(k => k + ':' + FX[k].length).join(' ');
};
function ent(name, bytes, extra) { return Object.assign({ id: Math.random().toString(36).slice(2), name: name, bytes: bytes, size: bytes.length, type: mimeOf(name), kind: /pdf$/.test(name) ? 'pdf' : /(png|jpg|svg)$/.test(name) ? 'image' : extOf(name) }, extra || {}); }
window.INPUTS = {
  _pdf: () => [ent('fixture.pdf', FX.pdfA)],
  merge: () => [ent('a.pdf', FX.pdfA), ent('b.pdf', FX.pdfB)], alternate: () => [ent('a.pdf', FX.pdfA), ent('b.pdf', FX.pdfB)],
  'remove-blank': () => [ent('blank.pdf', FX.blank)], unlock: () => [ent('enc.pdf', FX.enc, { password: 'pw' })],
  'jpg-to-pdf': () => [ent('a.jpg', FX.jpg), ent('b.png', FX.png), ent('c.svg', FX.svg)], 'scan-to-pdf': () => [ent('a.jpg', FX.jpg)], 'svg-to-pdf': () => [ent('c.svg', FX.svg)], 'contact-sheet': () => [ent('a.jpg', FX.jpg), ent('b.png', FX.png)],
  'word-to-pdf': () => [ent('d.docx', FX.docx)], 'excel-to-pdf': () => [ent('x.xlsx', FX.xlsx)], 'ppt-to-pdf': () => [ent('p.pptx', FX.pptx)], 'html-to-pdf': () => [ent('h.html', FX.html)],
  'txt-to-pdf': () => [ent('t.txt', FX.txt)], 'md-to-pdf': () => [ent('m.md', FX.md)], 'csv-to-pdf': () => [ent('c.csv', FX.csv)], 'rtf-to-pdf': () => [ent('r.rtf', FX.rtf)], 'code-to-pdf': () => [ent('c.js', FX.code)],
  'epub-to-pdf': () => [ent('b.epub', FX.epub)], 'eml-to-pdf': () => [ent('m.eml', FX.eml)], 'json-to-pdf': () => [ent('j.json', FX.json)], checksum: () => [ent('fixture.pdf', FX.pdfA)],
  'page-count': () => [ent('a.pdf', FX.pdfA), ent('b.pdf', FX.pdfB)], search: () => [ent('a.pdf', FX.pdfA), ent('b.pdf', FX.pdfB)], blank: () => [], paper: () => [], calendar: () => [], 'write-pdf': () => []
};
window.OVR = {
  split: { ranges: '1-2, 3-4' }, extract: { pages: '1,3' }, remove: { pages: '2' }, 'insert-pdf': () => ({ other: { name: 'b.pdf', bytes: FX.pdfB } }), duplicate: { pages: '1' }, move: { pages: '3', to: 1 },
  'image-watermark': () => ({ img: { name: 'w.png', bytes: FX.png } }), 'add-attachments': () => ({ att: [{ name: 'x.txt', bytes: new TextEncoder().encode('hi'), type: 'text/plain' }] }),
  'import-form-data': () => ({ data: { name: 'd.json', bytes: FX.formjson } }), protect: { pw: 'secret', pw2: 'secret' }, permissions: { owner: 'own' }, search: { q: 'Lorem' },
  'add-qr': { text: 'https://example.com' }, 'add-cover': { title: 'My Report' }, 'write-pdf': { title: 'Note', text: ['# Hi', '', 'Some **text**.'].join(String.fromCharCode(10)) }, 'page-labels': { front: 1 },
  stamp: { pages: '' }, compress: { level: 'high' }, 'split-size': { mb: 0.004 }
};
function defaults(t) { var o = {}; var defs = typeof t.opts === 'function' ? t.opts([], o) : (t.opts || []); defs.forEach(function (d) { o[d.k] = typeof d.def === 'function' ? d.def([]) : d.def; }); return o; }
async function validate(file) {
  var ext = extOf(file.name), b = u8(await file.blob.arrayBuffer());
  if (ext === 'pdf') { var e = { name: file.name, bytes: b }; var d = await Pdf.openJs(e); var n = d.numPages; for (var i = 1; i <= Math.min(n, 3); i++) { var p = await d.getPage(i); var c = await Pdf.render(p, 0.3); freeCanvas(c); } Pdf.closeJs(e); await PL.PDFDocument.load(b, { ignoreEncryption: true }); return n + 'p/' + fmtSize(b.length); }
  if (/docx|xlsx|pptx|epub|zip/.test(ext)) { var z = await JSZip.loadAsync(b); return Object.keys(z.files).length + 'parts'; }
  if (/png|jpg|webp/.test(ext)) { var im = await loadImage(file.blob); return im.naturalWidth + 'x' + im.naturalHeight; }
  return b.length + 'B';
}
window.runTools = async function (ids) {
  var out = [], view = { progress: function () { }, done: function () { }, opts: {}, out: document.createElement('div') };
  for (var t of CRB.tools) {
    if (t.ui || (ids && ids.indexOf(t.id) < 0)) continue;
    var files = (INPUTS[t.id] || INPUTS._pdf)(), o = defaults(t), ov = OVR[t.id]; if (typeof ov === 'function') ov = ov(); Object.assign(o, ov || {});
    var t0 = performance.now(), rec = { id: t.id }; window.CUR = t.id; window.PART = out;
    try {
      var r = await t.run(files, o, view); if (Array.isArray(r)) r = { files: r };
      var v = []; for (var f of (r.files || [])) v.push(f.name + '=' + (await validate(f)));
      rec.ok = true; rec.res = v.join(' | ') + (r.note ? ' NOTE:' + r.note.slice(0, 140) : '') + (r.title ? ' TITLE:' + r.title : '');
      rec.files = r.files;
    } catch (e) { rec.ok = false; rec.res = (e && e.message || String(e)).slice(0, 300); console.error(t.id, e); }
    rec.ms = Math.round(performance.now() - t0);
    files.forEach(function (x) { Pdf.closeJs(x); });
    out.push(rec);
  }
  window.LAST = out;
  return out.filter(function (r) { return !r.ok; }).map(function (r) { return 'FAIL ' + r.id + ': ' + r.res; }).join('\n') + '\n---\n' + out.length + ' tested, ' + out.filter(function (r) { return r.ok; }).length + ' ok';
};
window.report = function () { return LAST.map(function (r) { return (r.ok ? 'ok  ' : 'FAIL') + ' ' + r.id + ' (' + r.ms + 'ms): ' + r.res; }).join('\n'); };
window.dropFiles = async function (list) { // list: [[name, bytes]]
  var dt = new DataTransfer(); list.forEach(function (x) { dt.items.add(new File([x[1]], x[0], { type: mimeOf(x[0]) })); });
  var d = document.querySelector('.drop'); d.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  await new Promise(function (r) { setTimeout(r, 1500); }); return 'dropped';
};
