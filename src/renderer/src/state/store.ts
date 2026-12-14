// SPDX-License-Identifier: GPL-3.0-or-later
import { useMemo } from 'react'
import { create } from 'zustand'
import type { Track } from '@shared/types'

export type Repeat = 'off' | 'all' | 'one'
export type TabId = 'home' | 'charts' | 'playlists' | 'search' | 'library' | 'settings'
export type ThemeMode = 'system' | 'light' | 'dark'
export interface Eq { on: boolean; preset: string; gains: number[] }
export interface Settings {
  themeMode: ThemeMode; hideShortTracks: boolean; folders: string[]; offlineLocation: 'app' | 'music'; updateCheck: boolean; crossfadeSec: number; streamCacheMb: number; trayOnClose: boolean; accent: string; material: 'acrylic' | 'mica' | 'tabbed' | 'none'
  /** Songs added one by one (drag & drop, imported playlists) that live outside the music folders. */
  files: string[]
  eq: Eq
  /** Plays every song at a similar loudness (ReplayGain tags, otherwise measured). */
  normalize: boolean
  /** Preloads the next song and starts it the moment the current one ends. */
  gapless: boolean
}
export const DEFAULT_SETTINGS: Settings = {
  themeMode: 'system', hideShortTracks: true, folders: [], offlineLocation: 'app', updateCheck: true, crossfadeSec: 0, streamCacheMb: 500, trayOnClose: false, accent: 'auto', material: 'acrylic',
  files: [], eq: { on: false, preset: 'flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, normalize: false, gapless: true
}
export type LibView = 'songs' | 'albums' | 'artists' | 'folders'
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
  /** Measured loudness correction per local track (dB), used when normalization is on and the file has no ReplayGain tag. */
  gains: Record<number, number>
  /** Library screen navigation (lives here so other screens can open an album or artist). */
  lib: { view: LibView; open: string | null }
  set: (p: Partial<State>) => void
}

export const useStore = create<State>((set) => ({
  tracks: [],
  settings: DEFAULT_SETTINGS,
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
  gains: {},
  lib: { view: 'songs', open: null },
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
    shuffle: s.shuffle, repeat: s.repeat, volume: s.volume, stats: s.stats, recent: s.recent, online, overrides: s.overrides, offline: s.offline, gains: s.gains,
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

/** Shows the library from the cache right away (no disk scan), so startup is instant even for big libraries. */
export async function loadCachedLibrary(): Promise<void> {
  const { settings } = useStore.getState()
  if (!settings.folders.length && !settings.files.length) return
  try {
    const tracks = await window.nota.cachedTracks(settings.folders, settings.files, settings.hideShortTracks)
    if (tracks.length && !useStore.getState().tracks.length) useStore.getState().set({ tracks: tracks.map(withOverride) })
  } catch { /* the real scan follows */ }
}

let rescanAgain = false
/**
 * Scans the given folders (default: the configured ones) and reports unreachable folders. Only new or changed files
 * are read (the rest comes from the cache). `quiet` = background refresh (folder watcher): no spinner, no toast.
 * Never leaves `scanning` stuck; a request that arrives mid-scan runs once more afterwards.
 */
export async function rescan(folders?: string[], quiet = false): Promise<void> {
  const st = useStore.getState()
  if (st.scanning || scanBusy) { rescanAgain = true; return }
  const list = folders ?? st.settings.folders
  scanBusy = true
  if (!quiet) st.set({ scanning: true, scanCount: 0 })
  try {
    const [tracks, missing] = await Promise.all([window.nota.scan(list, st.settings.files, st.settings.hideShortTracks), window.nota.missingFolders(list)])
    useStore.getState().set({ tracks: tracks.map(withOverride) })
    if (missing.length && !quiet) notify(`${missing.length === 1 ? 'A music folder is' : missing.length + ' music folders are'} unavailable: ${missing[0]}`)
    window.nota.watchFolders(list)
  } catch {
    if (!quiet) notify('Scanning failed. Try again.')
  } finally {
    scanBusy = false
    useStore.getState().set({ scanning: false })
    if (rescanAgain) { rescanAgain = false; void rescan(undefined, true) }
  }
}
let scanBusy = false

export async function addFolders(picked?: string[]): Promise<void> {
  const chosen = picked ?? await window.nota.pickFolders()
  if (!chosen.length) return
  const { settings, set } = useStore.getState()
  const folders = [...new Set([...settings.folders, ...chosen])]
  set({ settings: { ...settings, folders } })
  await persist()
  await rescan(folders)
}

/** Adds single songs (outside the music folders) to the library; returns them once scanned. */
export async function addFiles(paths: string[]): Promise<Track[]> {
  const { settings, set } = useStore.getState()
  const known = new Set(settings.files.map((f) => f.toLowerCase()))
  const fresh = paths.filter((p) => !known.has(p.toLowerCase()))
  if (fresh.length) { set({ settings: { ...settings, files: [...settings.files, ...fresh] } }); await persist() }
  await waitForScan()
  await rescan()
  await waitForScan()
  const stAfter = useStore.getState()
  const want = new Set(paths.map((p) => p.toLowerCase()))
  let pool = stAfter.tracks
  if (stAfter.settings.hideShortTracks && paths.some((p) => !pool.some((t) => t.path?.toLowerCase() === p.toLowerCase()))) {
    try { pool = await window.nota.cachedTracks(stAfter.settings.folders, stAfter.settings.files, false) } catch { /* ignore */ }
  }
  const byPath = new Map(pool.filter((t) => t.path && want.has(t.path.toLowerCase())).map((t) => [t.path!.toLowerCase(), t]))
  return paths.map((p) => byPath.get(p.toLowerCase())).filter((t): t is Track => !!t)
}

function waitForScan(): Promise<void> {
  return new Promise((r) => {
    const check = (): void => { if (!useStore.getState().scanning && !scanBusy) r(); else setTimeout(check, 150) }
    check()
  })
}

export function clearAddedFiles(): void {
  const { settings, set } = useStore.getState()
  set({ settings: { ...settings, files: [] } })
  void persist().then(() => rescan())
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

export function createPlaylist(name: string, trackIds: number | number[] = []): string | null {
  const st = useStore.getState()
  const n = name.trim()
  if (!n) return null
  if (st.playlists.some((p) => p.name.toLowerCase() === n.toLowerCase())) { notify('A playlist with this name already exists.'); return null }
  const id = crypto.randomUUID()
  const ids = [...new Set(Array.isArray(trackIds) ? trackIds : [trackIds])]
  st.set({ playlists: [...st.playlists, { id, name: n, trackIds: ids }] })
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

/** A name that no playlist uses yet ("Mix", "Mix 2", ...). */
export function freePlaylistName(base: string): string {
  const taken = new Set(useStore.getState().playlists.map((p) => p.name.toLowerCase()))
  const b = base.trim() || 'Playlist'
  if (!taken.has(b.toLowerCase())) return b
  for (let i = 2; ; i++) if (!taken.has(`${b} ${i}`.toLowerCase())) return `${b} ${i}`
}

/** Moves a playlist entry (drag & drop). `to` is the final position. */
export function reorderPlaylist(pid: string, from: number, to: number): void {
  const st = useStore.getState()
  st.set({ playlists: st.playlists.map((p) => (p.id === pid ? { ...p, trackIds: moveItem(p.trackIds, from, to) } : p)) })
  void persist()
}

export function moveItem<T>(a: T[], from: number, to: number): T[] {
  const r = [...a]
  if (from < 0 || from >= r.length) return r
  const [x] = r.splice(from, 1)
  r.splice(Math.max(0, Math.min(to, r.length)), 0, x)
  return r
}

/* ---------- playlists as .m3u8 files ---------- */
export async function exportPlaylist(name: string, tracks: Track[]): Promise<void> {
  const items = tracks.map((t) => ({ path: t.isOnline ? undefined : t.path, onlineId: t.isOnline ? t.onlineId ?? undefined : undefined, title: t.title, artist: t.artist, durationMs: t.durationMs }))
  try {
    const file = await window.nota.exportPlaylist(name, items)
    if (file) notify(`Saved “${name}” as ${file.split(/[\\/]/).pop()}.`)
  } catch { notify('Could not save the playlist file.') }
}

/**
 * Imports an .m3u/.m3u8 file as a new playlist. Local songs outside the library are added to it;
 * online entries become online tracks. Returns the new playlist id.
 */
export async function importPlaylist(path?: string): Promise<string | null> {
  let r
  try { r = await window.nota.importPlaylist(path) } catch { notify('Could not read the playlist file.'); return null }
  if (!r) return null
  if (!r.items.length) { notify(`“${r.name}” has no songs that Nota can find.`); return null }
  const paths = r.items.filter((i) => i.path).map((i) => i.path!)
  const st0 = useStore.getState()
  let localTracks = st0.tracks
  if (st0.settings.hideShortTracks && paths.length) {
    try { localTracks = await window.nota.cachedTracks(st0.settings.folders, st0.settings.files, false) } catch { /* ignore */ }
  }
  const known = new Map(localTracks.filter((t) => t.path).map((t) => [t.path!.toLowerCase(), t]))
  const outside = paths.filter((p) => !known.has(p.toLowerCase()))
  if (outside.length) for (const t of await addFiles(outside)) if (t.path) known.set(t.path.toLowerCase(), t)
  const ids: number[] = []
  let missing = r.missing
  for (const it of r.items) {
    if (it.path) { const t = known.get(it.path.toLowerCase()); if (t) ids.push(t.id); else missing++ }
    else if (it.onlineId) {
      const t = await window.nota.onlineTrack(it.onlineId, it.title, it.artist, it.durationMs)
      const prev = useStore.getState().online[t.id]
      remember(prev ?? t)
      ids.push(t.id)
    }
  }
  const id = createPlaylist(freePlaylistName(r.name), ids)
  if (id) notify(`Imported “${r.name}”: ${ids.length} song${ids.length === 1 ? '' : 's'}${missing ? `, ${missing} not found` : ''}.`)
  return id
}

/** Imports a YouTube/YouTube Music or public Spotify playlist from its share URL. */
export async function importPlaylistUrl(url: string): Promise<string | null> {
  let r: { name: string; tracks: Track[] }
  try {
    r = await window.nota.importPlaylistUrl(url)
  } catch (e) {
    const msg = e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '') : ''
    notify(msg || 'Could not import playlist from that link.')
    return null
  }
  if (!r.tracks.length) { notify(`“${r.name}” has no tracks.`); return null }
  for (const t of r.tracks) remember(useStore.getState().online[t.id] ?? t)
  const id = createPlaylist(freePlaylistName(r.name), r.tracks.map((t) => t.id))
  if (id) notify(`Imported “${r.name}”: ${r.tracks.length} song${r.tracks.length === 1 ? '' : 's'}.`)
  return id
}

/* ---------- album / artist pages ---------- */
export const albumKey = (t: Track): string => `${t.album.trim().toLowerCase()}\0${(t.albumArtist?.trim() || t.artist).trim().toLowerCase()}`
export const artistKey = (name: string): string => name.toLowerCase()

export function openAlbum(t: Track): void {
  useStore.getState().set({ tab: 'library', lib: { view: 'albums', open: albumKey(t) } })
  document.querySelector('.content')?.scrollTo({ top: 0 })
}
export function openArtist(name: string): void {
  useStore.getState().set({ tab: 'library', lib: { view: 'artists', open: artistKey(name) } })
  document.querySelector('.content')?.scrollTo({ top: 0 })
}
