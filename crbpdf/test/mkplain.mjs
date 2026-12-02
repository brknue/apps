import fs from 'fs'; import {PDFDocument,StandardFonts} from 'pdf-lib';
const d=await PDFDocument.create(); d.setTitle('Plain T'); const f=await d.embedFont(StandardFonts.Helvetica);
for(let i=1;i<=3;i++){const p=d.addPage(); p.drawText('Page '+i+' text',{x:50,y:700,size:20,font:f});}
fs.writeFileSync('test/plain.pdf', await d.save({useObjectStreams:true}));
