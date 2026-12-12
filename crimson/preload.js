'use strict';
// The only bridge between the UI and the main process: fixed functions, never raw ipcRenderer.
const { contextBridge, ipcRenderer } = require('electron');
const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('crb', {
  desktop: true,
  platform: call('app:platform'),
  openLink: call('link:open'),
  launchApp: call('app:launch'),
  optimizer: { run: call('opt:run') },
  report: call('sys:report'),
  processes: { list: call('proc:list'), end: call('proc:end') },
  usb: { list: call('usb:list'), copy: call('usb:copy') },
  windowsReset: call('win:reset'),
  tools: { run: call('tool:run') },
  update: { check: call('update:check'), install: call('update:install') },
  uploadCrimson: call('usb:crimson'),
  ollm: {
    status: call('ollm:status'), download: call('ollm:download'), install: call('ollm:install'), launch: call('ollm:launch'),
    onProgress: (fn) => { const h = (_e, p) => fn(p); ipcRenderer.on('ollm:progress', h); return () => ipcRenderer.removeListener('ollm:progress', h); },
  },
});
