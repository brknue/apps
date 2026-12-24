'use strict';
// Really fetches the graphics drivers the way the app does (Electron's own network, which has stricter rules than
// Node's) and checks the maker's signature. Nothing is started or installed.
//   npx electron test/drivers.js            AMD's installer (48 MB), and that NVIDIA has a driver for some cards
//   npx electron test/drivers.js --nvidia   NVIDIA's too (1 GB)
const { app, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const gpu = require('../src/gpudriver');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-drivers-'));
app.setPath('userData', path.join(os.tmpdir(), 'crimson-drivers-app')); // stays: Electron keeps it open
const pc = (vendor, name, laptop) => ({ laptop: !!laptop, gpus: [{ vendor, name, driver: '32.0.15.6094', radeon: '25.1.1' }] });
let bad = 0;
// a site that is down is not our bug: a warning on GitHub, not a red build. A wrong file or signature is.
const outside = (what, e) => console.log('::warning::' + what + ': ' + e.message);

async function check(what, specs, uses, want, load) {
  let d;
  try { d = await gpu.find(net.fetch, specs, uses); } catch (e) { return outside(what, e); }
  if (!d) return outside(what, new Error('nothing found, did the page change?'));
  const good = want.test(d.kind + ' ' + d.file);
  console.log(good ? 'ok    ' : 'FAIL  ', what, '->', d.kind, d.latest, d.file);
  if (!good) { bad++; return; }
  if (!load) return;
  try {
    const f = await gpu.download(net.fetch, d, dir, () => {});
    console.log('ok     ' + what + ': ' + Math.round(fs.statSync(f).size / 1e6) + ' MB, signed by ' + (await gpu._test.signer(f)).split(',')[0]);
  } catch (e) { if (/signed/.test(e.message)) { bad++; console.log('FAIL   ' + what + ': ' + e.message); } else outside(what, e); }
}

app.whenReady().then(async () => {
  const nv = process.argv.includes('--nvidia');
  await Promise.all([
    check('Radeon RX 7800 XT', pc('amd', 'AMD Radeon RX 7800 XT'), ['gaming'], /^AMD .*minimalsetup.*\.exe$/, true),
    check('RTX 5060, gaming', pc('nvidia', 'NVIDIA GeForce RTX 5060'), ['gaming'], /Game Ready.*-desktop-/, nv),
    check('RTX 5060, creating', pc('nvidia', 'NVIDIA GeForce RTX 5060'), ['create'], /Studio.*-desktop-/),
    check('RTX 4070 laptop', pc('nvidia', 'NVIDIA GeForce RTX 4070 Laptop GPU', true), ['gaming'], /-notebook-/),
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
  app.exit(bad ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
