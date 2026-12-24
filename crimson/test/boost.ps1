# The plan for PCs we do not have, the driver filter, and AMD's library through a stand-in
# (fake-adlx.c, built from AMD's own headers; only when amdadlx64.dll is in -Adlx).
#   -Screen really changes this PC's screen mode for a few seconds (for GitHub's machine)
param([string]$Adlx = '', [switch]$Screen)
$n = 0
function Ok($cond, $what) { if (-not $cond) { Write-Host "FAILED: $what" -ForegroundColor Red; exit 1 }; $script:n++ }
. (Join-Path $PSScriptRoot '..\optimizer\CRB-Boost.ps1') -Action load
Use-Native

function TV($over) {
  $x = @{ dev = 'X'; key = 'screen-x'; name = 'TV'; adapter = 'AMD Radeon RX 7800 XT'; w = 2560; h = 1440; hz = 60; nativeW = 2560; nativeH = 1440; color = 0; bits = 8; plug = 10; edidHz = 165
    modes = @(@(2560, 1440, 60), @(2560, 1440, 144), @(2560, 1440, 165), @(1920, 1080, 60), @(1920, 1080, 165), @(1920, 1080, 240)) }
  foreach ($k in $over.Keys) { $x[$k] = $over[$k] }; $x
}
function PC($over) {
  $s = @{ os = 'Windows 11 Pro'; build = 26100; cpu = 'AMD Ryzen 7 7800X3D 8-Core Processor'; cores = 8; ram = 32; sticks = 2; ramNow = 6000; ramRated = 6000
    gpus = @(@{ name = 'AMD Radeon RX 7800 XT'; vendor = 'amd'; driver = '32.0'; vram = 16; radeon = '25.1.1' }); screens = @(TV @{}); blocked = @()
    laptop = $false; bar = $null; hags = 1; diskType = 'SSD'; diskOk = $true; freePct = 50; freeGb = 500; pagefile = $true }
  foreach ($k in $over.Keys) { $s[$k] = $over[$k] }; $s
}
function Ids($s, $g) { @((Get-Plan $s $g) | ForEach-Object { $_.id }) }
function Item($s, $g, $id) { (Get-Plan $s $g) | Where-Object { $_.id -eq $id } }

# power plan: hardware beats the use
Ok ((Get-PowerTarget (PC @{}) @('gaming'))[0] -eq $HIGHPERF) 'gaming desktop: high performance'
Ok ((Get-PowerTarget (PC @{}) @('gaming', 'work'))[0] -eq $HIGHPERF) 'gaming + work desktop: high performance'
Ok ((Get-PowerTarget (PC @{}) @('work'))[0] -eq $BALANCED) 'work desktop: balanced'
Ok ((Get-PowerTarget (PC @{ laptop = $true }) @('gaming'))[0] -eq $BALANCED) 'laptop: balanced'
foreach ($c in 'AMD Ryzen 9 7950X3D 16-Core Processor', 'AMD Ryzen 9 9900X3D 12-Core Processor', 'AMD Ryzen 9 9955HX3D 16-Core Processor') { Ok ((Get-PowerTarget (PC @{ cpu = $c }) @('gaming'))[0] -eq $BALANCED) "two-chip X3D stays balanced: $c" }
Ok ((Get-PowerTarget (PC @{ cpu = 'AMD Ryzen 9 7950X 16-Core Processor' }) @('gaming'))[0] -eq $HIGHPERF) 'no X3D: high performance'

# each use gets its own things, and only those
$g = Ids (PC @{}) @('gaming'); $w = Ids (PC @{}) @('work')
Ok ($g -contains 'hags' -and $g -contains 'gamemode' -and $g -contains 'windowed' -and $g -contains 'capture') 'gaming settings'
Ok ($g -notcontains 'restartnote' -and $g -notcontains 'longpaths') 'gaming leaves work settings alone'
Ok ($w -contains 'restartnote' -and $w -notcontains 'gamemode' -and $w -notcontains 'hags' -and $w -notcontains 'mouse') 'work settings'
Ok ((Ids (PC @{}) @('code')) -contains 'longpaths') 'coding settings'
Ok ((Ids (PC @{}) @('gaming', 'create')) -notcontains 'capture') 'people who record keep recording'
Ok (-not ($g | Where-Object { $_ -like 'nv-*' })) 'no NVIDIA settings on an AMD card'
Ok ((Ids (PC @{ hags = 0 }) @('gaming')) -notcontains 'hags') 'no GPU scheduling when the card cannot do it'
Ok ((Item (PC @{ hags = 3 }) @('gaming') 'hags').done) 'GPU scheduling already on'
Ok ((Item (PC @{}) @('work') 'screen-x').label -eq 'TV: 165 Hz instead of 60') 'slow screen found'
Ok (-not ($g -contains 'nv-power') -and (Ids (PC @{ gpus = @(@{ name = 'NVIDIA GeForce GTX 1060'; vendor = 'nvidia'; vram = 6 }) }) @('gaming')) -notcontains 'hags') 'no GPU scheduling on cards that only lose by it'

# screens: more Hz, full resolution, but never one at the cost of the other
function Aim($over) { $t = Get-ScreenTarget (TV $over); if ($t) { "$($t.w)x$($t.h)@$($t.rates -join ',')" } else { 'best' } }
Ok ((Aim @{}) -eq '2560x1440@165,144') 'fastest first'
Ok ((Aim @{ hz = 165 }) -eq 'best' -and (Aim @{ hz = 164 }) -eq 'best' -and (Aim @{ hz = 59; modes = , @(2560, 1440, 60) }) -eq 'best') '59 Hz is 60 Hz'
Ok ((Aim @{ w = 1920; h = 1080 }) -eq '2560x1440@165,144,60') 'low resolution: full one'
Ok ((Aim @{ w = 1920; h = 1080; hz = 240 }) -eq 'best') '240 Hz is not given up for more pixels'
Ok ((Aim @{ w = 3840; h = 2160; hz = 60; modes = , @(3840, 2160, 60) }) -eq 'best') 'a picture larger than the screen (super resolution) stays'
Ok ((Aim @{ modes = @() }) -eq 'best') 'a screen without a mode list'
Ok ((Test-LessColor (TV @{}) (TV @{ color = 3 })) -and (Test-LessColor (TV @{}) (TV @{ bits = 6 })) -and -not (Test-LessColor (TV @{ bits = 10 }) (TV @{ bits = 8 })) -and -not (Test-LessColor (TV @{ color = -1; bits = -1 }) (TV @{ color = -1; bits = -1 }))) 'blurry colour is worse, unknown is not'
$edid = New-Object byte[] 128; $edid[108 + 3] = 0xFD; $edid[108 + 5] = 48; $edid[108 + 6] = 180
Ok ((Get-EdidHz $edid) -eq 180) 'EDID 180 Hz'; $edid[108 + 4] = 2; $edid[108 + 6] = 105; Ok ((Get-EdidHz $edid) -eq 360) 'EDID above 255 Hz'; Ok ((Get-EdidHz $null) -eq 0) 'no EDID'
$m = Ids (PC @{}) @('monitor'); Ok ($m -contains 'screen-x' -and $m -contains 'cleartype' -and $m -contains 'windowed' -and -not ($m | Where-Object { $_ -in 'power', 'sysfiles', 'gamemode' -or $_ -like 'startup-*' })) 'Monitor alone only touches the picture'
$t = @(Get-Tips (PC @{ gpus = @(@{ name = 'AMD Radeon(TM) Graphics'; vendor = 'amd'; vram = 1 }, @{ name = 'AMD Radeon RX 7800 XT'; vendor = 'amd'; vram = 16 }); screens = @(TV @{ adapter = 'AMD Radeon(TM) Graphics'; edidHz = 240 }) }) @('monitor')) -join "`n"
Ok ($t -match 'weak graphics chip' -and $t -match 'says it can do 240 Hz') 'wrong socket and slow cable found'; Ok (-not (Get-Tips (PC @{}) @('monitor'))) 'good screen: no tips'
Ok ((Ids (PC @{ ram = 8 }) @('work')) -contains 'transparency' -and $w -notcontains 'transparency') 'little memory: transparency off'
Ok ((Ids (PC @{ diskType = 'HDD' }) @('work')) -notcontains 'trim') 'no TRIM on a hard disk'
Ok ((Item (PC @{ pagefile = $false }) @('work') 'pagefile').admin) 'missing page file found'
Ok (-not (Item (PC @{}) @('gaming') 'mouse').on) 'mouse feel is never changed unasked'
Ok (-not ((Get-Plan (PC @{}) @('gaming')) | Where-Object { $_.id -like 'startup-*' -and $_.on })) 'startup apps are never switched off unasked'
Ok (@((Get-Plan (PC @{ gpus = @(); screens = @() }) @('gaming'))).Count -gt 3) 'works without a graphics card or screen'

# tips
$t = @(Get-Tips (PC @{ ramRated = 6400; sticks = 1; bar = 256; freePct = 5; freeGb = 20; diskType = 'HDD'; diskOk = $false }) @('gaming')) -join "`n"
Ok ($t -match 'EXPO' -and $t -match 'one memory stick' -and $t -match 'Resizable BAR' -and $t -match '20 GB free' -and $t -match 'SSD' -and $t -match 'Back up') 'all tips'
Ok (-not (Get-Tips (PC @{}) @('gaming'))) 'healthy PC: no tips'

# drivers: never firmware, never older than what is there
$have = @{ 'pci\ven_1' = @{ date = [datetime]'2026-01-01' }; 'pci\ven_10de&dev_1' = @{ date = [datetime]'2026-01-01' }; 'pci\ven_3' = @{ date = [datetime]'2026-01-01'; weak = $true } }
Ok (-not (Get-DriverKind 'Firmware' 'x' (Get-Date) $have) -and -not (Get-DriverKind 'System' 'UEFI\RES_{1}' (Get-Date) $have)) 'no firmware'
Ok (-not (Get-DriverKind 'Net' 'PCI\VEN_1' ([datetime]'2025-01-01') $have)) 'no older driver'
Ok (-not (Get-DriverKind 'Display' 'PCI\VEN_10DE&DEV_1' ([datetime]'2026-06-01') $have)) 'a working NVIDIA card is left to NVIDIA'
Ok ((Get-DriverKind 'Net' 'PCI\VEN_1' ([datetime]'2026-06-01') $have) -eq 'newer') 'newer driver'
Ok ((Get-DriverKind 'Net' 'PCI\VEN_3' ([datetime]'2025-06-01') $have) -eq 'missing') 'a broken part needs one'
Ok ((Get-DriverKind 'Net' 'PCI\VEN_2' ([datetime]'2020-01-01') $have) -eq 'missing') 'missing driver'
$map = Get-DriverMap; Ok ($map.Count -gt 50 -and @($map.Values | Where-Object { -not $_.weak }).Count -gt 20) "this PC's parts and drivers ($($map.Count))"

Ok ((Get-WindowedValue '') -eq 'SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;') 'windowed games, empty'
Ok ((Get-WindowedValue 'AutoHDREnable=1;VRROptimizeEnable=0;') -eq 'AutoHDREnable=1;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;') 'windowed games keep Auto HDR'

# ---------- odd PCs: any question can go unanswered or come back empty, the check still gives a plan ----------
Ok ((Get-Gb ([byte[]](0, 0, 0, 0, 2, 0, 0, 0))) -eq 8 -and (Get-Gb ([int64]8GB)) -eq 8 -and (Get-Gb ([byte[]](0, 0, 0, 64))) -eq 1 -and (Get-Gb ([byte[]](1))) -eq 0) 'graphics memory as raw bytes'
$asked = @{}; $broken = ''; $how = ''
function Get-CimInstance([string]$ClassName, [string]$Filter) {
  if ($broken -in $ClassName, 'all') { if ($how -eq 'throws') { throw 'Invalid class' } else { return } }
  $k = "$ClassName|$Filter"; if (-not $asked.ContainsKey($k)) { $a = @{ ClassName = $ClassName }; if ($Filter) { $a.Filter = $Filter }; $asked[$k] = @(CimCmdlets\Get-CimInstance @a) }; $asked[$k]
}
[void](Get-Specs); Ok (-not $Unread.Count) "everything can be read here ($Unread)"
foreach ($c in @($asked.Keys | ForEach-Object { ($_ -split '\|')[0] } | Sort-Object -Unique) + 'all') {
  foreach ($h in 'throws', 'is empty') {
    $broken = $c; $how = $h; $s = Get-Specs; $p = Get-Plan $s @('gaming', 'code', 'monitor'); [void]@(Get-Tips $s @('gaming', 'monitor')); [void](Out-Json @{ s = $s; p = $p })
    Ok ($p.Count -gt 4 -and ($h -ne 'throws' -or $Unread.Count)) "$c $h"
  }
}
Ok ($s.laptop -and (Get-PowerTarget $s @('gaming'))[0] -eq $BALANCED) 'unknown PC: the careful choice'
Remove-Item function:Get-CimInstance; $broken = ''
$realNative = ${function:Get-Screens}; function Get-Screens { throw 'no screen' }; $s = Get-Specs; Ok ((Get-Plan $s @('gaming')).Count -gt 4 -and "$Unread" -match 'no screen') 'screens cannot be read'; ${function:Get-Screens} = $realNative
Ok ((Out-Json @{ a = 'M' + [char]0xFC + 'ller' }) -eq '{"a":"M\u00fcller"}') 'umlauts survive any code page'

# ---------- nothing breaks: a pretend setting that Windows refuses, a half-finished one, a damaged undo file, a bad driver ----------
$State = Join-Path ([IO.Path]::GetTempPath()) ('boost-' + [guid]::NewGuid() + '.json'); $T = 'HKCU:\Software\CrimsonTest'
New-Item $T -Force | Out-Null; New-ItemProperty $T -Name a -Value 5 -PropertyType DWord -Force | Out-Null
try {
  $script:Settings += @{ id = 't1'; use = 'work'; group = 'Windows'; label = 'Test 1'; why = ''; reg = @(@($T, 'a', 1, 0), @($T, 'b', 1, 0)) }
  $realPlan = ${function:Get-Plan}; $realWrite = ${function:Write-Reg}
  function Get-Plan($s, $genres) { , @((& $realPlan $s $genres) | Where-Object { $_.id -like 't*' }) }  # only the pretend one
  function Read-T($n) { (Get-Item $T).GetValue($n) }
  $o = @(Invoke-Apply @('t1') @('work')); Ok ($o -eq 'OK    Test 1' -and (Read-T a) -eq 1 -and (Read-T b) -eq 1 -and (Test-Path $State)) "applied ($o)"
  [IO.File]::WriteAllText($State, '{"t1"'); [IO.File]::WriteAllText("$State.bak", '{"t1":[{"had":true,"value":5},{"had":false,"value":null}]}')
  $o = @(Invoke-Undo); Ok ((Read-T a) -eq 5 -and $null -eq (Read-T b) -and -not (Test-Path $State) -and -not (Test-Path "$State.bak")) "undo survives a damaged file ($o)"

  function Write-Reg([string]$path, [string]$name, $value, [string]$type = 'DWord') { if ($name -eq 'b' -and $value -eq 1) { throw 'refused' }; & $realWrite $path $name $value $type }
  $o = @(Invoke-Apply @('t1') @('work')); Ok ("$o" -match 'FAIL.*refused \(put back\)' -and (Read-T a) -eq 5 -and -not (Test-Path $State)) "half done goes back ($o)"
  function Write-Reg([string]$path, [string]$name, $value, [string]$type = 'DWord') { if ($name -ne 'b') { & $realWrite $path $name $value $type } }
  $o = @(Invoke-Apply @('t1') @('work')); Ok ("$o" -match 'did not take hold and was put back' -and (Read-T a) -eq 5 -and -not (Test-Path $State)) "a quietly refused setting goes back ($o)"
  ${function:Write-Reg} = $realWrite; ${function:Get-Plan} = $realPlan

  # 165 Hz costs colour detail, so 144 it is: that must not count as "did not take hold"
  $realScreens = ${function:Get-Screens}; $realSet = ${function:Set-Screen}
  function Get-Screens { TV @{ hz = 144 } }; function Set-Screen($x) { Save-Old $x.key @{ w = 2560; h = 1440; hz = 60 }; 'TV: 144 Hz' }
  $o = @(Invoke-Apply @('screen-x') @('monitor')); Ok ("$o" -eq 'OK    TV: 144 Hz' -and $Old.Contains('screen-x')) "a slower rate you said yes to stays ($o)"
  ${function:Get-Screens} = $realScreens; ${function:Set-Screen} = $realSet; Remove-Old 'screen-x'

  # drivers: never without a restore point, and a bad one stops the rest
  $script:Installed = @(); $script:Dead = @()
  function Find-Drivers { @{ session = $null; updates = @(foreach ($n in 'good', 'bad', 'never') { @{ kind = 'missing'; title = $n; update = $n } }; @{ kind = 'newer'; title = 'other'; update = 'other' }) } }
  function Install-Driver($session, $u) { $script:Installed += $u; if ($u -eq 'bad') { $script:Dead = @{ name = 'Sound'; code = 10 }, @{ name = 'Net'; code = 14 } }; @{ ok = $true; code = 2; restart = $false } }
  function Find-BrokenDevices { @{ name = 'Old printer'; code = 28 }; $script:Dead }
  $script:Safe = $false; $o = @(Invoke-Apply @('windrivers') @('work')); Ok ("$o" -match 'SKIP' -and -not $script:Installed.Count) "no restore point, no driver ($o)"
  $script:Safe = $true; $o = @(Invoke-Apply @('windrivers') @('work')); Ok (($script:Installed -join ',') -eq 'good,bad' -and "$o" -match 'FAIL.*Sound stopped working') "a bad driver stops the rest ($o)"
  function Get-Blockers { 'the PC runs on battery: plug it in first' }
  $script:Safe = $false; $o = @(Invoke-Apply @('restore', 'windrivers') @('work')); Ok ("$o" -match 'SKIP.*battery' -and -not $Safe -and $script:Installed.Count -eq 2) "nothing risky on battery ($o)"
} finally { Remove-Item $T -Force -ErrorAction SilentlyContinue; Remove-Item $State, "$State.bak" -Force -ErrorAction SilentlyContinue }

if ($Screen) {
  $real = @(Get-Screens)[0]; $small = $real.modes | Where-Object { $_[0] * $_[1] -lt $real.w * $real.h -and $_[0] -ge 640 -and $_[2] -eq $real.hz } | Select-Object -Last 1
  Ok $small "a second screen mode to try ($($real.w) x $($real.h) at $($real.hz), $($real.modes.Count) modes)"
  function Now { $x = @(Get-Screens)[0]; "$($x.w)x$($x.h)" }
  $was = "$($real.w)x$($real.h)"; $low = "$($small[0])x$($small[1])"; $realScreens = ${function:Get-Screens}
  function Get-Screens { $x = @(& $realScreens)[0]; $x.nativeW = $real.w; $x.nativeH = $real.h; $x }  # a pretend monitor has no resolution of its own
  try {
    Ok ([CrbNative]::SetMode($real.dev, $small[0], $small[1], $small[2], $true) -and (Now) -eq $low) "set to $low"
    function Ask-Screen { $script:Seen = Now; $false }
    $o = @(Invoke-Apply @($real.key) @('monitor')); Ok ($script:Seen -eq $was -and (Now) -eq $low -and "$o" -match 'SKIP.*nobody said yes' -and -not (Test-Path $State)) "no answer: goes back ($o)"
    function Ask-Screen { $true }
    function Test-LessColor { $true }; $o = @(Invoke-Apply @($real.key) @('monitor')); Ok ((Now) -eq $low -and "$o" -match 'SKIP.*less colour detail') "less colour: goes back ($o)"
    # a faster mode that does not work here stays in the plan for ever; the one you said yes to must survive that
    function Test-LessColor { $false }; $realTarget = ${function:Get-ScreenTarget}; function Get-ScreenTarget { @{ w = $real.w; h = $real.h; rates = @(999, $real.hz) } }
    $o = @(Invoke-Apply @($real.key) @('monitor')); Ok ((Now) -eq $was -and "$o" -match '^OK' -and "$o" -notmatch 'FAIL') "yes: stays ($o)"
    ${function:Get-ScreenTarget} = $realTarget
    $o = @(Invoke-Undo); Ok ((Now) -eq $low) "undo ($o)"
  } finally { [void][CrbNative]::SetMode($real.dev, $real.w, $real.h, $real.hz, $true); Remove-Item $State, "$State.bak" -Force -ErrorAction SilentlyContinue }
}

if ($Adlx) {
  $env:PATH = "$Adlx;$env:PATH"
  # stand-in: card 1 has Anti-Lag off and Chill on, card 2 Anti-Lag on and no Chill
  Ok ([CrbNative]::AntiLag($null) -eq '01') 'AMD: read Anti-Lag'; Ok ([CrbNative]::Chill($null) -eq '1-') 'AMD: read Chill'
  $State = Join-Path ([IO.Path]::GetTempPath()) ('boost-' + [guid]::NewGuid() + '.json')
  $ids = @(Ids (PC @{}) @('gaming') | Where-Object { $_ -like 'amd-*' })
  Ok (($ids -join ',') -eq 'amd-freesync,amd-chill,amd-antilag') 'AMD: Chill goes off before Anti-Lag goes on'
  $o = @(Invoke-Apply $ids @('gaming')); Ok (-not ($o -match 'FAIL')) "AMD: apply ($o)"
  Ok ([CrbNative]::AntiLag($null) -eq '11' -and [CrbNative]::Chill($null) -eq '0-' -and [CrbNative]::FreeSync($null) -eq '11') 'AMD: changed'
  Ok ((Item (PC @{}) @('gaming') 'amd-antilag').done) 'AMD: second check says already right'
  $o = @(Invoke-Undo); Ok ([CrbNative]::AntiLag($null) -eq '01' -and [CrbNative]::Chill($null) -eq '1-' -and [CrbNative]::FreeSync($null) -eq '01' -and -not (Test-Path $State)) "AMD: undone ($o)"
}
Write-Host "ok $n checks$(if ($Adlx) { ', with the AMD stand-in' })$(if ($Screen) { ', with a real screen change' })"
exit 0
