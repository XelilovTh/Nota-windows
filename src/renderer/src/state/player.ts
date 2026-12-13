import { useStore, current } from './store'
import type { Track } from '@shared/types'

const audio = new Audio()
audio.preload = 'auto'

const st = () => useStore.getState()

function load(): void {
  const t = current(st())
  if (!t) return
  audio.src = t.uri
  audio.play().catch(() => st().set({ playing: false }))
  void publishMetadata(t)
}

let artBlob: string | null = null
/** SMTC / media overlay only accepts http, data or blob artwork, so local covers are re-exposed as a blob URL. */
async function publishMetadata(t: Track): Promise<void> {
  if (!('mediaSession' in navigator)) return
  const base = { title: t.title, artist: t.artist, album: t.album }
  navigator.mediaSession.metadata = new MediaMetadata(base)
  if (!t.artworkUrl) return
  try {
    const blob = await (await fetch(t.artworkUrl)).blob()
    if (current(st())?.id !== t.id) return
    if (artBlob) URL.revokeObjectURL(artBlob)
    artBlob = URL.createObjectURL(blob)
    navigator.mediaSession.metadata = new MediaMetadata({ ...base, artwork: [{ src: artBlob, sizes: '512x512', type: blob.type }] })
  } catch { /* cover is optional */ }
}

export function playQueue(queue: Track[], index: number): void {
  st().set({ queue, index, durationMs: queue[index]?.durationMs ?? 0 })
  load()
}

export function toggle(): void {
  if (!audio.src) return
  if (audio.paused) void audio.play()
  else audio.pause()
}

export function next(auto = false): void {
  const { queue, index, repeat, shuffle } = st()
  if (!queue.length) return
  if (auto && repeat === 'one') { audio.currentTime = 0; void audio.play(); return }
  let n = shuffle ? Math.floor(Math.random() * queue.length) : index + 1
  if (n >= queue.length) {
    if (repeat === 'all' || !auto) n = 0
    else { st().set({ playing: false }); return }
  }
  st().set({ index: n })
  load()
}

export function prev(): void {
  const { queue, index } = st()
  if (audio.currentTime > 3 || index <= 0) { audio.currentTime = 0; return }
  st().set({ index: index - 1 })
  load()
}

export function seek(ms: number): void { audio.currentTime = ms / 1000 }
export function setVolume(v: number): void { audio.volume = v; st().set({ volume: v }) }

audio.addEventListener('play', () => st().set({ playing: true }))
audio.addEventListener('pause', () => st().set({ playing: false }))
audio.addEventListener('ended', () => next(true))
audio.addEventListener('timeupdate', () => st().set({ positionMs: audio.currentTime * 1000 }))
audio.addEventListener('durationchange', () => {
  if (isFinite(audio.duration)) st().set({ durationMs: audio.duration * 1000 })
})

export function initMediaKeys(): void {
  window.nota.onMedia((c) => { if (c === 'toggle') toggle(); else if (c === 'next') next(); else prev() })
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', toggle)
    navigator.mediaSession.setActionHandler('pause', toggle)
    navigator.mediaSession.setActionHandler('nexttrack', () => next())
    navigator.mediaSession.setActionHandler('previoustrack', prev)
  }
}

export function pause(): void { audio.pause() }
export function addToQueue(t: Track, playNext = false): void {
  const { queue, index } = st()
  const q = [...queue]
  q.splice(playNext ? index + 1 : q.length, 0, t)
  st().set({ queue: q })
  if (index < 0) { st().set({ index: 0 }); load() }
}
export function jumpTo(i: number): void { st().set({ index: i }); load() }
