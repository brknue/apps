import fs from 'fs'; import { createRequire } from 'module'; const require = createRequire(import.meta.url);
globalThis.window = globalThis; globalThis.PDFLib = require('pdf-lib'); const vm = require('vm');
for (const f of ['00-util.js','01-crypto.js']) vm.runInThisContext(fs.readFileSync('src/js/'+f,'utf8').replace(/^'use strict';/,''), {filename:f});
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
for (const f of fs.readdirSync('test').filter(f=>f.startsWith('enc-'))) for (const pw of ['u1','o1','x']) {
  try { const r = await CRB.Sec.openEncrypted(new Uint8Array(fs.readFileSync('test/'+f)), pw); const out = await r.doc.save();
   const d = await pdfjs.getDocument({data:out}).promise; let t=''; for(let i=1;i<=d.numPages;i++){t+=(await (await d.getPage(i)).getTextContent()).items.map(x=>x.str).join('')+'|';}
   console.log(f, pw, 'OK', t, (await d.getMetadata()).info.Title, JSON.stringify(r.info)); } catch(e){ console.log(f,pw,'FAIL',e.code||e.message); } }
