'use strict';
// The only bridge between the UI and the main process: fixed functions, never raw ipcRenderer.
const { contextBridge, ipcRenderer } = require('electron');
const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel) => (fn) => { const h = (_e, p) => fn(p); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); };

contextBridge.exposeInMainWorld('crb', {
  desktop: true,
  platform: call('app:platform'),
  openLink: call('link:open'),
  launchApp: call('app:launch'),
  boost: { state: call('boost:state'), scan: call('boost:scan'), apply: call('boost:apply'), undo: call('boost:undo'), health: call('boost:health'), restore: call('boost:restore'), onProgress: listen('boost:progress') },
  report: call('sys:report'),
  processes: { list: call('proc:list'), end: call('proc:end') },
  usb: { list: call('usb:list'), copy: call('usb:copy') },
  windowsReset: call('win:reset'),
  tools: { run: call('tool:run') },
  update: { check: call('update:check'), install: call('update:install') },
  uploadCrimson: call('usb:crimson'),
  ollm: {
    status: call('ollm:status'), download: call('ollm:download'), install: call('ollm:install'), launch: call('ollm:launch'),
    onProgress: listen('ollm:progress'),
  },
});
