'use strict';
// Newest graphics driver straight from NVIDIA or AMD for the card in this PC.
// NVIDIA: the lookup behind nvidia.com/drivers, by exact card; Studio driver for creating, Game Ready
// otherwise. AMD: the installer on amd.com's driver page, which picks the right driver for the card.
// Intel cards get their driver from Windows Update. A download only counts when Windows confirms
// the maker's own digital signature on it; then the maker's installer opens.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { save } = require('./download');

const NV_LIST = 'https://www.nvidia.com/Download/API/lookupValueSearch.aspx?TypeID=';
const NV_FIND = 'https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php?func=DriverManualLookup&osID=135&languageCode=1033&dch=1&numberOfResults=1';
const NV_URL = /^https:\/\/[a-z]{2}\.download\.nvidia\.com\/Windows\/[\d.]+\/([\d.]+-(desktop|notebook)-[\w-]+\.exe)$/;
const AMD_PAGE = 'https://www.amd.com/en/support/download/drivers.html';
const AMD_URL = /https:\/\/drivers\.amd\.com\/drivers\/installer\/[\w.\/-]+\/(amd-software-adrenalin-edition-(\d+\.\d+\.\d+)-minimalsetup-\d+_web\.exe)/;
const SIGNER = { nvidia: /^CN="?NVIDIA Corporation/i, amd: /^CN="?Advanced Micro Devices/i };

const newer = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
// Windows says 32.0.16.1742, NVIDIA calls the same driver 617.42
function nvidiaVersion(windows) {
  const d = String(windows).replace(/\./g, '').slice(-5);
  return /^\d{5}$/.test(d) ? d.slice(0, 3) + '.' + d.slice(3) : null;
}
// AMD puts the day into the file name: …-261214_web.exe
const amdDate = (file) => { const m = /-(\d\d)(\d\d)(\d\d)_web/.exec(file); return m ? Date.UTC(2000 + +m[1], m[2] - 1, +m[3]) : 0; };
const rows = (xml) => [...String(xml).matchAll(/ParentID="(\d+)"[^>]*>\s*<Name>([^<]*)<\/Name>\s*<Value>(\d+)</g)].map((m) => ({ parent: m[1], name: m[2], id: m[3] }));

// The card's product number. Old laptop and desktop cards share a name; the series tells them apart.
function findCard(cardsXml, seriesXml, name, laptop) {
  const plain = (n) => n.replace(/^NVIDIA\s+/i, '').trim().toLowerCase();
  const series = new Map([...String(seriesXml).matchAll(/<Name>([^<]*)<\/Name>\s*<Value>(\d+)</g)].map((m) => [m[2], m[1]]));
  const hits = rows(cardsXml).filter((r) => plain(r.name) === plain(name));
  const notebook = (r) => /notebook/i.test(series.get(r.parent) || '');
  return hits.find((r) => notebook(r) === (laptop || /laptop/i.test(name))) || null;
}

async function text(fetchFn, url, headers) {
  const res = await fetchFn(url, { headers: { 'User-Agent': 'Crimson', ...headers } });
  if (!res.ok) throw new Error('no answer (' + res.status + ')');
  return res.text();
}

// { vendor, kind, current, latest, released, url, file, size } or null when there is nothing to look up
async function find(fetchFn, specs, genres) {
  if (specs.arm) return null; // these drivers are for Intel and AMD processors
  const gpu = specs.gpus.find((g) => g.vendor === 'nvidia') || specs.gpus.find((g) => g.vendor === 'amd');
  if (!gpu) return null;
  if (gpu.vendor === 'nvidia') {
    const [cards, series] = await Promise.all([text(fetchFn, NV_LIST + '3'), text(fetchFn, NV_LIST + '2')]);
    const card = findCard(cards, series, gpu.name, specs.laptop);
    if (!card) return null;
    const studio = genres.includes('create') && !genres.includes('gaming');
    const j = JSON.parse(await text(fetchFn, `${NV_FIND}&psfid=${card.parent}&pfid=${card.id}&upCRD=${studio ? 1 : 0}`));
    const d = j.IDS && j.IDS[0] && j.IDS[0].downloadInfo;
    const m = d && NV_URL.exec(d.DownloadURL);
    if (!m) return null;
    return { vendor: 'nvidia', kind: studio ? 'NVIDIA Studio driver' : 'NVIDIA Game Ready driver', current: nvidiaVersion(gpu.driver), latest: d.Version, released: Date.parse(d.ReleaseDateTime) || 0, url: d.DownloadURL, file: m[1], size: d.DownloadURLFileSize };
  }
  const m = AMD_URL.exec(await text(fetchFn, AMD_PAGE));
  if (!m) return null;
  return { vendor: 'amd', kind: 'AMD Software: Adrenalin Edition', current: gpu.radeon || null, latest: m[2], released: amdDate(m[1]), url: m[0], file: m[1], size: '' };
}

function signer(file) {
  // started from PowerShell 7, its module path keeps Windows PowerShell from loading the signature check
  const env = { ...process.env, CRB_FILE: file };
  delete env.PSModulePath;
  const cmd = "$ErrorActionPreference = 'Stop'; $s = Get-AuthenticodeSignature -LiteralPath $env:CRB_FILE; if ($s.Status -eq 'Valid') { $s.SignerCertificate.Subject }";
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 120000, env },
    (err, out, stderr) => (err ? reject(new Error('Windows could not check the signature, so the download was deleted: ' + String(stderr || err.message).trim().split(/\r?\n/)[0])) : resolve(String(out).trim()))));
}

async function download(fetchFn, d, dir, onProgress) {
  const disk = fs.statfsSync(dir);
  if (disk.bavail * disk.bsize < 4e9) throw new Error('Free at least 4 GB first, the driver needs room to unpack');
  // AMD only hands out the file when the visitor comes from its own site; Electron blocks a full page address here
  const res = await fetchFn(d.url, { headers: { 'User-Agent': 'Crimson', Referer: `https://www.${d.vendor}.com/` } });
  if (!res.ok || !res.body || /text\/html/i.test(res.headers.get('content-type') || '')) throw new Error('Download failed (' + res.status + ')');
  const dl = await save(res, path.join(dir, d.file), 0, onProgress);
  const file = dl.finish(); // Windows only checks signatures on files that end in .exe
  try {
    if (!SIGNER[d.vendor].test(await signer(file))) throw new Error('The download was not signed by its maker and was deleted');
  } catch (e) { fs.rmSync(file, { force: true }); throw e; }
  return file;
}

module.exports = { find, download, newer, _test: { amdDate, nvidiaVersion, findCard, NV_URL, AMD_URL, SIGNER, signer } };
