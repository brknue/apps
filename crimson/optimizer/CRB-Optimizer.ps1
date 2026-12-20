# CRB Optimizer - frees space and tidies Windows without touching your files.
# Run it from the Crimson app, or double-click Start-Optimizer.bat (for example on a USB stick).
#
# What it can do (each step only when you pick it):
#   temp     delete temporary files older than one day (your Temp folder and Windows\Temp)
#   thumbs   delete the thumbnail cache (Windows rebuilds it)
#   dns      flush the DNS cache
#   recycle  empty the recycle bin (asks first in the menu)
#   cleanmgr open Windows Disk Cleanup
#   report   show Windows, CPU, memory, disks, biggest processes and startup apps
#   note     save the report as a Markdown note in the Second Brain inbox (-Vault to pick the folder)
# Nothing is uploaded, nothing is installed, no settings are changed.

param(
  [ValidateSet('menu', 'temp', 'thumbs', 'dns', 'recycle', 'cleanmgr', 'report', 'note')]
  [string]$Task = 'menu',
  [string]$Vault = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Second Brain')
)

$ErrorActionPreference = 'SilentlyContinue'

function Format-Size([double]$bytes) {
  if ($bytes -ge 1GB) { return ('{0:N1} GB' -f ($bytes / 1GB)) }
  if ($bytes -ge 1MB) { return ('{0:N1} MB' -f ($bytes / 1MB)) }
  return ('{0:N0} KB' -f ($bytes / 1KB))
}

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  return (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# Deletes old files inside one folder. Refuses anything that is not a Temp folder.
function Clear-TempFolder([string]$folder) {
  if (-not $folder) { return 0 }
  $full = [IO.Path]::GetFullPath($folder).TrimEnd('\')
  if ((Split-Path $full -Leaf) -ne 'Temp' -or -not (Test-Path -LiteralPath $full -PathType Container)) { return 0 }
  $cutoff = (Get-Date).AddDays(-1)
  $freed = 0
  Get-ChildItem -LiteralPath $full -Recurse -Force -File | Where-Object { $_.LastWriteTime -lt $cutoff } | ForEach-Object {
    $len = $_.Length
    try { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop; $freed += $len } catch { }
  }
  Get-ChildItem -LiteralPath $full -Recurse -Force -Directory | Sort-Object { $_.FullName.Length } -Descending | ForEach-Object {
    if (-not (Get-ChildItem -LiteralPath $_.FullName -Force | Select-Object -First 1)) {
      Remove-Item -LiteralPath $_.FullName -Force
    }
  }
  return $freed
}

function Invoke-Temp {
  $freed = Clear-TempFolder $env:TEMP
  $winTemp = Join-Path $env:SystemRoot 'Temp'
  if (Test-Admin) { $freed += Clear-TempFolder $winTemp; $note = '' } else { $note = ' (Windows\Temp needs admin, skipped)' }
  "Temp files: freed $(Format-Size $freed)$note"
}

function Invoke-Thumbs {
  $dir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Explorer'
  $freed = 0; $kept = 0
  Get-ChildItem -LiteralPath $dir -Filter 'thumbcache_*.db' -Force | ForEach-Object {
    $len = $_.Length
    try { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop; $freed += $len } catch { $kept++ }
  }
  $msg = "Thumbnail cache: freed $(Format-Size $freed)"
  if ($kept) { $msg += " ($kept in use by Explorer, cleared next time)" }
  $msg
}

function Invoke-Dns {
  ipconfig /flushdns | Out-Null
  if ($LASTEXITCODE -eq 0) { 'DNS cache: flushed' } else { 'DNS cache: could not flush' }
}

function Invoke-Recycle {
  $shell = New-Object -ComObject Shell.Application
  $count = @($shell.Namespace(10).Items()).Count
  Clear-RecycleBin -Force -ErrorAction SilentlyContinue
  "Recycle bin: emptied ($count items)"
}

function Invoke-Cleanmgr {
  Start-Process cleanmgr.exe
  'Disk Cleanup: opened (pick drive, then "Clean up system files" for more)'
}

function Invoke-Report {
  $os = Get-CimInstance Win32_OperatingSystem
  $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
  $up = (Get-Date) - $os.LastBootUpTime
  "Windows: $($os.Caption) ($($os.Version))"
  "CPU: $($cpu.Name.Trim()) - $($cpu.LoadPercentage)% busy"
  $total = $os.TotalVisibleMemorySize * 1KB; $free = $os.FreePhysicalMemory * 1KB
  "Memory: $(Format-Size ($total - $free)) used of $(Format-Size $total)"
  "Up for: $($up.Days) d $($up.Hours) h $($up.Minutes) min"
  Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
    "Disk $($_.DeviceID) $(Format-Size $_.FreeSpace) free of $(Format-Size $_.Size)"
  }
  'Biggest processes:'
  Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 8 | ForEach-Object {
    "  $($_.ProcessName) - $(Format-Size $_.WorkingSet64)"
  }
  'Starts with Windows:'
  $start = @(Get-CimInstance Win32_StartupCommand)
  if (-not $start.Count) { '  (nothing found)' }
  $start | ForEach-Object { "  $($_.Name)" }
  'Turn startup apps off in Task Manager > Startup apps.'
}

# Monthly PC health note for the Obsidian vault (run by a scheduled task once a month)
function Invoke-Note {
  if (-not (Test-Path -LiteralPath $Vault)) { "Vault not found: $Vault"; return }
  $inbox = Join-Path $Vault '01 Inbox'
  New-Item -ItemType Directory -Force -Path $inbox | Out-Null
  $now = Get-Date
  $file = Join-Path $inbox ('PC health ' + $now.ToString('yyyy-MM') + '.md')
  $c = (Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'")
  $lines = @('---', 'type: report', 'tags:', '  - pc-health', ('created: ' + $now.ToString('yyyy-MM-dd')),
    ('c_free_gb: ' + [math]::Round($c.FreeSpace / 1GB, 1)), '---', '', ('# PC health ' + $now.ToString('yyyy-MM')), '',
    ('Made by the CRB Optimizer on ' + $now.ToString('yyyy-MM-dd HH:mm') + '. Related: [[Crimson]]'), '', '```')
  $lines += Invoke-Report | Where-Object { $_ -notlike 'Turn startup apps off*' }
  $lines += '```', '', '## To do', '- [ ] Turn off startup apps you do not need (Task Manager > Startup apps)', '- [ ] Free space if a disk is under 15% free'
  [IO.File]::WriteAllLines($file, [string[]]$lines, (New-Object Text.UTF8Encoding $false))  # no BOM, so Obsidian reads the properties
  "Saved $file"
}

function Invoke-Task([string]$name) {
  switch ($name) {
    'temp' { Invoke-Temp }
    'thumbs' { Invoke-Thumbs }
    'dns' { Invoke-Dns }
    'recycle' { Invoke-Recycle }
    'cleanmgr' { Invoke-Cleanmgr }
    'report' { Invoke-Report }
    'note' { Invoke-Note }
  }
}

if ($Task -ne 'menu') { Invoke-Task $Task; exit 0 }

# Interactive menu (Start-Optimizer.bat)
while ($true) {
  Clear-Host
  Write-Host ''
  Write-Host '  CRB OPTIMIZER' -ForegroundColor Red
  Write-Host '  -------------'
  Write-Host '  1  Quick clean (temp files, thumbnail cache, DNS cache)'
  Write-Host '  2  Empty the recycle bin'
  Write-Host '  3  Open Windows Disk Cleanup'
  Write-Host '  4  PC report'
  Write-Host '  0  Exit'
  Write-Host ''
  $c = Read-Host '  Choose'
  Write-Host ''
  switch ($c) {
    '1' { 'temp', 'thumbs', 'dns' | ForEach-Object { Invoke-Task $_ | ForEach-Object { Write-Host "  $_" } } }
    '2' {
      $ok = Read-Host '  Really empty the recycle bin? This cannot be undone (y/n)'
      if ($ok -eq 'y') { Invoke-Task 'recycle' | ForEach-Object { Write-Host "  $_" } } else { Write-Host '  Kept.' }
    }
    '3' { Invoke-Task 'cleanmgr' | ForEach-Object { Write-Host "  $_" } }
    '4' { Invoke-Task 'report' | ForEach-Object { Write-Host "  $_" } }
    '0' { exit 0 }
    default { continue }
  }
  Write-Host ''
  Read-Host '  Press Enter' | Out-Null
}
