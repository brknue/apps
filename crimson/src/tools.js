'use strict';
// The 20 extra Processes tools. Each tool id maps choice -> one fixed PowerShell script.
// The page can only send a tool id and a choice name; both are looked up here, nothing else
// from the page ever reaches PowerShell. Reports only read. Tweaks change per-user settings
// that each have an "undo" choice. "Repair Windows files" asks Windows for admin (UAC).

const { execFile } = require('child_process');

const PS_HEAD = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'\n";

const FOLDERS = `
$dl = Join-Path $env:USERPROFILE 'Downloads'
$dirs = @(
  @('Downloads', $dl),
  @('Desktop', [Environment]::GetFolderPath('Desktop')),
  @('Documents', [Environment]::GetFolderPath('MyDocuments')),
  @('Pictures', [Environment]::GetFolderPath('MyPictures')),
  @('Videos', [Environment]::GetFolderPath('MyVideos')),
  @('Music', [Environment]::GetFolderPath('MyMusic')),
  @('Temp', $env:TEMP)
) | Where-Object { $_[1] -and (Test-Path $_[1]) }
`;

function regSet(key, pairs, done) {
  return `$k = '${key}'
if (-not (Test-Path $k)) { New-Item -Path $k | Out-Null }
${pairs.map(([n, v]) => `Set-ItemProperty -Path $k -Name ${n} -Value ${v} -Type DWord`).join('\n')}
'${done}'`;
}
const PERSONALIZE = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const ADVANCED = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
const VISUAL = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects';
const GAMEBAR = 'HKCU:\\Software\\Microsoft\\GameBar';

function shutdownIn(min) {
  return `shutdown.exe /a 2>&1 | Out-Null
shutdown.exe /s /t ${min * 60} /c 'Crimson: this PC shuts down in ${min} minutes. Cancel it in Crimson or run shutdown /a.'
if ($LASTEXITCODE -eq 0) { 'This PC shuts down at ' + (Get-Date).AddMinutes(${min}).ToString('t') + '. Save your work before then.' } else { 'Windows refused the timer (code ' + $LASTEXITCODE + ').' }`;
}

const TOOLS = {
  // ---------- Check (read only) ----------
  battery: { run: `
$b = Get-CimInstance Win32_Battery
if (-not $b) { 'This PC has no battery.'; return }
'Charge now: ' + ($b | Select-Object -First 1).EstimatedChargeRemaining + ' %'
$f = Join-Path $env:TEMP 'crimson-battery-report.html'
powercfg /batteryreport /output $f | Out-Null
if (Test-Path $f) { Start-Process $f; 'The full Windows battery report (design vs. full charge capacity, recent use) opened in your browser.' }
else { 'Windows could not write the battery report.' }` },

  network: { run: `
$n = Get-NetIPConfiguration | Where-Object { $_.NetAdapter.Status -eq 'Up' -and $_.IPv4DefaultGateway }
if (-not $n) { 'No network connection is up.'; return }
foreach ($c in $n) {
  $c.InterfaceAlias + '  (' + $c.NetAdapter.LinkSpeed + ')'
  '  IP address: ' + (($c.IPv4Address | ForEach-Object { $_.IPAddress }) -join ', ')
  '  Router:     ' + (($c.IPv4DefaultGateway | ForEach-Object { $_.NextHop }) -join ', ')
  '  DNS:        ' + (($c.DNSServer | Where-Object { $_.AddressFamily -eq 2 } | ForEach-Object { $_.ServerAddresses }) -join ', ')
  ''
}` },

  ping: { run: `
foreach ($h in @('1.1.1.1', '8.8.8.8', 'github.com')) {
  $r = @(Test-Connection -ComputerName $h -Count 4 -ErrorAction SilentlyContinue)
  if ($r.Count) { $h + ': ' + [math]::Round(($r | Measure-Object ResponseTime -Average).Average) + ' ms on average, ' + $r.Count + ' of 4 answered' }
  else { $h + ': no answer' }
}
'Under 30 ms is great, under 80 ms is fine for games and calls.'` },

  wifi: { run: `
$out = netsh wlan show profiles 2>&1
if ($LASTEXITCODE -ne 0) { 'No Wi-Fi on this PC (or the Wi-Fi service is off).'; return }
$names = @($out | Where-Object { $_ -match '^\\s+\\S.*\\s:\\s\\S' } | ForEach-Object { ($_ -split ':', 2)[1].Trim() } | Sort-Object -Unique)
'' + $names.Count + ' saved Wi-Fi networks (passwords are not shown):'
$names | ForEach-Object { '  ' + $_ }
'Forget old ones in Settings > Network & internet > Wi-Fi > Manage known networks.'` },

  disks: { run: `
Get-PhysicalDisk | ForEach-Object { $_.FriendlyName + '  ' + $_.MediaType + '  ' + [math]::Round($_.Size / 1GB) + ' GB  health: ' + $_.HealthStatus }
''
Get-Volume | Where-Object { $_.DriveLetter -and $_.Size } | Sort-Object DriveLetter | ForEach-Object {
  $pct = [math]::Round(100 * $_.SizeRemaining / $_.Size)
  '' + $_.DriveLetter + ':  ' + [math]::Round($_.SizeRemaining / 1GB, 1) + ' GB free of ' + [math]::Round($_.Size / 1GB, 1) + ' GB (' + $pct + ' %)' + $(if ($pct -lt 10) { '  <- almost full' } else { '' })
}` },

  programs: { run: `
$keys = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
$p = @(Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and -not $_.SystemComponent } | Sort-Object DisplayName -Unique)
'' + $p.Count + ' programs installed. Remove one in Settings > Apps > Installed apps.'
''
$p | ForEach-Object { $_.DisplayName + $(if ($_.DisplayVersion) { '   ' + $_.DisplayVersion } else { '' }) }` },

  bigfiles: { run: FOLDERS + `
$f = Get-ChildItem -Path ($dirs | Where-Object { $_[0] -ne 'Temp' } | ForEach-Object { $_[1] }) -File -Recurse -Force -ErrorAction SilentlyContinue |
  Sort-Object Length -Descending | Select-Object -First 25
if (-not $f) { 'No files found.'; return }
'The 25 biggest files in Downloads, Desktop, Documents, Pictures, Videos and Music:'
$f | ForEach-Object { ('{0,8:N0} MB  ' -f ($_.Length / 1MB)) + $_.FullName }
'Nothing was deleted.'` },

  folders: { run: FOLDERS + `
foreach ($d in $dirs) {
  $s = (Get-ChildItem -Path $d[1] -File -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
  '{0,-10} {1,8:N1} GB   {2}' -f $d[0], ($s / 1GB), $d[1]
}` },

  uptime: { run: `
$os = Get-CimInstance Win32_OperatingSystem
$up = (Get-Date) - $os.LastBootUpTime
'Running for ' + $up.Days + ' days ' + $up.Hours + ' h ' + $up.Minutes + ' min (since ' + $os.LastBootUpTime.ToString('g') + ').'
'Shut down keeps this counting (fast startup); Restart resets it and clears a lot of slowness.'
''
'Latest Windows updates:'
Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 10 |
  ForEach-Object { '  ' + $_.InstalledOn.ToString('d') + '  ' + $_.HotFixID + '  ' + $_.Description }` },

  security: { run: `
try {
  $m = Get-MpComputerStatus -ErrorAction Stop
  'Microsoft Defender: ' + $(if ($m.AntivirusEnabled) { 'on' } else { 'OFF' }) + ', real-time protection ' + $(if ($m.RealTimeProtectionEnabled) { 'on' } else { 'OFF' })
  'Virus definitions: ' + $m.AntivirusSignatureAge + ' days old' + $(if ($m.AntivirusSignatureAge -gt 3) { '  <- run Windows Update' } else { '' })
  'Last quick scan: ' + $(if ($m.QuickScanEndTime) { $m.QuickScanEndTime.ToString('g') } else { 'never' })
} catch { 'Microsoft Defender status is not available (another antivirus may be in charge).' }
Get-NetFirewallProfile -ErrorAction SilentlyContinue | ForEach-Object { 'Firewall (' + $_.Name + '): ' + $(if ($_.Enabled) { 'on' } else { 'OFF' }) }
$uac = (Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -ErrorAction SilentlyContinue).EnableLUA
'User Account Control: ' + $(if ($uac -eq 0) { 'OFF' } else { 'on' })` },

  // ---------- Clean ----------
  recent: { run: `
$r = Join-Path $env:APPDATA 'Microsoft\\Windows\\Recent'
$f = @(Get-ChildItem -Path $r -File -Filter *.lnk -Force -ErrorAction SilentlyContinue)
$f | Remove-Item -Force -ErrorAction SilentlyContinue
'Cleared ' + $f.Count + ' entries from the recent files list. The files themselves are untouched.'` },

  clipboard: { run: `
$ok = $false
try {
  [Windows.ApplicationModel.DataTransfer.Clipboard, Windows.ApplicationModel.DataTransfer, ContentType = WindowsRuntime] | Out-Null
  $ok = [Windows.ApplicationModel.DataTransfer.Clipboard]::ClearHistory()
} catch {}
try { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::Clear() } catch {}
if ($ok) { 'Clipboard and clipboard history (Win+V) cleared. Pinned items stay.' } else { 'Clipboard cleared.' }` },

  // ---------- Tweak (each has an undo) ----------
  power: {
    balanced: 'powercfg /setactive SCHEME_BALANCED; powercfg /getactivescheme',
    high: "powercfg /setactive SCHEME_MIN; if ($LASTEXITCODE -ne 0) { 'This PC hides the High performance plan; use Settings > System > Power > Power mode: Best performance.' }; powercfg /getactivescheme",
    saver: 'powercfg /setactive SCHEME_MAX; powercfg /getactivescheme',
    show: 'powercfg /getactivescheme',
  },
  theme: {
    dark: regSet(PERSONALIZE, [['AppsUseLightTheme', 0], ['SystemUsesLightTheme', 0]], 'Dark mode is on.'),
    light: regSet(PERSONALIZE, [['AppsUseLightTheme', 1], ['SystemUsesLightTheme', 1]], 'Light mode is on.'),
  },
  visual: {
    fast: regSet(VISUAL, [['VisualFXSetting', 2]], 'Set to best performance (fewer animations and shadows). Sign out and back in to see all of it.')
      + '\n' + regSet(PERSONALIZE, [['EnableTransparency', 0]], 'Transparency is off now.'),
    pretty: regSet(VISUAL, [['VisualFXSetting', 0]], 'Back to "let Windows choose". Sign out and back in to see all of it.')
      + '\n' + regSet(PERSONALIZE, [['EnableTransparency', 1]], 'Transparency is on again.'),
  },
  files: {
    show: regSet(ADVANCED, [['HideFileExt', 0], ['Hidden', 1]], 'File extensions and hidden files are shown. Press F5 in an open folder.'),
    hide: regSet(ADVANCED, [['HideFileExt', 1], ['Hidden', 2]], 'Back to the Windows default: extensions and hidden files are hidden.'),
  },
  gamemode: {
    on: regSet(GAMEBAR, [['AutoGameModeEnabled', 1]], 'Game Mode is on: Windows gives games priority and pauses updates while you play.'),
    off: regSet(GAMEBAR, [['AutoGameModeEnabled', 0]], 'Game Mode is off.'),
  },
  timer: {
    m30: shutdownIn(30),
    m60: shutdownIn(60),
    m120: shutdownIn(120),
    cancel: "shutdown.exe /a 2>&1 | Out-Null; if ($LASTEXITCODE -eq 0) { 'Shutdown timer cancelled.' } else { 'There was no shutdown timer.' }",
  },

  // ---------- Fix ----------
  explorer: { run: `
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer.exe }
'Explorer restarted: taskbar, Start and desktop were reloaded.'` },

  repair: { run: `
Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile', '-NoExit', '-Command', 'sfc /scannow; DISM /Online /Cleanup-Image /RestoreHealth'
'A PowerShell window asks for admin rights, then checks and repairs Windows system files (sfc and DISM). It takes 10 to 30 minutes; leave that window open.'` },
};

const TOOL_IDS = Object.keys(TOOLS);

function script(id, choice) {
  const t = Object.prototype.hasOwnProperty.call(TOOLS, id) ? TOOLS[id] : null;
  if (!t || !Object.prototype.hasOwnProperty.call(t, choice)) throw new Error('Unknown tool');
  return PS_HEAD + t[choice];
}

function runTool(id, choice) {
  const s = script(id, choice);
  if (process.platform !== 'win32') throw new Error('This works in the Windows app only');
  // -EncodedCommand: the script reaches PowerShell byte for byte, no command-line quoting.
  const enc = Buffer.from(s, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
      { windowsHide: true, timeout: 5 * 60000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const lines = String(stdout || '').split(/\r?\n/).map((l) => l.trimEnd());
        while (lines.length && !lines[lines.length - 1]) lines.pop();
        if (err && !lines.length) return reject(new Error(String(stderr || err.message).trim().split(/\r?\n/)[0] || 'Failed'));
        resolve(lines);
      });
  });
}

module.exports = { runTool, TOOL_IDS, _test: { TOOLS, script } };
