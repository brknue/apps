// Builds CrbPDF into ONE self-contained, offline HTML file (dist/CrbPDF.html)
// and copies it to www/index.html (Android/Capacitor) and electron/app.html (PC).
'use strict';
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, ...p);
const read = (p) => fs.readFileSync(R(p), 'utf8');

function guard(name, src) {
  if (/<\/script/i.test(src) || /<!--/.test(src) || /<script/i.test(src)) throw new Error(name + ' contains a sequence that would break inline <script>');
  return src;
}

const pkg = JSON.parse(read('package.json'));
const libs = {
  pdflib: read('node_modules/pdf-lib/dist/pdf-lib.min.js'),
  fontkit: read('node_modules/@pdf-lib/fontkit/dist/fontkit.umd.min.js'),
  jszip: read('node_modules/jszip/dist/jszip.min.js'),
  pdfjs: read('node_modules/pdfjs-dist/legacy/build/pdf.min.mjs'),
  pdfjsWorker: read('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
};
for (const k in libs) guard(k, libs[k]);

const font = (f) => fs.readFileSync(R('node_modules/dejavu-fonts-ttf/ttf', f)).toString('base64');
const fonts = 'window.CRB_FONTS={sans:"' + font('DejaVuSans.ttf') + '",bold:"' + font('DejaVuSans-Bold.ttf') + '"};';

const jsDir = R('src/js');
const appJs = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort()
  .map((f) => '/* ---- ' + f + ' ---- */\n' + fs.readFileSync(path.join(jsDir, f), 'utf8')).join('\n');
guard('app', appJs);
const css = read('src/css/app.css');
const icon = read('src/icon.svg');

let html = read('src/app.html');
const put = (key, val) => { html = html.split('%%' + key + '%%').join(() => val); };
// use function replacement to avoid $-pattern surprises
function rep(key, val) { html = html.split('%%' + key + '%%').join(val); }
rep('VERSION', pkg.version);
rep('CSS', css);
rep('ICON_DATA', 'data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64'));
rep('LIB_PDFLIB', libs.pdflib);
rep('LIB_FONTKIT', libs.fontkit);
rep('LIB_JSZIP', libs.jszip);
rep('LIB_PDFJS', libs.pdfjs);
rep('LIB_PDFJS_WORKER', libs.pdfjsWorker);
rep('FONTS', fonts);
rep('APP', appJs);

fs.mkdirSync(R('dist'), { recursive: true });
fs.mkdirSync(R('www'), { recursive: true });
fs.writeFileSync(R('dist/CrbPDF.html'), html);
fs.writeFileSync(R('www/index.html'), html);
fs.writeFileSync(R('electron/app.html'), html);
fs.writeFileSync(R('dist/icon.svg'), icon);
console.log('Built dist/CrbPDF.html', (html.length / 1048576).toFixed(2) + ' MB');
