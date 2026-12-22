'use strict';
// node build.js <app>   (budget | cards | tasks | calc | news)
// Makes work/<app>/: one offline HTML page (shared CSS/JS inlined, site links made absolute),
// icons, an Electron app (electron/) and a Capacitor project (www/, capacitor.config.json).
// CI then runs electron-builder (desktop installers) and Gradle (Android APK) in that folder.
// An app with "live" in apps.json opens that web page instead; its bundled page is offline.html.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'apps.json'), 'utf8'));
const id = process.argv[2];
const meta = cfg.apps[id];
if (!meta) { console.error('Usage: node build.js <' + Object.keys(cfg.apps).join('|') + '>'); process.exit(1); }

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
// from: text or a /g pattern. A page that no longer has it stops the build.
const swap = (html, from, to) => { const out = html.replaceAll(from, () => to); if (out === html) throw new Error(id + ': missing ' + from); return out; };
// the tag for a shared file: ../tool.css?v=2 or /apps/crb.css?v=5, whatever the version
const shared = (file) => new RegExp('<(?:link|script)[^>]*="(?:\\.\\./|/apps/)' + file + '(?:\\?v=\\d+)?"[^>]*>(?:</script>)?', 'g');
const noClose = (name, src) => { if (/<\/(script|style)/i.test(src)) throw new Error(name + ' would end the inline tag early'); return src; };

function page() {
  if (meta.live) return swap(read('pack/offline.html'), 'LIVE_URL', meta.live);
  const icon = read(id + '/icon.svg');
  let html = read(id + '/index.html');
  html = swap(html, shared('tool.css'), '<style>\n' + noClose('tool.css', read('tool.css')) + '</style>');
  html = swap(html, shared('crb.css'), '<style>\n' + noClose('crb.css', read('crb.css')) + '</style>');
  html = swap(html, shared('tool.js'), '<script>\n' + noClose('tool.js', read('tool.js')) + '</script>');
  html = swap(html, shared('directory.js'), '');                   // the site search needs the website
  html = swap(html, '<link rel="icon" href="icon.svg" type="image/svg+xml">', '<link rel="icon" href="data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64') + '">');
  html = swap(html, /\s*<p class="getapp"[\s\S]*?<\/p>/g, '');       // no "download the app" inside the app
  html = swap(html, /\s*<a class="navbtn"[^>]*>.*?<\/a>/g, '');      // nor the site's menu: its pages need the internet
  html = html.replace(/href="\//g, 'href="https://brknue.github.io/'); // site links open in the browser
  const left = html.match(/(src|href)="\.\.?\/[^>]*|<script[^>]* src=[^>]*|<link rel="stylesheet"[^>]*/);
  if (left) throw new Error(id + ': the offline app cannot load ' + left[0]);
  return html;
}

async function icons(dir) {
  const svg = read(id + '/icon.svg');
  const glyph = svg.replace(/<rect width="64" height="64" rx="14" fill="#111"\/>/, '');
  const png = (s, size) => sharp(Buffer.from(s), { density: 600 }).resize(size, size).png().toBuffer();
  // Android adaptive icon: glyph inside the middle 66% (the safe zone) on a dark background
  const fg = glyph.replace('viewBox="0 0 64 64"', 'viewBox="-16 -16 96 96"');
  const splash = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#111"/>' +
    '<g transform="translate(26 26) scale(.1875)">' + glyph.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '') + '</g></svg>';
  const out = {
    'assets/icon-only.png': await png(svg, 1024),
    'assets/icon-foreground.png': await png(fg, 1024),
    'assets/icon-background.png': await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#111111' } }).png().toBuffer(),
    'assets/splash.png': await png(splash, 2732),
    'assets/splash-dark.png': await png(splash, 2732),
    'build/icon.png': await png(svg, 512),
    'electron/icon.png': await png(svg, 256),
  };
  for (const [f, buf] of Object.entries(out)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), buf); }
}

(async () => {
  const dir = path.join(__dirname, 'work', id);
  fs.rmSync(dir, { recursive: true, force: true }); // only our own build folder
  fs.mkdirSync(path.join(dir, 'www'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'electron'), { recursive: true });
  const html = page();
  fs.writeFileSync(path.join(dir, 'www', 'index.html'), html);
  fs.writeFileSync(path.join(dir, 'electron', 'app.html'), html);
  fs.copyFileSync(path.join(__dirname, 'shell.js'), path.join(dir, 'electron', 'main.js'));
  await icons(dir);
  const name = meta.name, file = name.replace(/ /g, ''), v = meta.version || cfg.version;
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
    name: 'crb-' + id, productName: name, version: v, description: meta.desc, author: 'brknue', license: 'MIT', private: true,
    homepage: 'https://brknue.github.io/apps/', main: 'electron/main.js', live: meta.live,
    dependencies: { '@capacitor/android': '^7.6.11', '@capacitor/core': '^7.6.11' },
    devDependencies: { '@capacitor/cli': '^7.6.11', electron: '^45.8.2', 'electron-builder': '^26.18.0' },
    build: {
      appId: 'com.brknue.' + id, productName: name,
      directories: { output: 'release', buildResources: 'build' },
      files: ['electron/**', 'package.json'],
      win: { icon: 'build/icon.png', target: ['nsis'] },
      nsis: { oneClick: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, artifactName: file + '-Setup-${version}.exe' },
      // '-' signs without a certificate: Apple silicon refuses to start an app with no signature at all
      mac: { icon: 'build/icon.png', category: 'public.app-category.news', identity: '-', hardenedRuntime: false, target: [{ target: 'dmg', arch: ['universal'] }], artifactName: file + '-Mac-${version}.dmg' },
      toolsets: { appimage: '1.0.3' }, // the default AppImage format needs FUSE 2, which current Linux systems leave out
      linux: { icon: 'build/icon.png', category: 'Network', maintainer: 'brknue', target: ['AppImage', 'deb'], artifactName: file + '-Linux-${version}.${ext}' },
    },
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'capacitor.config.json'), JSON.stringify({
    appId: 'com.brknue.' + id, appName: name, webDir: 'www',
    ...(meta.live && { server: { url: meta.live, errorPath: 'index.html' } }),
    // Android 15 draws apps behind the status bar: 'auto' keeps the page clear of it
    android: { allowMixedContent: false, captureInput: true, webContentsDebuggingEnabled: false, adjustMarginsForEdgeToEdge: 'auto', ...(meta.live && { backgroundColor: '#030303' }) },
  }, null, 2));
  console.log('built', dir);
})().catch((e) => { console.error(e); process.exit(1); });
