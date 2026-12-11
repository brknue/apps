'use strict';
// Agent connection entry. Electron's main process cannot read stdin on Windows, so agents start
// SecondBrain.exe with ELECTRON_RUN_AS_NODE=1 and this file as the script (plain Node, stdin works).
const { execFileSync } = require('child_process');
const os = require('os');
const path = require('path');

// The real Documents folder (often moved into OneDrive), same place the window uses.
function documents() {
  if (process.platform !== 'win32') return path.join(os.homedir(), 'Documents');
  try {
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Environment]::GetFolderPath("MyDocuments")'],
      { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim() || path.join(os.homedir(), 'Documents');
  } catch { return path.join(os.homedir(), 'Documents'); }
}

require('./mcp').serve(require('./brain').root(documents()));
