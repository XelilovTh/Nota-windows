// SPDX-License-Identifier: GPL-3.0-or-later
import { contextBridge, ipcRenderer } from 'electron'
import type { Track } from '../shared/types'

const api = {
  storeGet: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('store:get'),
  storeSetSync: (d: Record<string, unknown>): void => { ipcRenderer.sendSync('store:setSync', d) },
  setThemeLight: (light: boolean): void => ipcRenderer.send('theme:light', light),
  storeSet: (d: Record<string, unknown>): Promise<void> => ipcRenderer.invoke('store:set', d),
  pickFolders: (): Promise<string[]> => ipcRenderer.invoke('library:pick'),
  scan: (folders: string[], hideShort: boolean): Promise<Track[]> => ipcRenderer.invoke('library:scan', folders, hideShort),
  missingFolders: (folders: string[]): Promise<string[]> => ipcRenderer.invoke('library:missing', folders),
  onScanProgress: (cb: (n: number) => void): void => { ipcRenderer.on('library:progress', (_e, n) => cb(n)) },
  readFile: (p: string): Promise<string | null> => ipcRenderer.invoke('file:read', p),
  prefetch: (videoId: string): void => ipcRenderer.send('online:prefetch', videoId),
  charts: (genreId: number, force = false): Promise<Track[]> => ipcRenderer.invoke('charts:get', genreId, force),
  translate: (lines: string[], language: string): Promise<string[]> => ipcRenderer.invoke('translate:lines', lines, language),
  languages: (): Promise<string[]> => ipcRenderer.invoke('translate:languages'),
  keyStatus: (): Promise<{ gemini: boolean; groq: boolean }> => ipcRenderer.invoke('keys:status'),
  setKey: (p: 'gemini' | 'groq', key: string | null): Promise<void> => ipcRenderer.invoke('keys:set', p, key),
  transcribe: (fileUri: string, provider: 'gemini' | 'groq', title: string, artist: string): Promise<{ lrc: string; provider: string }> =>
    ipcRenderer.invoke('ai:transcribe', fileUri, provider, title, artist),
  sendFeedback: (category: string, message: string, contact: string): Promise<'sent' | 'rate_limited' | 'failed'> => ipcRenderer.invoke('feedback:send', category, message, contact),
  checkUpdate: (): Promise<{ status: 'available'; version: string; url: string } | { status: 'latest' } | { status: 'error' }> => ipcRenderer.invoke('update:check'),
  openExternal: (url: string): void => ipcRenderer.send('open:external', url),
  privacyUrl: (): Promise<string> => ipcRenderer.invoke('app:privacyUrl'),
  artColors: (url: string): Promise<{ c1: string; c2: string } | null> => ipcRenderer.invoke('art:colors', url),
  trashFile: (p: string): Promise<boolean> => ipcRenderer.invoke('file:trash', p),
  revealFile: (p: string): void => ipcRenderer.send('file:reveal', p),
  setCloseToTray: (on: boolean): void => ipcRenderer.send('settings:tray', on),
  playerState: (s: { title: string; artist: string; playing: boolean }): void => ipcRenderer.send('player:state', s),
  setMini: (on: boolean): void => ipcRenderer.send('window:mini', on),
  cacheStats: (): Promise<{ bytes: number; files: number }> => ipcRenderer.invoke('cache:stats'),
  clearCache: (): Promise<void> => ipcRenderer.invoke('cache:clear'),
  setCacheLimit: (mb: number): void => ipcRenderer.send('cache:limit', mb),
  legal: (): Promise<{ license: string; notices: string }> => ipcRenderer.invoke('legal:get'),
  cancelResolves: (keepId: string): void => ipcRenderer.send('online:cancel', keepId),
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
