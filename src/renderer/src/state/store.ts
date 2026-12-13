// SPDX-License-Identifier: GPL-3.0-or-later
import { useMemo } from 'react'
import { create } from 'zustand'
import type { Track } from '@shared/types'

export type Repeat = 'off' | 'all' | 'one'
export type TabId = 'home' | 'charts' | 'playlists' | 'search' | 'library' | 'settings'
export type ThemeMode = 'system' | 'light' | 'dark'
export interface Settings { themeMode: ThemeMode; hideShortTracks: boolean; folders: string[]; offlineLocation: 'app' | 'music'; updateCheck: boolean; crossfadeSec: number; streamCacheMb: number; trayOnClose: boolean; accent: string }
export interface Playlist { id: string; name: string; trackIds: number[] }

interface State {
  tracks: Track[]
  settings: Settings
  favorites: number[]
  playlists: Playlist[]
  queue: Track[]
  index: number
  playing: boolean
  /** True while the active track is still loading/buffering (shows a spinner). */
  buffering: boolean
  positionMs: number
  durationMs: number
  shuffle: boolean
  repeat: Repeat
  volume: number
  scanning: boolean
  scanCount: number
  /** Cumulative listening time per track id (drives Most Played). */
  stats: Record<number, number>
  recent: number[]
  resume: { ids: number[]; index: number; positionMs: number } | null
  /** Metadata of online tracks the user touched (played, favorited, added) so they survive restarts. */
  online: Record<number, Track>
  /** User edits to local track info (the audio file's own tags are never rewritten). */
  overrides: Record<number, Partial<Pick<Track, 'title' | 'artist' | 'album'>>>
  /** Downloaded online tracks: track id -> local file uri. */
  offline: Record<number, string>
  /** Active downloads: videoId -> percent. */
  downloads: Record<string, number>
  toast: string | null
  tab: TabId
  /** Version whose Home banner the user closed. */
  bannerHidden: string | null
  /** Keyboard shortcut cheat sheet. */
  help: boolean
  /** Full player: open / closing (CSS exit animation) / closed. */
  np: 'closed' | 'open' | 'closing'
  /** Compact always-on-top player window. */
  mini: boolean
  /** Playlist screen selection: 'fav' | 'most' | 'recent' | playlist id | null (overview). */
  playlistSel: string | null
  /** Sleep timer mode: pause when the current track ends. */
  stopAfterTrack: boolean
  update: { version: string; url: string } | null
  set: (p: Partial<State>) => void
}

export const useStore = create<State>((set) => ({
  tracks: [],
  settings: { themeMode: 'system', hideShortTracks: true, folders: [], offlineLocation: 'app', updateCheck: true, crossfadeSec: 0, streamCacheMb: 500, trayOnClose: false, accent: 'auto' },
  favorites: [],
  playlists: [],
  queue: [],
  index: -1,
  playing: false,
  buffering: false,
  positionMs: 0,
  durationMs: 0,
  shuffle: false,
  repeat: 'off',
  volume: 1,
  scanning: false,
  scanCount: 0,
  stats: {},
  recent: [],
  resume: null,
  online: {},
  overrides: {},
  offline: {},
  downloads: {},
  toast: null,
  tab: 'home',
  bannerHidden: localStorage.getItem('updateDismissed'),
  help: false,
  np: 'closed',
  mini: false,
  playlistSel: null,
  stopAfterTrack: false,
  update: null,
  set: (p) => set(p)
}))

export const current = (s: State): Track | null => s.queue[s.index] ?? null

/** Everything that is saved to disk. Online track metadata is pruned to what is still referenced. */
export function snapshot(): Record<string, unknown> {
  const s = useStore.getState()
  const keep = new Set<number>([...s.favorites, ...s.recent, ...Object.keys(s.offline).map(Number), ...s.queue.map((t) => t.id), ...s.playlists.flatMap((p) => p.trackIds)])
  const online = Object.fromEntries(Object.entries(s.online).filter(([id]) => keep.has(+id)))
  return {
    settings: s.settings, favorites: s.favorites, playlists: s.playlists,
    shuffle: s.shuffle, repeat: s.repeat, volume: s.volume, stats: s.stats, recent: s.recent, online, overrides: s.overrides, offline: s.offline,
    resume: s.queue.length ? { ids: s.queue.map((t) => t.id), index: s.index, positionMs: s.positionMs } : null
  }
}

export async function persist(): Promise<void> {
  await window.nota.storeSet(snapshot())
}

/** Unbiased Fisher-Yates shuffle (returns a copy). */
export function shuffled<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

export function toggleFavorite(id: number): void {
  const { favorites, set } = useStore.getState()
  set({ favorites: favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id] })
  void persist()
}
export function addToPlaylist(pid: string, id: number): boolean {
  const { playlists, set } = useStore.getState()
  const already = playlists.find((p) => p.id === pid)?.trackIds.includes(id)
  if (already) return false
  set({ playlists: playlists.map((p) => (p.id === pid && !p.trackIds.includes(id) ? { ...p, trackIds: [...p.trackIds, id] } : p)) })
  void persist()
  return true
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

/** Scans the given folders (default: the configured ones) and reports unreachable folders. Never leaves `scanning` stuck. */
export async function rescan(folders?: string[]): Promise<void> {
  const st = useStore.getState()
  const list = folders ?? st.settings.folders
  if (st.scanning) return
  st.set({ scanning: true, scanCount: 0 })
  try {
    const [tracks, missing] = await Promise.all([window.nota.scan(list, st.settings.hideShortTracks), window.nota.missingFolders(list)])
    useStore.getState().set({ tracks: tracks.map(withOverride) })
    if (missing.length) notify(`${missing.length === 1 ? 'A music folder is' : missing.length + ' music folders are'} unavailable: ${missing[0]}`)
  } catch {
    notify('Scanning failed. Try again.')
  } finally {
    useStore.getState().set({ scanning: false })
  }
}

export async function addFolders(): Promise<void> {
  const picked = await window.nota.pickFolders()
  if (!picked.length) return
  const { settings, set } = useStore.getState()
  const folders = [...new Set([...settings.folders, ...picked])]
  set({ settings: { ...settings, folders } })
  await persist()
  await rescan(folders)
}

export async function removeFolder(path: string): Promise<void> {
  const { settings, set } = useStore.getState()
  const folders = settings.folders.filter((f) => f !== path)
  set({ settings: { ...settings, folders } })
  await persist()
  await rescan(folders)
}

const withOverride = (t: Track): Track => { const o = useStore.getState().overrides[t.id]; return o ? { ...t, ...o } : t }

/** Saves edited title/artist/album and updates every place the track is shown. */
export function editTrack(t: Track, patch: Partial<Pick<Track, 'title' | 'artist' | 'album'>>): void {
  const st = useStore.getState()
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, (v as string).trim()]))
  const apply = (x: Track): Track => (x.id === t.id ? { ...x, ...clean } : x)
  st.set({ overrides: { ...st.overrides, [t.id]: { ...st.overrides[t.id], ...clean } }, tracks: st.tracks.map(apply), queue: st.queue.map(apply) })
  void persist()
}

/** Moves a local file to the Recycle Bin and removes it from the library, queue, favorites and playlists. */
export async function deleteTrack(t: Track): Promise<void> {
  if (!t.path) return
  if (!(await window.nota.trashFile(t.path))) { notify(`Could not delete “${t.title}”.`); return }
  const st = useStore.getState()
  const keepIdx = st.queue.findIndex((q) => q.id === t.id)
  const queue = st.queue.filter((q) => q.id !== t.id)
  st.set({
    tracks: st.tracks.filter((x) => x.id !== t.id), queue,
    index: keepIdx >= 0 && keepIdx < st.index ? st.index - 1 : Math.min(st.index, queue.length - 1),
    favorites: st.favorites.filter((x) => x !== t.id), recent: st.recent.filter((x) => x !== t.id),
    playlists: st.playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter((x) => x !== t.id) }))
  })
  notify(`Moved “${t.title}” to the Recycle Bin.`)
  void persist()
}

export function createPlaylist(name: string, firstTrackId?: number): string | null {
  const st = useStore.getState()
  const n = name.trim()
  if (!n) return null
  if (st.playlists.some((p) => p.name.toLowerCase() === n.toLowerCase())) { notify('A playlist with this name already exists.'); return null }
  const id = crypto.randomUUID()
  st.set({ playlists: [...st.playlists, { id, name: n, trackIds: firstTrackId != null ? [firstTrackId] : [] }] })
  void persist()
  return id
}

/** Checks GitHub for a newer release. Announces a given version once (toast); the badge/banner stay until dismissed. */
export async function checkForUpdate(): Promise<void> {
  const r = await window.nota.checkUpdate()
  if (r.status !== 'available') return
  useStore.getState().set({ update: { version: r.version, url: r.url } })
  if (localStorage.getItem('updateAnnounced') !== r.version) {
    localStorage.setItem('updateAnnounced', r.version)
    notify(`Nota ${r.version} is available. Open Settings → About to download it.`)
  }
}

/** Hides the Home banner for this version (the Settings badge and the About row remain). */
export function dismissUpdateBanner(version: string): void {
  localStorage.setItem('updateDismissed', version)
  useStore.getState().set({ bannerHidden: version })
}
