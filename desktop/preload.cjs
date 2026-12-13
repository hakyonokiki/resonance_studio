const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('resonanceDesktop', {
  platform: process.platform,
  start: () => ipcRenderer.invoke('resonance:system-start'),
  stop: () => ipcRenderer.invoke('resonance:system-stop'),
  onPcm: callback => {
    const listener = (_event, samples) => callback(samples);
    ipcRenderer.on('resonance:pcm', listener);
    return () => ipcRenderer.removeListener('resonance:pcm', listener);
  },
  onError: callback => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('resonance:system-error', listener);
    return () => ipcRenderer.removeListener('resonance:system-error', listener);
  },
});
