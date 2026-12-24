# The plan for PCs we do not have, the driver filter, and AMD's library through a stand-in
# (fake-adlx.c, built from AMD's own headers; only when amdadlx64.dll is in -Adlx).
param([string]$Adlx = '')
$n = 0
function Ok($cond, $what) { if (-not $cond) { Write-Host "FAILED: $what" -ForegroundColor Red; exit 1 }; $script:n++ }
. (Join-Path $PSScriptRoot '..\optimizer\CRB-Boost.ps1') -Action load
Use-Native

function PC($over) {
  $s = @{ os = 'Windows 11 Pro'; build = 26100; cpu = 'AMD Ryzen 7 7800X3D 8-Core Processor'; cores = 8; ram = 32; sticks = 2; ramNow = 6000; ramRated = 6000
    gpus = @(@{ name = 'AMD Radeon RX 7800 XT'; vendor = 'amd'; driver = '32.0'; vram = 16; radeon = '25.1.1' }); screens = @(@{ dev = 'X'; w = 2560; h = 1440; hz = 60; max = 165 })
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
Ok ((Item (PC @{}) @('work') 'refresh').label -eq 'Screen at 165 Hz instead of 60') 'slow screen found'
Ok ((Item (PC @{ screens = @(@{ dev = 'X'; w = 1920; h = 1080; hz = 59; max = 60 }) }) @('work') 'refresh').done) '59 Hz is 60 Hz'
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
$have = @{ 'pci\ven_1' = [datetime]'2026-01-01' }
Ok (-not (Test-WantedDriver 'Firmware' 'x' (Get-Date) $have)) 'no firmware'
Ok (-not (Test-WantedDriver 'Display' 'PCI\VEN_1' ([datetime]'2025-01-01') $have)) 'no older driver'
Ok (Test-WantedDriver 'Display' 'PCI\VEN_1' ([datetime]'2026-06-01') $have) 'newer driver'
Ok (Test-WantedDriver 'Net' 'PCI\VEN_2' ([datetime]'2020-01-01') $have) 'missing driver'

Ok ((Get-WindowedValue '') -eq 'SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;') 'windowed games, empty'
Ok ((Get-WindowedValue 'AutoHDREnable=1;VRROptimizeEnable=0;') -eq 'AutoHDREnable=1;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;') 'windowed games keep Auto HDR'

if ($Adlx) {
  $env:PATH = "$Adlx;$env:PATH"
  # stand-in: card 1 has Anti-Lag off and Chill on, card 2 Anti-Lag on and no Chill
  Ok ([CrbNative]::AntiLag($null) -eq '01') 'AMD: read Anti-Lag'; Ok ([CrbNative]::Chill($null) -eq '1-') 'AMD: read Chill'
  $State = Join-Path ([IO.Path]::GetTempPath()) ('boost-' + [guid]::NewGuid() + '.json')
  $ids = @(Ids (PC @{}) @('gaming') | Where-Object { $_ -like 'amd-*' })
  Ok (($ids -join ',') -eq 'amd-chill,amd-antilag') 'AMD: Chill goes off before Anti-Lag goes on'
  $o = @(Invoke-Apply $ids @('gaming')); Ok (-not ($o -match 'FAIL')) "AMD: apply ($o)"
  Ok ([CrbNative]::AntiLag($null) -eq '11' -and [CrbNative]::Chill($null) -eq '0-') 'AMD: changed'
  Ok ((Item (PC @{}) @('gaming') 'amd-antilag').done) 'AMD: second check says already right'
  $o = @(Invoke-Undo); Ok ([CrbNative]::AntiLag($null) -eq '01' -and [CrbNative]::Chill($null) -eq '1-' -and -not (Test-Path $State)) "AMD: undone ($o)"
}
Write-Host "ok $n checks$(if ($Adlx) { ' (with the AMD stand-in)' })"
exit 0
