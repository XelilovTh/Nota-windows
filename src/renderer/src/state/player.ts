import { useStore, current, persist, remember, notify } from './store'
import type { Track } from '@shared/types'

const audio = new Audio()
audio.preload = 'auto'

// Exposed for the QA harness (reads volume/currentTime); harmless in production.
;(window as unknown as { __notaAudio: HTMLAudioElement }).__notaAudio = audio

const st = () => useStore.getState()

/** Downloaded online tracks play from disk; everything else uses its own uri. */
function playableUri(t: Track): string {
  return (t.isOnline && st().offline[t.id]) || t.uri
}

function load(): void {
  const t = current(st())
  if (!t) return
  st().set({ recent: [t.id, ...st().recent.filter((x) => x !== t.id)].slice(0, 50) })
  audio.src = playableUri(t)
  audio.play().catch(() => st().set({ playing: false }))
  void publishMetadata(t)
  prefetchNext()
}

/** Warms the stream URL of the next online track so the transition is instant. */
function prefetchNext(): void {
  const { queue, index, offline, shuffle } = st()
  const n = shuffle ? undefined : queue[index + 1]
  if (n?.isOnline && n.onlineId && !offline[n.id]) window.nota.prefetch(n.onlineId)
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

/** Shuffle bookkeeping: indices already played in this cycle and the path taken (for Previous). */
let played = new Set<number>()
let history: number[] = []
const resetOrder = (index: number): void => { played = new Set([index]); history = [] }

export function playQueue(queue: Track[], index: number): void {
  queue.forEach(remember)
  resetOrder(index)
  st().set({ queue, index, durationMs: queue[index]?.durationMs ?? 0 })
  load()
}

export function toggle(): void {
  if (!audio.src) return
  if (audio.paused) void audio.play()
  else audio.pause()
}

export function next(auto = false): void {
  const { queue, index, repeat, shuffle, stopAfterTrack } = st()
  if (!queue.length) return
  if (auto && stopAfterTrack) { st().set({ stopAfterTrack: false }); audio.pause(); return }
  if (auto && repeat === 'one') { audio.currentTime = 0; void audio.play(); return }
  let n: number
  if (shuffle && queue.length > 1) {
    let pool = queue.map((_, i) => i).filter((i) => !played.has(i))
    if (!pool.length) {
      if (repeat !== 'all' && auto) { st().set({ playing: false }); return }
      played = new Set([index])
      pool = queue.map((_, i) => i).filter((i) => i !== index)
    }
    n = pool[Math.floor(Math.random() * pool.length)]
  } else {
    n = index + 1
    if (n >= queue.length) {
      if (repeat === 'all' || !auto) n = 0
      else { st().set({ playing: false }); return }
    }
  }
  history.push(index); played.add(n)
  st().set({ index: n })
  load()
}

export function prev(): void {
  const { index, shuffle } = st()
  if (audio.currentTime > 3) { audio.currentTime = 0; return }
  const back = shuffle ? history.pop() : index - 1
  if (back === undefined || back < 0) { audio.currentTime = 0; return }
  st().set({ index: back })
  load()
}

export function seek(ms: number): void { audio.currentTime = ms / 1000 }
let volTimer: ReturnType<typeof setTimeout> | undefined
export function setVolume(v: number): void {
  audio.volume = v; st().set({ volume: v })
  clearTimeout(volTimer); volTimer = setTimeout(() => void persist(), 400)
}
/** Applies the saved volume to the audio element (the store only holds the number). */
export function applyVolume(): void { audio.volume = st().volume }

audio.addEventListener('play', () => { st().set({ playing: true }); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing' })
audio.addEventListener('pause', () => { st().set({ playing: false }); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused' })
audio.addEventListener('ended', () => next(true))
audio.addEventListener('error', () => {
  const t = current(st())
  st().set({ playing: false })
  if (t) notify(t.isOnline ? `Can't stream “${t.title}”. Check your connection or update yt-dlp.` : `Can't play “${t.title}”.`)
})
let lastTick = 0
let lastSave = 0
let lastPos = 0
audio.addEventListener('timeupdate', () => {
  const now = performance.now()
  const t = current(st())
  const delta = now - lastTick
  if (t && !audio.paused && lastTick && delta < 1500) {
    const stats = st().stats
    st().set({ stats: { ...stats, [t.id]: (stats[t.id] ?? 0) + delta } })
  }
  lastTick = now
  st().set({ positionMs: audio.currentTime * 1000 })
  if ('mediaSession' in navigator && isFinite(audio.duration) && now - lastPos > 1000) {
    lastPos = now
    try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate }) } catch { /* not ready */ }
  }
  if (now - lastSave > 10_000) { lastSave = now; void persist() }
})
audio.addEventListener('pause', () => { lastTick = 0; void persist() })

/** Restores the last queue paused at the saved position (no autoplay). */
export function restore(tracks: Track[]): void {
  const r = st().resume
  if (!r) return
  const byId = new Map(tracks.map((t) => [t.id, t]))
  const queue = r.ids.map((id) => byId.get(id)).filter((t): t is Track => !!t)
  if (!queue.length) return
  const index = Math.min(Math.max(0, r.index), queue.length - 1)
  const t = queue[index]
  st().set({ queue, index, positionMs: r.positionMs, durationMs: t.durationMs })
  audio.src = playableUri(t)
  audio.addEventListener('loadedmetadata', () => { audio.currentTime = r.positionMs / 1000 }, { once: true })
  void publishMetadata(t)
}
audio.addEventListener('durationchange', () => {
  if (isFinite(audio.duration)) st().set({ durationMs: audio.duration * 1000 })
})

/** Hardware media keys and the Windows media overlay go through the Media Session API only (one path, no double toggles). */
export function initMediaKeys(): void {
  if (!('mediaSession' in navigator)) return
  const m = navigator.mediaSession
  m.setActionHandler('play', () => { if (audio.paused) toggle() })
  m.setActionHandler('pause', () => { if (!audio.paused) toggle() })
  m.setActionHandler('nexttrack', () => next())
  m.setActionHandler('previoustrack', prev)
  m.setActionHandler('seekto', (d) => { if (d.seekTime != null) audio.currentTime = d.seekTime })
}

export function pause(): void { audio.pause() }
export function addToQueue(t: Track, playNext = false): void {
  const { queue, index } = st()
  remember(t)
  const q = [...queue]
  q.splice(playNext ? index + 1 : q.length, 0, t)
  resetOrder(Math.max(index, 0))
  st().set({ queue: q })
  if (index < 0) { st().set({ index: 0 }); load() }
}
export function jumpTo(i: number): void { history.push(st().index); played.add(i); st().set({ index: i }); load() }

export function removeFromQueue(i: number): void {
  const { queue, index } = st()
  if (i === index) return
  const q = queue.filter((_, k) => k !== i)
  resetOrder(i < index ? index - 1 : index)
  st().set({ queue: q, index: i < index ? index - 1 : index })
}

/** Drops everything except the current track. */
export function clearUpcoming(): void {
  const { queue, index } = st()
  if (index < 0) return
  resetOrder(0)
  st().set({ queue: [queue[index]], index: 0 })
}
