'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('brain', {
  load: () => ipcRenderer.invoke('brain:load'),
  write: (n) => ipcRenderer.invoke('brain:write', n),
  openFolder: () => ipcRenderer.invoke('brain:folder'),
  openFile: (n) => ipcRenderer.invoke('brain:file', n),
  onChange: (fn) => ipcRenderer.on('brain:changed', () => fn()),
});
