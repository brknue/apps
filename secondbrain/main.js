'use strict';
// Second Brain: a map of your notes (Markdown files in Documents\Second Brain).
// Agents connect through mcp-cli.js (see README: SecondBrain.exe with ELECTRON_RUN_AS_NODE=1).
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const brain = require('./brain');
const { ask } = require('./ask');

const DIR = brain.root(app.getPath('documents'));

{
  if (!app.requestSingleInstanceLock()) app.quit();
  let win;
  const STATE = path.join(app.getPath('userData'), 'state.json');
  const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; } };

  app.whenReady().then(() => {
    const state = readState();
    const lastVisit = state.lastVisit || 0;
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify({ ...state, lastVisit: Date.now() }));

    ipcMain.handle('brain:load', () => ({ dir: DIR, notes: brain.load(DIR), lastVisit, name: state.name || os.userInfo().username }));
    ipcMain.handle('brain:write', (e, n) => brain.write(DIR, n));
    ipcMain.handle('brain:folder', () => shell.openPath(DIR));
    // Ask my notes (opt-in): OLLM local API port + key, kept in state.json
    ipcMain.handle('brain:ollm', (e, cfg) => {
      const cur = readState();
      if (cfg) fs.writeFileSync(STATE, JSON.stringify({ ...cur, ollm: { port: parseInt(cfg.port, 10) || 0, key: String(cfg.key || '').trim() } }));
      const o = (cfg ? readState() : cur).ollm || {};
      return { port: o.port || '', hasKey: !!o.key };
    });
    ipcMain.handle('brain:ask', (e, q) => ask(DIR, String(q || '').slice(0, 2000), readState().ollm || {}));
    ipcMain.handle('brain:file', (e, n) => shell.openPath(path.join(DIR, brain.safeName(n.category), brain.safeName(n.title) + '.md')));

    win = new BrowserWindow({
      width: 1280, height: 820, minWidth: 640, minHeight: 480, backgroundColor: '#000000', title: 'Second Brain',
      autoHideMenuBar: true, show: false, icon: path.join(__dirname, 'build', 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    win.once('ready-to-show', () => win.show());
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    // notes changed on disk (by you or an agent): tell the map, at most every 400 ms
    let t = 0;
    try { fs.watch(DIR, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => win && win.webContents.send('brain:changed'), 400); }); } catch { /* no watching: reload button still works */ }
    if (process.env.CRB_SMOKE) {
      win.webContents.on('did-finish-load', async () => {
        await new Promise((r) => setTimeout(r, 1500));
        console.log('SMOKE ' + await win.webContents.executeJavaScript("document.title + ' stars=' + (window.SB ? window.SB.count() : -1)"));
        app.exit(0);
      });
    }
  });
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
}
