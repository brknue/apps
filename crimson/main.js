'use strict';
// Crimson main process: owns the window and the few system actions the menu offers.
// The renderer is sandboxed with no Node access; it can only call the fixed, validated
// IPC functions below (see preload.js).

const { app, BrowserWindow, ipcMain, shell, Menu, net, dialog, powerSaveBlocker } = require('electron');
const path = require('path');
const system = require('./src/system');
const links = require('./src/links');
const tools = require('./src/tools');
const update = require('./src/update');
const ollm = require('./src/ollm');
const boost = require('./src/boost');

app.enableSandbox();
app.setAppUserModelId('Crimson');

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

function trusted(event) {
  return win && event.sender === win.webContents && event.senderFrame && event.senderFrame.url.startsWith('file://');
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!trusted(event)) throw new Error('Blocked untrusted IPC sender');
    return fn(...args);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 480,
    minHeight: 360,
    title: 'Eye - Crimson',
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Half an optimization is worse than none: ask before closing in the middle of one.
  win.on('close', (e) => {
    if (!boost.isBusy()) return;
    e.preventDefault();
    dialog.showMessageBox(win, { type: 'warning', title: 'Crimson', message: 'Crimson is still changing this PC.', detail: 'Wait until it says it is finished.', buttons: ['Keep open', 'Close anyway'], defaultId: 0, cancelId: 0, noLink: true })
      .then((r) => { if (r.response === 1 && win) win.destroy(); });
  });

  // Never navigate the app window away or open child windows: links go to the real browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (links.isAllowed(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  handle('app:platform', () => process.platform);
  handle('link:open', async (url) => {
    if (!links.isAllowed(url)) throw new Error('This link is not on the allowed list');
    await shell.openExternal(url);
    return true;
  });
  handle('app:launch', (id) => system.launchApp(id, shell));
  // Optimize this PC: check, apply the ticked items, undo. Progress lines go to the page as they happen.
  const userData = app.getPath('userData');
  const say = (line) => { if (win && !win.isDestroyed()) win.webContents.send('boost:progress', line); };
  const awake = async (fn) => { const id = powerSaveBlocker.start('prevent-app-suspension'); try { return await fn(); } finally { powerSaveBlocker.stop(id); } };
  handle('boost:state', () => ({ undo: boost.hasUndo(userData) }));
  handle('boost:scan', (genres) => boost.scan(genres, userData, net.fetch));
  handle('boost:health', () => boost.health(userData));
  handle('boost:restore', () => shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rstrui.exe'))); // Windows' own System Restore
  handle('boost:apply', (ids) => awake(() => boost.apply(ids, { userData, fetchFn: net.fetch, downloads: app.getPath('downloads'), shell, clean: (t) => system.runOptimizer(t, userData), say })));
  handle('boost:undo', () => awake(() => boost.undo({ userData, say })));
  handle('sys:report', () => system.report(app.getPath('userData')));
  handle('proc:list', () => system.listProcesses());
  handle('proc:end', (pid) => system.endProcess(pid));
  handle('usb:list', () => system.listUsbDrives());
  handle('usb:copy', (drive) => system.copyOptimizerToUsb(drive));
  handle('win:reset', () => system.openWindowsReset(shell));
  handle('tool:run', (id, choice) => (String(id) === 'weekly' ? system.weeklyClean(String(choice), app.getPath('userData')) : tools.runTool(String(id), String(choice))));
  handle('update:check', () => update.check(net.fetch, app.getVersion()));
  handle('update:install', () => update.install(net.fetch, app));
  // Download OLLM: newest stable release, verified against its SHA256SUMS, then started on request
  handle('ollm:status', () => ollm.status(net.fetch));
  handle('ollm:download', () => ollm.download(net.fetch, app.getPath('downloads'), (p) => { if (win && !win.isDestroyed()) win.webContents.send('ollm:progress', p); }));
  handle('ollm:install', () => ollm.install(shell));
  handle('ollm:launch', () => ollm.launch(shell));
  // upload crimson: the user picks the folder (opens on a USB stick when one is plugged in)
  handle('usb:crimson', async () => {
    const drives = await system.listUsbDrives().catch(() => []);
    const r = await dialog.showOpenDialog(win, {
      title: 'Where should Crimson go?', buttonLabel: 'Put Crimson here',
      defaultPath: drives[0] ? drives[0].drive + '\\' : app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return update.copyLatest(net.fetch, r.filePaths[0]);
  });
  createWindow();
});

app.on('window-all-closed', () => app.quit());
