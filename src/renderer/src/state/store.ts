import { useMemo } from 'react'
import { create } from 'zustand'
import type { Track } from '@shared/types'

export type Repeat = 'off' | 'all' | 'one'
export type ThemeMode = 'system' | 'light' | 'dark'
export interface Settings { themeMode: ThemeMode; hideShortTracks: boolean; folders: string[]; offlineLocation: 'app' | 'music'; updateCheck: boolean }
export interface Playlist { id: string; name: string; trackIds: number[] }

interface State {
  tracks: Track[]
  settings: Settings
  favorites: number[]
  playlists: Playlist[]
  queue: Track[]
  index: number
  playing: boolean
  positionMs: number
  durationMs: number
  shuffle: boolean
  repeat: Repeat
  volume: number
  scanning: boolean
  /** Cumulative listening time per track id (drives Most Played). */
  stats: Record<number, number>
  recent: number[]
  resume: { ids: number[]; index: number; positionMs: number } | null
  /** Metadata of online tracks the user touched (played, favorited, added) so they survive restarts. */
  online: Record<number, Track>
  /** Downloaded online tracks: track id -> local file uri. */
  offline: Record<number, string>
  /** Active downloads: videoId -> percent. */
  downloads: Record<string, number>
  toast: string | null
  update: { version: string; url: string } | null
  set: (p: Partial<State>) => void
}

export const useStore = create<State>((set) => ({
  tracks: [],
  settings: { themeMode: 'system', hideShortTracks: true, folders: [], offlineLocation: 'app', updateCheck: true },
  favorites: [],
  playlists: [],
  queue: [],
  index: -1,
  playing: false,
  positionMs: 0,
  durationMs: 0,
  shuffle: false,
  repeat: 'off',
  volume: 1,
  scanning: false,
  stats: {},
  recent: [],
  resume: null,
  online: {},
  offline: {},
  downloads: {},
  toast: null,
  update: null,
  set: (p) => set(p)
}))

export const current = (s: State): Track | null => s.queue[s.index] ?? null

export async function persist(): Promise<void> {
  const s = useStore.getState()
  await window.nota.storeSet({
    settings: s.settings, favorites: s.favorites, playlists: s.playlists,
    shuffle: s.shuffle, repeat: s.repeat, volume: s.volume, stats: s.stats, recent: s.recent, online: s.online, offline: s.offline,
    resume: s.queue.length ? { ids: s.queue.map((t) => t.id), index: s.index, positionMs: s.positionMs } : null
  })
}

export function toggleFavorite(id: number): void {
  const { favorites, set } = useStore.getState()
  set({ favorites: favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id] })
  void persist()
}
export function addToPlaylist(pid: string, id: number): void {
  const { playlists, set } = useStore.getState()
  set({ playlists: playlists.map((p) => (p.id === pid && !p.trackIds.includes(id) ? { ...p, trackIds: [...p.trackIds, id] } : p)) })
  void persist()
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function notify(msg: string): void {
  useStore.getState().set({ toast: msg })
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => useStore.getState().set({ toast: null }), 4000)
}

/** Remembers an online track's metadata so ids stored in favorites/playlists/resume can be resolved later. */
export function remember(t: Track): void {
  if (!t.isOnline) return
  const { online, set } = useStore.getState()
  if (!online[t.id]) set({ online: { ...online, [t.id]: t } })
}

/** Stable (memoized) list of local + remembered online tracks. Never pass `allTracks` to useStore: it returns a new array every call. */
export function useAllTracks(): Track[] {
  const tracks = useStore((s) => s.tracks)
  const online = useStore((s) => s.online)
  return useMemo(() => [...tracks, ...Object.values(online)], [tracks, online])
}

export function allTracks(s: { tracks: Track[]; online: Record<number, Track> }): Track[] {
  return [...s.tracks, ...Object.values(s.online)]
}

export async function downloadOffline(t: Track): Promise<void> {
  if (!t.onlineId) return
  remember(t)
  const st = useStore.getState()
  st.set({ downloads: { ...st.downloads, [t.onlineId]: 0 } })
  try {
    const uri = await window.nota.downloadTrack(t.onlineId, st.settings.offlineLocation)
    useStore.getState().set({ offline: { ...useStore.getState().offline, [t.id]: uri } })
    notify(`Downloaded “${t.title}”`)
    void persist()
  } catch {
    notify(`Download failed: “${t.title}”`)
  } finally {
    const d = { ...useStore.getState().downloads }; delete d[t.onlineId]
    useStore.getState().set({ downloads: d })
  }
}

export async function removeDownload(t: Track): Promise<void> {
  const st = useStore.getState()
  const uri = st.offline[t.id]
  if (!uri) return
  await window.nota.deleteFile(uri)
  const o = { ...st.offline }; delete o[t.id]
  st.set({ offline: o }); void persist()
}
