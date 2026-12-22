'use strict';
// Desktop shell for a CRB web app: one window with the offline page, no Node in the page,
// no network (links open in the normal browser), saves go through a Save dialog.
// An app with "live" in package.json shows that web page instead, and app.html when it can't be reached.
const { app, BrowserWindow, Menu, session, shell, dialog } = require('electron');
const path = require('path');
const { live: LIVE, name } = require('../package.json');
const HOME = LIVE || 'file://';

if (!app.requestSingleInstanceLock()) app.quit();
let win;
const web = (url) => /^https:\/\//.test(url);
// self-check for a live app: wait up to a minute for the first headlines
const STORIES = `new Promise((done) => { const end = Date.now() + 60000, i = setInterval(() => {
  const n = document.querySelectorAll('#list li').length;
  if (n || Date.now() > end) { clearInterval(i); done(document.title + ' | stories=' + n); } }, 250); })`;

function create() {
  win = new BrowserWindow({
    width: 1000, height: 820, minWidth: 360, minHeight: 480, show: false,
    title: app.getName(), backgroundColor: '#000000', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, devTools: !app.isPackaged },
  });
  const local = () => win.loadFile(path.join(__dirname, 'app.html'));
  if (LIVE) {
    win.webContents.on('did-fail-load', (e, code, text, url, isMain) => { if (isMain && code !== -3 && url.startsWith(LIVE)) local(); }); // -3: replaced by a newer load
    win.loadURL(LIVE).catch(() => {});
  } else local();
  win.once('ready-to-show', () => win.show());
  // used by the build: start, report the page title and a self-check, quit
  if (process.env.CRB_SMOKE) {
    win.webContents.on('did-finish-load', async () => {
      const r = await win.webContents.executeJavaScript(LIVE ? STORIES : "document.title + ' | buttons=' + document.querySelectorAll('button').length + ' | crb=' + (typeof CRB)").catch((e) => 'ERR ' + e.message);
      console.log('SMOKE ' + r); app.exit(0);
    });
  }
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) { e.preventDefault(); if (web(url)) shell.openExternal(url); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (web(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.session.on('will-download', (e, item) => {
    const p = dialog.showSaveDialogSync(win, { defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
    if (p) item.setSavePath(p); else item.cancel();
  });
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  if (LIVE) {
    app.setAppUserModelId(name.replace('crb-', 'com.brknue.')); // Windows shows alerts only for an app with the installer's id
    session.defaultSession.setPermissionRequestHandler((wc, what, cb) => cb(what === 'notifications'));
  } else session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null); // on a Mac the menu also carries copy, paste and quit
  create();
});
app.on('window-all-closed', () => app.quit());
