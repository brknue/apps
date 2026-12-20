# CRB Launcher as an app window with a global shortcut (Windows).
# Run:  powershell -ExecutionPolicy Bypass -File install-shortcut.ps1
# Win+Space is taken by Windows (keyboard layout switch), so the shortcut is Ctrl+Alt+Space.
param([string]$Hotkey = 'CTRL+ALT+SPACE', [switch]$Remove)
$ErrorActionPreference = 'Stop'
$url = 'https://brknue.github.io/apps/launcher/'
$lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'CRB Launcher.lnk'
if ($Remove) { Remove-Item $lnk -ErrorAction SilentlyContinue; "Removed $lnk"; return }

$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge not found: it opens the launcher as an app window.' }

$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = $edge
$s.Arguments = "--app=$url"
$s.Description = 'CRB Launcher: search every CRB app, tool, game and paper'
$s.Hotkey = $Hotkey   # Windows only honours hotkeys of shortcuts in the Start menu or on the desktop
$s.Save()
"Installed: $lnk  (shortcut $($s.Hotkey))"
