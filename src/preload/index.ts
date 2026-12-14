// SPDX-License-Identifier: GPL-3.0-or-later
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Track, M3uItem } from '../shared/types'

const api = {
  storeGet: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('store:get'),
  storeSetSync: (d: Record<string, unknown>): void => { ipcRenderer.sendSync('store:setSync', d) },
  setMaterial: (m: string): void => ipcRenderer.send('window:material', m),
  setThemeLight: (light: boolean): void => ipcRenderer.send('theme:light', light),
  storeSet: (d: Record<string, unknown>): Promise<void> => ipcRenderer.invoke('store:set', d),
  pickFolders: (): Promise<string[]> => ipcRenderer.invoke('library:pick'),
  scan: (folders: string[], files: string[], hideShort: boolean): Promise<Track[]> => ipcRenderer.invoke('library:scan', folders, files, hideShort),
  cachedTracks: (folders: string[], files: string[], hideShort: boolean): Promise<Track[]> => ipcRenderer.invoke('library:cached', folders, files, hideShort),
  watchFolders: (folders: string[]): void => ipcRenderer.send('library:watch', folders),
  onLibraryChanged: (cb: () => void): void => { ipcRenderer.on('library:changed', () => cb()) },
  /** Real file-system paths of dropped files (File.path no longer exists in Electron). */
  pathsForFiles: (files: File[]): string[] => files.map((f) => { try { return webUtils.getPathForFile(f) } catch { return '' } }).filter(Boolean),
  classifyPaths: (paths: string[]): Promise<{ dirs: string[]; audio: string[]; playlists: string[] }> => ipcRenderer.invoke('paths:classify', paths),
  onlineTrack: (onlineId: string, title: string, artist: string, durationMs: number): Promise<Track> => ipcRenderer.invoke('online:track', onlineId, title, artist, durationMs),
  exportPlaylist: (name: string, items: M3uItem[]): Promise<string | null> => ipcRenderer.invoke('playlist:export', name, items),
  importPlaylist: (path?: string): Promise<{ name: string; items: M3uItem[]; missing: number } | null> => ipcRenderer.invoke('playlist:import', path),
  importPlaylistUrl: (url: string): Promise<{ name: string; tracks: Track[] }> => ipcRenderer.invoke('playlist:importUrl', url),
  missingFolders: (folders: string[]): Promise<string[]> => ipcRenderer.invoke('library:missing', folders),
  onScanProgress: (cb: (n: number) => void): void => { ipcRenderer.on('library:progress', (_e, n) => cb(n)) },
  readFile: (p: string): Promise<string | null> => ipcRenderer.invoke('file:read', p),
  prefetch: (videoId: string): void => ipcRenderer.send('online:prefetch', videoId),
  charts: (genreId: number, force = false): Promise<Track[]> => ipcRenderer.invoke('charts:get', genreId, force),
  translate: (lines: string[], language: string): Promise<string[]> => ipcRenderer.invoke('translate:lines', lines, language),
  languages: (): Promise<string[]> => ipcRenderer.invoke('translate:languages'),
  keyStatus: (): Promise<{ gemini: boolean; groq: boolean }> => ipcRenderer.invoke('keys:status'),
  setKey: (p: 'gemini' | 'groq', key: string | null): Promise<void> => ipcRenderer.invoke('keys:set', p, key),
  transcribe: (fileUri: string, provider: 'gemini' | 'groq' | 'hybrid', title: string, artist: string): Promise<{ lrc: string; provider: string }> =>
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
  toggleDesktopLyrics: (): Promise<boolean> => ipcRenderer.invoke('lyrics:window:toggle'),
  onDesktopLyricsChange: (cb: (open: boolean) => void): (() => void) => {
    const fn = (_e: Electron.IpcRendererEvent, open: boolean): void => cb(open)
    ipcRenderer.on('lyrics:window:state', fn)
    return () => { ipcRenderer.removeListener('lyrics:window:state', fn) }
  },
  cacheStats: (): Promise<{ bytes: number; files: number }> => ipcRenderer.invoke('cache:stats'),
  clearCache: (): Promise<void> => ipcRenderer.invoke('cache:clear'),
  setCacheLimit: (mb: number): void => ipcRenderer.send('cache:limit', mb),
  legal: (): Promise<{ license: string; notices: string }> => ipcRenderer.invoke('legal:get'),
  cancelResolves: (keepId: string): void => ipcRenderer.send('online:cancel', keepId),
  searchOnline: (q: string): Promise<Track[]> => ipcRenderer.invoke('online:search', q),
  resolveVideo: (title: string, artist: string, durationMs: number): Promise<string | null> => ipcRenderer.invoke('online:video', title, artist, durationMs),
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
