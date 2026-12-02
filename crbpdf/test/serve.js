const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/t') {
    let h = fs.readFileSync(path.join(root, 'dist/CrbPDF.html'), 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
    const at = h.lastIndexOf('</body>'); h = h.slice(0, at) + '<script src="/test/harness.js"></script>' + h.slice(at);
    r.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }); return r.end(h);
  }
  if (u === '/') u = '/dist/CrbPDF.html';
  const f = path.join(root, u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
  const t = { '.html': 'text/html', '.pdf': 'application/pdf', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(f)] || 'application/octet-stream';
  r.writeHead(200, { 'Content-Type': t, 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r);
}).listen(5178, () => console.log('http://localhost:5178'));
