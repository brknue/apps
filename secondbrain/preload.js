'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('brain', {
  load: () => ipcRenderer.invoke('brain:load'),
  write: (n) => ipcRenderer.invoke('brain:write', n),
  openFolder: () => ipcRenderer.invoke('brain:folder'),
  openFile: (n) => ipcRenderer.invoke('brain:file', n),
  ollm: (cfg) => ipcRenderer.invoke('brain:ollm', cfg),
  ask: (q) => ipcRenderer.invoke('brain:ask', q),
  onChange: (fn) => ipcRenderer.on('brain:changed', () => fn()),
});
