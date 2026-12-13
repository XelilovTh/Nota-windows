import { contextBridge, ipcRenderer } from 'electron'
import type { Track } from '../shared/types'

const api = {
  storeGet: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('store:get'),
  storeSet: (d: Record<string, unknown>): Promise<void> => ipcRenderer.invoke('store:set', d),
  pickFolders: (): Promise<string[]> => ipcRenderer.invoke('library:pick'),
  scan: (folders: string[], hideShort: boolean): Promise<Track[]> => ipcRenderer.invoke('library:scan', folders, hideShort),
  readFile: (p: string): Promise<string | null> => ipcRenderer.invoke('file:read', p),
  prefetch: (videoId: string): void => ipcRenderer.send('online:prefetch', videoId),
  charts: (genreId: number, force = false): Promise<Track[]> => ipcRenderer.invoke('charts:get', genreId, force),
  searchOnline: (q: string): Promise<Track[]> => ipcRenderer.invoke('online:search', q),
  downloadTrack: (videoId: string, location: 'app' | 'music'): Promise<string> => ipcRenderer.invoke('online:download', videoId, location),
  deleteFile: (uri: string): Promise<boolean> => ipcRenderer.invoke('file:delete', uri),
  onDownloadProgress: (cb: (videoId: string, pct: number) => void): void => {
    ipcRenderer.on('online:progress', (_e, id, pct) => cb(id, pct))
  },
  version: (): Promise<string> => ipcRenderer.invoke('app:version'),
  onMedia: (cb: (cmd: string) => void): void => {
    ipcRenderer.on('media', (_e, cmd) => cb(cmd))
  }
}
contextBridge.exposeInMainWorld('nota', api)
export type NotaApi = typeof api
