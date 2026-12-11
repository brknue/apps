'use strict';
// Windows shell for a CRB web app: one window with the offline page, no Node in the page,
// no network (links open in the normal browser), saves go through a Save dialog.
const { app, BrowserWindow, Menu, session, shell, dialog } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();
let win;
const web = (url) => /^https:\/\//.test(url);

function create() {
  win = new BrowserWindow({
    width: 1000, height: 820, minWidth: 360, minHeight: 480, show: false,
    title: app.getName(), backgroundColor: '#000000', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, devTools: !app.isPackaged },
  });
  win.loadFile(path.join(__dirname, 'app.html'));
  win.once('ready-to-show', () => win.show());
  // used by the build: start, report the page title and a self-check, quit
  if (process.env.CRB_SMOKE) {
    win.webContents.on('did-finish-load', async () => {
      const r = await win.webContents.executeJavaScript("document.title + ' | buttons=' + document.querySelectorAll('button').length + ' | crb=' + (typeof CRB)").catch((e) => 'ERR ' + e.message);
      console.log('SMOKE ' + r); app.exit(0);
    });
  }
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (web(url)) shell.openExternal(url); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (web(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.session.on('will-download', (e, item) => {
    const p = dialog.showSaveDialogSync(win, { defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
    if (p) item.setSavePath(p); else item.cancel();
  });
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
  Menu.setApplicationMenu(null);
  create();
});
app.on('window-all-closed', () => app.quit());
