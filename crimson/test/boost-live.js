'use strict';
// Really applies and undoes the settings of "Optimize this PC" on the PC it runs on, through the same
// code as the app, and compares every value before and after. Windows only.
//   node test/boost-live.js          this user's settings
//   node test/boost-live.js --admin  the PC-wide ones too (GitHub's Windows machine; elsewhere Windows asks)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const boost = require('../src/boost');

const ADMIN = process.argv.includes('--admin');
const SNAP = `
$o = [ordered]@{}
foreach ($x in @(
  @('HKCU:\\Software\\Microsoft\\GameBar', 'AutoGameModeEnabled'), @('HKCU:\\System\\GameConfigStore', 'GameDVR_Enabled'),
  @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', 'AppCaptureEnabled'),
  @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'HideFileExt'),
  @('HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', 'LongPathsEnabled'), @('HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', 'DisableDeleteNotification'),
  @('HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings', 'RestartNotificationsAllowed2'))) {
  $k = Get-Item -LiteralPath $x[0] -ErrorAction SilentlyContinue
  $o[$x[1]] = if ($k -and $k.GetValueNames() -contains $x[1]) { '' + $k.GetValue($x[1]) } else { 'missing' }
}
foreach ($p in 'HKCU:\\Software\\Microsoft\\DirectX\\UserGpuPreferences', 'HKCU:\\Control Panel\\Mouse', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run') {
  $k = Get-Item -LiteralPath $p -ErrorAction SilentlyContinue
  $o[$p] = if ($k) { @($k.GetValueNames() | Sort-Object | ForEach-Object { $_ + '=' + (@($k.GetValue($_)) -join ' ') }) -join '|' } else { '' }
}
$o['plan'] = (powercfg /getactivescheme) -join ''
. '${path.join(__dirname, '..', 'optimizer', 'CRB-Boost.ps1').replace(/'/g, "''")}' -Action load
Use-Native
$o['mouse'] = [CrbNative]::GetMouse() -join ' '
foreach ($k in $NV.Keys) { $o[$k] = try { '' + [CrbNative]::NvGet($NV[$k]) } catch { 'no NVIDIA' } }
ConvertTo-Json $o -Compress`;
const ps = (script) => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand',
  Buffer.from("$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [Text.Encoding]::UTF8\n" + script, 'utf16le').toString('base64')], { encoding: 'utf8' }));
const snap = () => ps(SNAP);
const changed = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);
// never in a test: drivers, cleaning, and the question about the screen
const SKIP = new Set(['gpudriver', 'windrivers', 'restore', 'refresh', 'temp', 'thumbs', 'recycle', 'cleanmgr', ...(ADMIN ? [] : ['dns'])]);

(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-live-'));
  const offline = async () => { throw new Error('offline'); };
  let checks = 0;
  for (const uses of [['gaming', 'code'], ['work']]) {
    const before = snap();
    const r = await boost.scan(uses, userData, offline);
    const startup = r.items.find((i) => i.id.startsWith('startup-') && !i.admin);
    const ids = r.items.filter((i) => !i.done && !SKIP.has(i.id) && (ADMIN || !i.admin) && (!i.id.startsWith('startup-') || i === startup)).map((i) => i.id);
    if (!ids.length) { console.log(uses.join(' + ') + ': nothing to change here'); continue; }
    const lines = [], say = (l) => { lines.push(l); console.log('  ' + l); };
    console.log(uses.join(' + ') + ': ' + ids.join(', '));
    const clean = async (t) => t.map((x) => x + ' (not run in the test)');
    let mid;
    try {
      const a = await boost.apply(ids, { userData, fetchFn: offline, downloads: userData, shell: null, clean, say });
      mid = snap();
      assert.ok(a.undo, 'something to undo'); checks++;
      // a second check must find the same things already right (the script alone, without asking Windows Update again)
      const again = ps(boost._test.command(path.join(userData, 'again.ps1'), { Action: 'scan', Genres: uses.join(',') }));
      for (const id of ids) {
        const i = again.plan.find((x) => x.id === id);
        if (['sysfiles', 'dns'].includes(id)) continue;
        assert.ok(!i || i.done, id + ' is right after applying'); checks++;
      }
    } finally { await boost.undo({ userData, say }); }
    assert.ok(!lines.some((l) => /^(FAIL|SKIP)/.test(l)), 'no failures'); checks++;
    assert.ok(changed(before, mid).length, 'the settings really changed'); checks++;
    console.log('  changed: ' + changed(before, mid).map((k) => k.split('\\').pop()).join(', '));
    assert.deepStrictEqual(snap(), before, 'every setting is back'); checks++;
    assert.ok(!boost.hasUndo(userData), 'nothing left to undo'); checks++;
  }
  fs.rmSync(userData, { recursive: true, force: true });
  console.log('ok', checks, 'live checks');
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
