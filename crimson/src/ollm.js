'use strict';
// "Download OLLM": finds the newest stable OLLM release on GitHub (brknue/OLLM), downloads the
// Windows installer into the Downloads folder with progress, checks it against the release's
// SHA256SUMS.txt, and starts it when the user clicks Install. Also detects an installed OLLM
// and starts it. The page never passes a URL or a path; only the release found here is used.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const API = 'https://api.github.com/repos/brknue/OLLM/releases?per_page=30';
const ASSET = /^https:\/\/github\.com\/brknue\/OLLM\/releases\/download\/v(\d+\.\d+\.\d+)\/OLLM-Setup-\1\.exe$/;
const SUMS = /^https:\/\/github\.com\/brknue\/OLLM\/releases\/download\/v\d+\.\d+\.\d+\/SHA256SUMS\.txt$/;

let found = null; // newest release from the last check
let downloaded = null; // verified installer path

function parse(v) { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v)); return m ? m.slice(1).map(Number) : null; }
function isNewer(a, b) { const x = parse(a), y = parse(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }

// Newest stable release that has a Windows installer and a checksum file.
function pickLatest(releases) {
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    const m = /^v(\d+\.\d+\.\d+)$/.exec(r && r.tag_name);
    if (!m || r.draft || r.prerelease) continue;
    const exe = (r.assets || []).find((a) => ASSET.test(a.browser_download_url || ''));
    const sums = (r.assets || []).find((a) => SUMS.test(a.browser_download_url || ''));
    if (!exe || !sums) continue;
    if (!best || isNewer(m[1], best.version)) best = { version: m[1], url: exe.browser_download_url, name: exe.name, size: exe.size || 0, sums: sums.browser_download_url, page: r.html_url };
  }
  return best;
}

// The SHA-256 for one file name from a sha256sum-style list.
function sumFor(text, name) {
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m && m[2] === name) return m[1];
  }
  return null;
}

function installedPath() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const candidates = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'OLLM', 'OLLM.exe'), process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'OLLM', 'OLLM.exe')].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return Promise.resolve(c);
  // A custom install folder is recorded in the uninstall entry.
  const cmd = "$k = Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' -ErrorAction SilentlyContinue | Get-ItemProperty -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'OLLM *' } | Select-Object -First 1; if ($k) { $k.InstallLocation }";
  return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 20000 }, (err, out) => {
    const dir = String(out || '').trim().replace(/^"|"$/g, '');
    const exe = dir && path.join(dir, 'OLLM.exe');
    resolve(!err && exe && path.isAbsolute(exe) && fs.existsSync(exe) ? exe : null);
  }));
}

async function status(fetchFn) {
  const exe = await installedPath();
  let latest = null, error = null;
  try {
    const res = await fetchFn(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Crimson' } });
    if (!res.ok) throw new Error('GitHub did not answer (' + res.status + ')');
    latest = pickLatest(await res.json());
    if (!latest) throw new Error('No OLLM release is available yet');
  } catch (e) { error = e.message; }
  found = latest;
  return { installed: !!exe, latest: latest && { version: latest.version, size: latest.size, page: latest.page }, error, ready: !!(downloaded && found && downloaded.version === found.version && fs.existsSync(downloaded.file)) };
}

// Streams the installer to Downloads, reporting progress, then verifies its SHA-256.
async function download(fetchFn, downloadsDir, onProgress) {
  if (process.platform !== 'win32') throw new Error('OLLM for Windows can only be installed on Windows');
  if (!found) throw new Error('Check for OLLM first');
  const sres = await fetchFn(found.sums, { headers: { 'User-Agent': 'Crimson' } });
  if (!sres.ok) throw new Error('Could not get the checksum file (' + sres.status + ')');
  const expected = sumFor(await sres.text(), found.name);
  if (!expected) throw new Error('The release has no checksum for ' + found.name);
  const res = await fetchFn(found.url, { headers: { 'User-Agent': 'Crimson' } });
  if (!res.ok || !res.body) throw new Error('Download failed (' + res.status + ')');
  const total = Number(res.headers.get('content-length')) || found.size;
  const dir = downloadsDir && fs.existsSync(downloadsDir) ? downloadsDir : os.tmpdir();
  const file = path.join(dir, found.name);
  const part = file + '.part';
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(part);
  let got = 0, last = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      got += chunk.length;
      if (Date.now() - last > 250) { last = Date.now(); onProgress({ received: got, total }); }
    }
  } finally { await new Promise((r) => out.end(r)); }
  onProgress({ received: got, total });
  if (hash.digest('hex') !== expected) { fs.rmSync(part, { force: true }); throw new Error('The download did not match its checksum and was deleted. Try again.'); }
  fs.renameSync(part, file);
  downloaded = { version: found.version, file };
  return { version: found.version, file };
}

// Starts the verified installer (Windows shows its own setup window).
async function install(shell) {
  if (!downloaded || !fs.existsSync(downloaded.file)) throw new Error('Download OLLM first');
  const err = await shell.openPath(downloaded.file);
  if (err) throw new Error(err);
  return { started: true, file: downloaded.file };
}

async function launch(shell) {
  const exe = await installedPath();
  if (!exe) return { started: false };
  const err = await shell.openPath(exe);
  if (err) throw new Error(err);
  return { started: true };
}

module.exports = { status, download, install, launch, _test: { pickLatest, sumFor, isNewer } };
