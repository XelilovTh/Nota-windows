import { create } from 'zustand'
import type { Track } from '@shared/types'

export type Repeat = 'off' | 'all' | 'one'
export type ThemeMode = 'system' | 'light' | 'dark'
export interface Settings { themeMode: ThemeMode; hideShortTracks: boolean; folders: string[] }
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
  set: (p: Partial<State>) => void
}

export const useStore = create<State>((set) => ({
  tracks: [],
  settings: { themeMode: 'system', hideShortTracks: true, folders: [] },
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
  set: (p) => set(p)
}))

export const current = (s: State): Track | null => s.queue[s.index] ?? null

export async function persist(): Promise<void> {
  const s = useStore.getState()
  await window.nota.storeSet({
    settings: s.settings, favorites: s.favorites, playlists: s.playlists,
    shuffle: s.shuffle, repeat: s.repeat, volume: s.volume, stats: s.stats, recent: s.recent,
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
