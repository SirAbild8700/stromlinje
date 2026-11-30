import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('stromlinje', {
  openProject: () => ipcRenderer.invoke('project:open'),
  readProject: (p: string) => ipcRenderer.invoke('project:read', p),
  saveProject: (args: unknown) => ipcRenderer.invoke('project:save', args),
  openUnderlay: () => ipcRenderer.invoke('underlay:open'),
  exportPdf: (args: unknown) => ipcRenderer.invoke('pdf:export', args),
  saveImage: (args: unknown) => ipcRenderer.invoke('image:save', args),
  saveText: (args: unknown) => ipcRenderer.invoke('text:save', args),
  writeRecovery: (content: string) => ipcRenderer.invoke('recovery:write', content),
  readRecovery: () => ipcRenderer.invoke('recovery:read'),
  clearRecovery: () => ipcRenderer.invoke('recovery:clear'),
  getInitialFile: () => ipcRenderer.invoke('app:initial-file'),
  onOpenFile: (cb: (p: string) => void) => ipcRenderer.on('app:open-file', (_e, p: string) => cb(p)),
  onCloseRequest: (cb: () => void) => ipcRenderer.on('app:close-request', () => cb()),
  confirmClose: () => ipcRenderer.send('app:confirm-close'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
  readPricebook: () => ipcRenderer.invoke('pricebook:read'),
  writePricebook: (content: string) => ipcRenderer.invoke('pricebook:write', content),
  openDataFile: () => ipcRenderer.invoke('data:open'),
});
