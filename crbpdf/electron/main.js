// CrbPDF desktop shell. Loads the offline app; no network access, no Node in the page.
'use strict';
const { app, BrowserWindow, Menu, session, shell, dialog } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
if (!app.requestSingleInstanceLock()) app.quit();

let win;
function create() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 380, minHeight: 500,
    title: 'CrbPDF', backgroundColor: '#ffffff', show: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, devTools: !app.isPackaged }
  });
  win.loadFile(path.join(__dirname, 'app.html'));
  win.once('ready-to-show', () => win.show());
  if (process.env.CRB_SMOKE) { // automated self-test used by the build: load, run one tool, report, quit
    win.webContents.on('did-finish-load', async () => {
      const r = await win.webContents.executeJavaScript("(async()=>{await new Promise(r=>setTimeout(r,1500));var d=await PDFLib.PDFDocument.create();d.addPage();var b=await d.save();var e={name:'t.pdf',bytes:b};var j=await CRB.Pdf.openJs(e);var res=await CRB.toolMap['add-qr'].run([e],{text:'https://example.com',size:25,pos:'bottom-right',margin:8,ecl:'M',color:'#000000',pages:''},{progress(){}});return 'tools='+CRB.tools.length+' pages='+j.numPages+' out='+res.files[0].size;})()").catch(e => 'ERR ' + e.message);
      console.log('SMOKE ' + r); app.exit(0);
    });
  }
  // Block any navigation away from the app and any network request.
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:|^mailto:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.session.on('will-download', (e, item) => {
    const p = dialog.showSaveDialogSync(win, { defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
    if (p) item.setSavePath(p); else item.cancel();
  });
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|blob|data|devtools|chrome-extension):/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'clipboard-sanitized-write' || perm === 'media'));
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'All tools', accelerator: 'CmdOrCtrl+H', click: () => win && win.webContents.executeJavaScript("location.hash='#/'") }, { type: 'separator' }, isMac ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [{ label: 'About CrbPDF', click: () => dialog.showMessageBox(win, { title: 'CrbPDF', message: 'CrbPDF ' + app.getVersion(), detail: '124 PDF tools that run entirely on this computer. No uploads, no AI, no account.' }) }] }
  ]));
  create();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
