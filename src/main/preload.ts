import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ComixApi, ProgressUpdatePayload } from '../shared/types';

const api: ComixApi = {
  openFileDialog: () => ipcRenderer.invoke('comix:open-file-dialog'),
  openPaths: (paths: string[]) => ipcRenderer.invoke('comix:open-paths', paths),
  loadSiblingImages: (filePath: string) =>
    ipcRenderer.invoke('comix:load-sibling-images', filePath),
  closeSession: (sessionId: string) => ipcRenderer.invoke('comix:close-session', sessionId),
  getRecentFiles: () => ipcRenderer.invoke('comix:get-recent-files'),
  removeRecentFile: (filePath: string) =>
    ipcRenderer.invoke('comix:remove-recent-file', filePath),
  clearRecentFiles: () => ipcRenderer.invoke('comix:clear-recent-files'),
  saveProgress: (payload: ProgressUpdatePayload) =>
    ipcRenderer.invoke('comix:save-progress', payload),
  saveCover: (filePath: string, jpegDataUrl: string) =>
    ipcRenderer.invoke('comix:save-cover', filePath, jpegDataUrl),
  toggleFullscreen: () => ipcRenderer.invoke('comix:toggle-fullscreen'),
  setFullscreen: (fullscreen: boolean) =>
    ipcRenderer.invoke('comix:set-fullscreen', fullscreen),
  isFullscreen: () => ipcRenderer.invoke('comix:is-fullscreen'),
  onFullscreenChanged: (callback: (fullscreen: boolean) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, fullscreen: boolean) => {
      callback(fullscreen);
    };
    ipcRenderer.on('comix:fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('comix:fullscreen-changed', handler);
  },
  onOpenExternalFile: (callback: (filePath: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, filePath: string) => {
      callback(filePath);
    };
    ipcRenderer.on('comix:open-external-file', handler);
    return () => ipcRenderer.removeListener('comix:open-external-file', handler);
  },
  getInitialFile: () => ipcRenderer.invoke('comix:get-initial-file'),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
};

contextBridge.exposeInMainWorld('comix', api);
