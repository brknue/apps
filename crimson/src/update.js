'use strict';
// "Check for updates": asks GitHub for the newest crimson-vX.Y.Z release of brknue/apps.
// Installing: download the release zip, then a small PowerShell script waits for Crimson to
// close, unpacks the zip over the install folder and starts Crimson again.
// The page can only ask to check, or to install the release found by the last check;
// it never passes a URL or a path.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const API = 'https://api.github.com/repos/brknue/apps/releases?per_page=50';
const ASSET = /^https:\/\/github\.com\/brknue\/apps\/releases\/download\/crimson-v\d+\.\d+\.\d+\/Crimson-Windows-\d+\.\d+\.\d+\.zip$/;

let found = null; // result of the last check, used by install()

function parse(v) { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v)); return m ? m.slice(1).map(Number) : null; }
function isNewer(a, b) { // is version a newer than b?
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// Newest published Crimson release with a Windows zip, from the GitHub releases list.
function pickLatest(releases) {
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    const m = /^crimson-v(\d+\.\d+\.\d+)$/.exec(r && r.tag_name);
    if (!m || r.draft || r.prerelease) continue;
    const asset = (r.assets || []).find((a) => ASSET.test(a.browser_download_url || ''));
    if (!asset) continue;
    if (!best || isNewer(m[1], best.version)) best = { version: m[1], url: asset.browser_download_url, page: r.html_url, size: asset.size || 0 };
  }
  return best;
}

async function check(fetchFn, current) {
  const res = await fetchFn(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Crimson' } });
  if (!res.ok) throw new Error('GitHub did not answer (' + res.status + '). Try again later.');
  const latest = pickLatest(await res.json());
  if (!latest) throw new Error('No Crimson release found on GitHub.');
  found = isNewer(latest.version, current) ? latest : null;
  return { current, latest: latest.version, newer: !!found, page: latest.page, size: latest.size };
}

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'"; // PowerShell single-quoted string

// "upload crimson": put the newest Crimson from GitHub into <folder>\Crimson (a USB stick or any
// folder the user picked in the Windows folder dialog). Unpacked beside the zip first, then copied.
async function copyLatest(fetchFn, folder) {
  if (process.platform !== 'win32') throw new Error('This works in the Windows app only');
  if (!folder || !path.isAbsolute(folder)) throw new Error('Pick a folder');
  const res = await fetchFn(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Crimson' } });
  if (!res.ok) throw new Error('GitHub did not answer (' + res.status + '). Try again later.');
  const latest = pickLatest(await res.json());
  if (!latest) throw new Error('No Crimson release found on GitHub.');
  const dl = await fetchFn(latest.url, { headers: { 'User-Agent': 'Crimson' } });
  if (!dl.ok) throw new Error('Download failed (' + dl.status + ')');
  const buf = Buffer.from(await dl.arrayBuffer());
  if (buf.length < 1e6 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('The download is not a Crimson zip');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-copy-'));
  const dest = path.join(folder, 'Crimson');
  try {
    const zip = path.join(work, 'Crimson.zip');
    fs.writeFileSync(zip, buf);
    const script = "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'\n" +
      `Expand-Archive -Path ${q(zip)} -DestinationPath ${q(path.join(work, 'new'))} -Force\n` +
      `if (-not (Test-Path ${q(path.join(work, 'new', 'Crimson.exe'))})) { throw 'Crimson.exe missing in the zip' }\n` +
      `New-Item -ItemType Directory -Path ${q(dest)} -Force | Out-Null\n` +
      `Copy-Item -Path ${q(path.join(work, 'new', '*'))} -Destination ${q(dest)} -Recurse -Force`;
    await new Promise((resolve, reject) => execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, timeout: 10 * 60000 },
      (err, out, stderr) => (err ? reject(new Error(String(stderr || err.message).trim().split(/\r?\n/)[0] || 'Copy failed')) : resolve())));
    if (!fs.existsSync(path.join(dest, 'Crimson.exe'))) throw new Error('Copy failed: Crimson.exe is not in ' + dest);
  } finally {
    fs.rmSync(work, { recursive: true, force: true }); // our own temp folder only
  }
  return { version: latest.version, folder: dest };
}

async function install(fetchFn, app) {
  if (!found) throw new Error('Check for updates first');
  if (process.platform !== 'win32') throw new Error('Updating works in the Windows app only');
  if (!app.isPackaged) throw new Error('This is the developer version: update it with git pull');
  const dir = path.dirname(process.execPath);
  try { fs.accessSync(dir, fs.constants.W_OK); } catch { throw new Error('Crimson cannot write to ' + dir + '. Download the new zip from the release page instead.'); }

  const res = await fetchFn(found.url, { headers: { 'User-Agent': 'Crimson' } });
  if (!res.ok) throw new Error('Download failed (' + res.status + ')');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1e6 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('The download is not a Crimson zip');

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-update-'));
  const zip = path.join(work, 'Crimson.zip');
  fs.writeFileSync(zip, buf);
  // Unpack next to the zip first, so a broken zip never touches the installed app.
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    `  Wait-Process -Id ${process.pid} -Timeout 60 -ErrorAction SilentlyContinue`,
    `  Expand-Archive -Path ${q(zip)} -DestinationPath ${q(path.join(work, 'new'))} -Force`,
    `  if (-not (Test-Path ${q(path.join(work, 'new', 'Crimson.exe'))})) { throw 'Crimson.exe missing in the zip' }`,
    `  Copy-Item -Path ${q(path.join(work, 'new', '*'))} -Destination ${q(dir)} -Recurse -Force`,
    // only our own temp folder (crimson-update-*); kept when something failed, with error.txt
    `  Remove-Item -LiteralPath ${q(work)} -Recurse -Force -ErrorAction SilentlyContinue`,
    `} catch { Set-Content -Path ${q(path.join(work, 'error.txt'))} -Value $_ }`,
    `Start-Process -FilePath ${q(path.join(dir, 'Crimson.exe'))}`,
  ].join('\n');
  const enc = Buffer.from(script, 'utf16le').toString('base64');
  // Child processes of Crimson are closed together with it (Chromium's job object), so the
  // updater is started through WMI instead: it then outlives Crimson and can restart it.
  const cmd = 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ' + enc;
  const launcher = '$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }; ' +
    '(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ' + q(cmd) + '; ProcessStartupInformation = $si }).ReturnValue';
  const rc = await new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', launcher],
    { windowsHide: true, timeout: 60000 }, (err, out) => resolve(err ? -1 : parseInt(String(out).trim(), 10))));
  if (rc !== 0) throw new Error('Windows did not start the updater (code ' + rc + ')');
  setTimeout(() => app.quit(), 300);
  return { version: found.version };
}

module.exports = { check, install, copyLatest, _test: { isNewer, pickLatest, q } };
