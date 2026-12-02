import fs from 'fs'; import { createRequire } from 'module'; const require = createRequire(import.meta.url);
globalThis.window = globalThis; globalThis.PDFLib = require('pdf-lib');
const vm = require('vm');
for (const f of ['00-util.js','01-crypto.js']) vm.runInThisContext(fs.readFileSync('src/js/'+f,'utf8').replace(/^'use strict';/,''), {filename:f});
const { PDFDocument, StandardFonts } = PDFLib;
const doc = await PDFDocument.create(); doc.setTitle('Secret title'); const p = doc.addPage(); const f = await doc.embedFont(StandardFonts.Helvetica);
p.drawText('Hello encrypted world', {x:50,y:700,font:f,size:24});
const enc = await CRB.Sec.encryptAndSave(doc, 'abc', 'own', {copy:false});
fs.writeFileSync('test/enc.pdf', enc); console.log('encrypted size', enc.length);
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
for (const pw of ['abc','own','bad']) { try { const d = await pdfjs.getDocument({data:new Uint8Array(enc), password:pw}).promise; const pg=await d.getPage(1); const tc=await pg.getTextContent(); const md=await d.getMetadata(); console.log('pdfjs', pw, 'OK:', tc.items.map(i=>i.str).join(''), '| title:', md.info.Title, '| perms:', await d.getPermissions()); } catch(e){ console.log('pdfjs', pw, 'FAIL', e.name); } }
for (const pw of ['abc','own','bad','']) { try { const r = await CRB.Sec.openEncrypted(enc, pw); const out = await r.doc.save(); const d = await pdfjs.getDocument({data:out}).promise; const tc=await (await d.getPage(1)).getTextContent(); console.log('crb decrypt', pw, 'OK', tc.items.map(i=>i.str).join(''), (await d.getMetadata()).info.Title, r.info); } catch(e){ console.log('crb decrypt', pw, 'FAIL', e.code||e.message); } }
