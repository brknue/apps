'use strict';
// Everything Crimson does on the PC. Each action is started by a click in the menu,
// shows what it did, and is limited to safe, reversible-or-confirmed operations:
//  - the optimizer only clears temp/cache folders (plus the recycle bin when ticked)
//  - processes can only be ended one at a time, never core Windows processes
//  - the USB copy only writes a CRB-Optimizer folder onto a drive Windows reports as removable
//  - "reset" only opens Windows' own Recovery settings; Windows asks before anything is erased

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const IS_WIN = process.platform === 'win32';
const OPT_DIR = path.join(__dirname, '..', 'optimizer');
const OPT_FILES = ['CRB-Optimizer.ps1', 'Start-Optimizer.bat', 'README.txt'];
const OPT_TASKS = ['temp', 'thumbs', 'dns', 'recycle', 'cleanmgr'];
const PROTECTED = new Set([
  'system', 'idle', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso',
  'svchost', 'fontdrvhost', 'dwm', 'memory compression', 'secure system', 'msmpeng', 'sgrmbroker',
  'spoolsv', 'audiodg', 'ctfmon', 'sihost', 'taskhostw', 'runtimebroker', 'searchindexer', 'conhost',
]);

let lastProcesses = new Map(); // pid -> name, from the last list the user saw

function windowsOnly() {
  if (!IS_WIN) throw new Error('This works in the Windows app only');
}

function ps(command, timeout = 60000) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim())) : resolve(stdout)));
  });
}

function psJson(command) {
  return ps(command + ' | ConvertTo-Json -Compress').then((out) => {
    const t = out.trim();
    if (!t) return [];
    const v = JSON.parse(t);
    return Array.isArray(v) ? v : [v];
  });
}

// The optimizer script lives inside the app archive, which PowerShell can't read,
// so it is copied to the app's data folder before it runs.
function scriptPath(userData) {
  const dir = path.join(userData, 'optimizer');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, 'CRB-Optimizer.ps1');
  fs.writeFileSync(dest, fs.readFileSync(path.join(OPT_DIR, 'CRB-Optimizer.ps1')));
  return dest;
}

function runScript(file, task) {
  return new Promise((resolve) => {
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, '-Task', task],
      { windowsHide: true, timeout: 10 * 60000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const lines = String(stdout || '').split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
        if (err && !lines.length) lines.push('Failed: ' + String(stderr || err.message).trim().split(/\r?\n/)[0]);
        resolve(lines);
      });
  });
}

function validTasks(tasks) {
  if (!Array.isArray(tasks)) throw new Error('Pick at least one task');
  const picked = OPT_TASKS.filter((t) => tasks.includes(t));
  if (!picked.length) throw new Error('Pick at least one task');
  return picked;
}

async function runOptimizer(tasks, userData) {
  const picked = validTasks(tasks);
  windowsOnly();
  const file = scriptPath(userData);
  const out = [];
  for (const t of picked) out.push(...(await runScript(file, t)));
  return out;
}

async function report(userData) {
  windowsOnly();
  return runScript(scriptPath(userData), 'report');
}

async function listProcesses() {
  windowsOnly();
  const rows = await psJson(
    "Get-Process | Where-Object { $_.Id -ne 0 } | Sort-Object WorkingSet64 -Descending | Select-Object -First 40 " +
    "Id, ProcessName, @{n='MB';e={[math]::Round($_.WorkingSet64/1MB)}}, @{n='Title';e={$_.MainWindowTitle}}");
  lastProcesses = new Map();
  return rows.map((r) => {
    const pid = Number(r.Id);
    const name = String(r.ProcessName || '');
    lastProcesses.set(pid, name);
    return { pid, name, mb: Number(r.MB) || 0, title: String(r.Title || ''), protected: isProtected(name, pid) };
  });
}

function isProtected(name, pid) {
  return pid <= 4 || pid === process.pid || PROTECTED.has(String(name).toLowerCase()) || /^crimson$/i.test(name);
}

function endProcess(pid) {
  windowsOnly();
  pid = Number(pid);
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('Not a process');
  if (!lastProcesses.has(pid)) throw new Error('Refresh the list first');
  if (isProtected(lastProcesses.get(pid), pid)) throw new Error('Windows needs this process, it stays');
  process.kill(pid);
  lastProcesses.delete(pid);
  return true;
}

async function listUsbDrives() {
  windowsOnly();
  const rows = await psJson(
    "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' | Select-Object DeviceID, VolumeName, FreeSpace, Size");
  return rows
    .filter((r) => /^[A-Z]:$/i.test(String(r.DeviceID || '')) && Number(r.Size) > 0)
    .map((r) => ({
      drive: String(r.DeviceID).toUpperCase(),
      label: String(r.VolumeName || ''),
      free: Number(r.FreeSpace) || 0,
      size: Number(r.Size) || 0,
    }));
}

async function copyOptimizerToUsb(drive) {
  windowsOnly();
  drive = String(drive || '').toUpperCase();
  if (!/^[A-Z]:$/.test(drive)) throw new Error('Not a drive');
  // Ask Windows again right now: only a drive that is still plugged in and removable is used.
  const drives = await listUsbDrives();
  const d = drives.find((x) => x.drive === drive);
  if (!d) throw new Error(drive + ' is not a USB stick (or was unplugged)');
  const need = OPT_FILES.reduce((s, f) => s + fs.statSync(path.join(OPT_DIR, f)).size, 0);
  if (d.free < need + 1024 * 1024) throw new Error('Not enough free space on ' + drive);
  const dest = drive + '\\CRB-Optimizer';
  fs.mkdirSync(dest, { recursive: true });
  for (const f of OPT_FILES) fs.writeFileSync(path.join(dest, f), fs.readFileSync(path.join(OPT_DIR, f)));
  return { folder: dest, files: OPT_FILES.slice() };
}

// Known desktop apps from github.com/brknue: start them if they're installed.
const APPS = {
  atlas: ['Atlas', 'Atlas.exe'],
  crbhub: ['CrbHub', 'CrbHub.exe'],
  crbpdf: ['CrbPDF', 'CrbPDF.exe'],
  // Budget, Cards, Tasks, Calc: Windows installers from the webapps-v* release (per-user install)
  secondbrain: ['SecondBrain', 'SecondBrain.exe'],
  budget: ['Budget', 'Budget.exe'],
  cards: ['Cards', 'Cards.exe'],
  tasks: ['Tasks', 'Tasks.exe'],
  calc: ['Calc', 'Calc.exe'],
};

async function launchApp(id, shell) {
  const a = APPS[id];
  if (!a) throw new Error('Unknown app');
  windowsOnly();
  const roots = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles].filter(Boolean);
  for (const r of roots) {
    const exe = path.join(r, a[0], a[1]);
    if (fs.existsSync(exe)) {
      const err = await shell.openPath(exe);
      if (err) throw new Error(err);
      return { started: true };
    }
  }
  return { started: false };
}

async function openWindowsReset(shell) {
  windowsOnly();
  await shell.openExternal('ms-settings:recovery');
  return true;
}

module.exports = {
  runOptimizer, report, listProcesses, endProcess, listUsbDrives, copyOptimizerToUsb, launchApp, openWindowsReset,
  _test: { validTasks, isProtected, OPT_TASKS },
};
