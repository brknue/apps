'use strict';
// The 30 extra Processes tools. Each tool id maps choice -> one fixed PowerShell script.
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

  netfix: { run: `
Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile', '-NoExit', '-Command', 'ipconfig /flushdns; ipconfig /release; ipconfig /renew; netsh winsock reset; Write-Host; Write-Host Done. Restart the PC to finish the network reset. -ForegroundColor Green'
'A PowerShell window asks for admin rights, then clears the DNS cache, gets a fresh IP address from your router and resets Winsock.'
'Your Wi-Fi drops for a few seconds. Restart the PC afterwards. Static IP settings and saved Wi-Fi networks are kept.'` },

  // ---------- More checks (read only) ----------
  specs: { run: `
$os = Get-CimInstance Win32_OperatingSystem
$cv = Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows NT\\CurrentVersion' -ErrorAction SilentlyContinue
'WINDOWS'
'  ' + $os.Caption + ' ' + $cv.DisplayVersion + ' (build ' + $os.BuildNumber + '.' + $cv.UBR + ', ' + $os.OSArchitecture + ')'
'  Installed ' + $os.InstallDate.ToString('d') + ', PC name ' + $env:COMPUTERNAME
''
'PROCESSOR'
Get-CimInstance Win32_Processor | ForEach-Object { '  ' + $_.Name.Trim(); '  ' + $_.NumberOfCores + ' cores, ' + $_.NumberOfLogicalProcessors + ' threads, up to ' + [math]::Round($_.MaxClockSpeed / 1000, 2) + ' GHz' }
''
'GRAPHICS'
$vram = @{}
Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.DriverDesc -and $_.'HardwareInformation.qwMemorySize') { $vram[$_.DriverDesc] = [math]::Round($_.'HardwareInformation.qwMemorySize' / 1GB, 1) } }
Get-CimInstance Win32_VideoController | ForEach-Object {
  $m = if ($vram[$_.Name]) { '' + $vram[$_.Name] + ' GB' } elseif ($_.AdapterRAM) { '' + [math]::Round($_.AdapterRAM / 1GB, 1) + ' GB' } else { '?' }
  '  ' + $_.Name + '  (' + $m + ' video memory, driver ' + $_.DriverVersion + ')'
  if ($_.CurrentHorizontalResolution) { '  Screen: ' + $_.CurrentHorizontalResolution + ' x ' + $_.CurrentVerticalResolution + ' at ' + $_.CurrentRefreshRate + ' Hz' }
}
''
'MEMORY'
$sticks = @(Get-CimInstance Win32_PhysicalMemory)
$slots = (Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum).Sum
'  ' + [math]::Round(($sticks | Measure-Object Capacity -Sum).Sum / 1GB) + ' GB in ' + $sticks.Count + ' of ' + $slots + ' slots'
$sticks | ForEach-Object { '  ' + [math]::Round($_.Capacity / 1GB) + ' GB  ' + $(if ($_.ConfiguredClockSpeed) { '' + $_.ConfiguredClockSpeed + ' MT/s' } else { '' }) + '  ' + ('' + $_.Manufacturer).Trim() + ' ' + ('' + $_.PartNumber).Trim() }
''
'STORAGE'
Get-PhysicalDisk | ForEach-Object { '  ' + $_.FriendlyName + '  ' + $_.MediaType + ' ' + $_.BusType + '  ' + [math]::Round($_.Size / 1GB) + ' GB' }
''
'MOTHERBOARD'
$bb = Get-CimInstance Win32_BaseBoard; $bios = Get-CimInstance Win32_BIOS
'  ' + $bb.Manufacturer + ' ' + $bb.Product
'  BIOS ' + $bios.SMBIOSBIOSVersion + ' from ' + $bios.ReleaseDate.ToString('d') + $(if (((Get-Date) - $bios.ReleaseDate).Days -gt 1095) { '  <- over 3 years old, check the maker for an update' } else { '' })` },

  startup: { run: `
$approved = @{}
foreach ($k in 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder') {
  $p = Get-ItemProperty $k -ErrorAction SilentlyContinue
  if ($p) { $p.PSObject.Properties | Where-Object { $_.Value -is [byte[]] } | ForEach-Object { $approved[$_.Name] = ($_.Value[0] % 2 -eq 0) } }
}
$items = @(Get-CimInstance Win32_StartupCommand | Sort-Object Name -Unique)
$on = @($items | Where-Object { $approved[$_.Name] -ne $false -and $approved[[IO.Path]::GetFileName($_.Command)] -ne $false })
'' + $items.Count + ' programs can start with Windows; ' + $on.Count + ' are switched on.'
''
foreach ($i in $items) {
  $state = if ($on -contains $i) { 'ON ' } else { 'off' }
  $where = if ($i.Location -match 'HKLM|Common') { 'all users' } else { 'you' }
  '  [' + $state + ']  ' + $i.Name + '   (' + $where + ')'
}
''
$t = @(Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.State -ne 'Disabled' -and $_.TaskPath -notlike '\\Microsoft\\*' -and ($_.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' }) })
if ($t.Count) { 'Also started at sign-in by scheduled tasks:'; $t | ForEach-Object { '  ' + $_.TaskName } ; '' }
'Fewer ON items = faster start. Switch them in Task Manager (Ctrl+Shift+Esc) > Startup apps.'` },

  memory: { run: `
$os = Get-CimInstance Win32_OperatingSystem
$tot = $os.TotalVisibleMemorySize / 1MB; $free = $os.FreePhysicalMemory / 1MB
'Memory in use: ' + [math]::Round($tot - $free, 1) + ' of ' + [math]::Round($tot, 1) + ' GB (' + [math]::Round(100 * ($tot - $free) / $tot) + ' %)' + $(if (($tot - $free) / $tot -gt 0.85) { '  <- nearly full, close something' } else { '' })
$cpu = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
'Processor load: ' + [math]::Round($cpu) + ' %'
''
$perf = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -notin '_Total', 'Idle' }
$cores = [Environment]::ProcessorCount
'BUSIEST NOW (processor)'
$perf | Group-Object { $_.Name -replace '#\\d+$', '' } | ForEach-Object { [pscustomobject]@{ N = $_.Name; P = ($_.Group | Measure-Object PercentProcessorTime -Sum).Sum / $cores } } |
  Sort-Object P -Descending | Select-Object -First 8 | ForEach-Object { '  {0,5:N1} %   {1}' -f $_.P, $_.N }
''
'MOST MEMORY (apps added up)'
Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ N = $_.Name; M = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum; C = $_.Count } } |
  Sort-Object M -Descending | Select-Object -First 12 | ForEach-Object { '  {0,7:N0} MB   {1}{2}' -f ($_.M / 1MB), $_.N, $(if ($_.C -gt 1) { '  (' + $_.C + ' processes)' } else { '' }) }
''
'End one in the Processes list above, or in Task Manager.'` },

  crashes: { run: `
$since = (Get-Date).AddDays(-30)
$sys = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41; StartTime = $since } -ErrorAction SilentlyContinue)
$bsod = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; StartTime = $since } -ErrorAction SilentlyContinue)
$app = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; Id = 1000; StartTime = $since } -ErrorAction SilentlyContinue)
$hang = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Hang'; StartTime = $since } -ErrorAction SilentlyContinue)
$disk = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'disk', 'Ntfs'; Level = 1, 2, 3; StartTime = $since } -ErrorAction SilentlyContinue)
'THE LAST 30 DAYS'
'  Blue screens:            ' + $bsod.Count
'  Sudden power-offs/resets: ' + $sys.Count
'  App crashes:             ' + $app.Count
'  Apps that froze:         ' + $hang.Count
'  Disk warnings:           ' + $disk.Count + $(if ($disk.Count -gt 0) { '  <- back up your files and run Disk health' } else { '' })
if ($bsod.Count + $sys.Count) { ''; 'When the PC went down:'; ($bsod + $sys) | Sort-Object TimeCreated -Descending | Select-Object -First 8 | ForEach-Object { '  ' + $_.TimeCreated.ToString('g') + $(if ($_.Id -eq 41) { '  turned off without shutting down (power cut, freeze or held power button)' } else { '  blue screen' }) } }
if ($app.Count) { ''; 'Apps that crashed most:'; $app | ForEach-Object { $_.Properties[0].Value } | Group-Object | Sort-Object Count -Descending | Select-Object -First 8 | ForEach-Object { '  ' + $_.Count + 'x  ' + $_.Name } }
''
if ($bsod.Count + $sys.Count + $app.Count -eq 0) { 'All quiet: no crashes this month.' } else { 'Tips: update the crashing app and your graphics driver; repeated blue screens often mean a driver or RAM problem (try Repair Windows files).' }` },

  drivers: { run: `
$bad = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -ne 0 -and $_.ConfigManagerErrorCode -ne 22 })
if ($bad.Count) { 'DEVICES WITH A PROBLEM'; $bad | ForEach-Object { '  ' + $_.Name + '  (error ' + $_.ConfigManagerErrorCode + ')' }; 'Open Device Manager (Win+X > Device Manager) to update or reinstall them.' } else { 'Every device works (no problems in Device Manager).' }
''
'MAIN DRIVERS'
Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceClass -in 'DISPLAY', 'NET', 'MEDIA', 'BLUETOOTH' -and $_.DriverDate -and $_.DriverProviderName -ne 'Microsoft' } |
  Sort-Object DeviceClass, DeviceName -Unique | ForEach-Object {
    $age = ((Get-Date) - $_.DriverDate).Days
    '  ' + $_.DeviceName + '  v' + $_.DriverVersion + '  from ' + $_.DriverDate.ToString('d') + $(if ($age -gt 1095) { '  <- over 3 years old' } else { '' })
  }
''
'Get new drivers from the PC or chip maker (NVIDIA, AMD, Intel, Realtek) or Windows Update > Advanced options > Optional updates.'` },

  ports: { run: `
$names = @{}; Get-Process | ForEach-Object { $names[$_.Id] = $_.ProcessName }
$est = @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Where-Object { $_.RemoteAddress -notmatch '^(127\\.|::1)' })
'APPS TALKING TO THE INTERNET NOW (' + $est.Count + ' connections)'
$est | Group-Object { $n = $names[[int]$_.OwningProcess]; if ($n) { $n } else { 'system' } } | Sort-Object Count -Descending | Select-Object -First 12 | ForEach-Object {
  '  {0,3}x  {1}   -> {2}' -f $_.Count, $_.Name, ((@($_.Group | ForEach-Object { $_.RemoteAddress }) | Select-Object -Unique -First 3) -join ', ')
}
''
$lis = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -notmatch '^(127\\.|::1)' })
'OPEN TO YOUR NETWORK (listening ports)'
$lis | Sort-Object LocalPort -Unique | ForEach-Object { $n = $names[[int]$_.OwningProcess]; '  port {0,-6} {1}' -f $_.LocalPort, $(if ($n) { $n } else { 'system' }) }
''
'svchost, System, lsass and wininit are Windows itself. An app you do not know? Search its name or check it with your antivirus.'` },

  speedtest: { run: `
$wc = New-Object System.Net.WebClient
$sw = [Diagnostics.Stopwatch]::StartNew()
try { [void]$wc.DownloadData('https://speed.cloudflare.com/__down?bytes=1000') } catch { 'No internet connection (or speed.cloudflare.com is blocked).'; return }
$ping = $sw.ElapsedMilliseconds
$best = 0
foreach ($mb in 10, 25) {
  $sw.Restart(); $d = $wc.DownloadData('https://speed.cloudflare.com/__down?bytes=' + ($mb * 1000000)); $s = $sw.Elapsed.TotalSeconds
  $mbps = [math]::Round($d.Length * 8 / 1e6 / $s, 1)
  '  ' + $mb + ' MB in ' + [math]::Round($s, 1) + ' s = ' + $mbps + ' Mbit/s'
  if ($mbps -gt $best) { $best = $mbps }
}
''
'Download speed: about ' + $best + ' Mbit/s (' + [math]::Round($best / 8, 1) + ' MB/s)'
'First answer took ' + $ping + ' ms'
'What it is good for: ' + $(if ($best -ge 100) { 'everything, 4K streams on several screens at once' } elseif ($best -ge 25) { '4K streaming, video calls and big downloads' } elseif ($best -ge 10) { 'HD streaming and video calls' } else { 'browsing and music; video may stutter' })
'Wi-Fi far from the router is often the bottleneck: try it next to the router or with a cable.'` },

  // ---------- More cleaning ----------
  browsercache: (() => {
    const find = `
$l = $env:LOCALAPPDATA
$b = @(
  @('Chrome', 'chrome', (Join-Path $l 'Google\\Chrome\\User Data')),
  @('Edge', 'msedge', (Join-Path $l 'Microsoft\\Edge\\User Data')),
  @('Brave', 'brave', (Join-Path $l 'BraveSoftware\\Brave-Browser\\User Data')),
  @('Opera', 'opera', (Join-Path $env:APPDATA 'Opera Software\\Opera Stable')),
  @('Firefox', 'firefox', (Join-Path $l 'Mozilla\\Firefox\\Profiles'))
) | Where-Object { Test-Path $_[2] }
if (-not $b) { 'No supported browser found (Chrome, Edge, Brave, Opera, Firefox).'; return }
function CacheDirs($root) { @(Get-ChildItem -Path $root -Directory -Recurse -Depth 3 -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -in 'Cache_Data', 'Code Cache', 'GPUCache', 'cache2', 'ShaderCache', 'GrShaderCache' }) }
function SizeOf($dirs) { ($dirs | ForEach-Object { Get-ChildItem -Path $_.FullName -File -Recurse -Force -ErrorAction SilentlyContinue } | Measure-Object Length -Sum).Sum }
`;
    return {
      show: find + `
foreach ($x in $b) { '{0,-8} {1,8:N0} MB of cache{2}' -f $x[0], ((SizeOf (CacheDirs $x[2])) / 1MB), $(if (Get-Process $x[1] -ErrorAction SilentlyContinue) { '   (open now)' } else { '' }) }
''
'Clearing the cache frees space and fixes pages that load wrong. Logins, passwords, history and bookmarks are not touched.'`,
      clear: find + `
$total = 0
foreach ($x in $b) {
  if (Get-Process $x[1] -ErrorAction SilentlyContinue) { $x[0] + ': skipped, it is open. Close it fully (also from the tray) and try again.'; continue }
  $dirs = CacheDirs $x[2]; $before = SizeOf $dirs
  $dirs | ForEach-Object { Get-ChildItem -Path $_.FullName -File -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue }
  $freed = $before - (SizeOf $dirs); $total += $freed
  $x[0] + ': ' + [math]::Round($freed / 1MB) + ' MB cleared'
}
'Freed ' + [math]::Round($total / 1MB) + ' MB. Logins, passwords, history and bookmarks are untouched; pages load a bit slower the first time.'`,
    };
  })(),

  recycle: {
    show: `
$items = @((New-Object -ComObject Shell.Application).Namespace(10).Items())
$size = ($items | ForEach-Object { $_.ExtendedProperty('Size') } | Measure-Object -Sum).Sum
'The Recycle Bin holds ' + $items.Count + ' items, ' + [math]::Round($size / 1MB) + ' MB.'
$items | Sort-Object { $_.ExtendedProperty('Size') } -Descending | Select-Object -First 10 | ForEach-Object { '  {0,7:N1} MB  {1}' -f ($_.ExtendedProperty('Size') / 1MB), $_.Name }`,
    empty: `
$items = @((New-Object -ComObject Shell.Application).Namespace(10).Items())
$size = ($items | ForEach-Object { $_.ExtendedProperty('Size') } | Measure-Object -Sum).Sum
if (-not $items.Count) { 'The Recycle Bin is already empty.'; return }
Clear-RecycleBin -Force -ErrorAction SilentlyContinue
'Emptied the Recycle Bin: ' + $items.Count + ' items, ' + [math]::Round($size / 1MB) + ' MB freed. These files are gone for good.'`,
  },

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
