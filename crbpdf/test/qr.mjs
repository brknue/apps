import fs from 'fs'; import { createRequire } from 'module'; const require = createRequire(import.meta.url);
globalThis.window = globalThis; const vm = require('vm'); const QRC = require('qrcode');
vm.runInThisContext(fs.readFileSync('src/js/00-util.js','utf8').replace(/^'use strict';/,'').replace("var PL = window.PDFLib;",""));
vm.runInThisContext(fs.readFileSync('src/js/05-qr.js','utf8').replace(/^'use strict';/,''));
let ok=0, bad=0;
const texts=['hello','https://example.com/some/long/path?with=query&and=more','x'.repeat(300),'Ünïcødé ✓ 漢字','A'.repeat(1200),'1234567890'.repeat(50)];
for (const t of texts) for (const e of ['L','M','Q','H']) for (let m=0;m<8;m++){
  const mine = CRB.QR.encode(t,e,m);
  const ref = QRC.create([{data:Buffer.from(t,'utf8'),mode:'byte'}],{errorCorrectionLevel:e, maskPattern:m, version: mine.version, toSJISFunc:null});
  const sz=ref.modules.size; let same = sz===mine.size;
  for(let y=0;same&&y<sz;y++)for(let x=0;x<sz;x++) if(!!ref.modules.get(y,x)!==mine.modules[y][x]){same=false;break;}
  same?ok++:bad++; if(!same&&bad<4) console.log('MISMATCH',t.slice(0,20),e,m,mine.version, ref.segments.map(s=>s.mode.id));
}
console.log('ok',ok,'bad',bad);
