// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore, current, persist, remember, notify } from './store'
import type { Track } from '@shared/types'

/*
 * Two <audio> elements let the next track fade in while the previous one fades out (crossfade).
 * Both feed one AnalyserNode (spectrum for the visualizer); `crossOrigin` is required for that, and both custom
 * protocols answer with CORS headers.
 */
const mk = (): HTMLAudioElement => { const a = new Audio(); a.preload = 'auto'; a.crossOrigin = 'anonymous'; return a }
const A = mk()
const B = mk()
let active = A
const other = (): HTMLAudioElement => (active === A ? B : A)

// Exposed for the QA harness (reads volume/currentTime); harmless in production.
;(window as unknown as { __notaAudio: () => HTMLAudioElement }).__notaAudio = () => active

const st = () => useStore.getState()
const master = (): number => st().volume

/* ---------- Web Audio graph (spectrum only; playback itself is unchanged) ---------- */
let ctx: AudioContext | null = null
let analyser: AnalyserNode | null = null
function ensureGraph(): void {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return }
  try {
    ctx = new AudioContext()
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.82
    for (const el of [A, B]) ctx.createMediaElementSource(el).connect(analyser)
    analyser.connect(ctx.destination)
  } catch { ctx = null; analyser = null }
}
export const getAnalyser = (): AnalyserNode | null => analyser
;(window as unknown as { __notaAnalyser: () => AnalyserNode | null }).__notaAnalyser = () => analyser

/** Downloaded online tracks play from disk; everything else uses its own uri. */
function playableUri(t: Track): string {
  return (t.isOnline && st().offline[t.id]) || t.uri
}

/* ---------- crossfade ---------- */
let fade: { out: HTMLAudioElement; inc: HTMLAudioElement } | null = null
let fadeRaf = 0

function stopFade(): void {
  cancelAnimationFrame(fadeRaf)
  if (fade) { fade.out.pause(); fade = null }
  A.volume = master(); B.volume = master()
}

function startFade(out: HTMLAudioElement, inc: HTMLAudioElement, ms: number): void {
  stopFade()
  fade = { out, inc }
  inc.volume = 0
  const t0 = performance.now()
  const step = (): void => {
    if (!fade || fade.inc !== inc) return
    const p = Math.min(1, (performance.now() - t0) / ms)
    const m = master()
    inc.volume = m * Math.sin((p * Math.PI) / 2) // equal-power curves keep perceived loudness steady
    out.volume = m * Math.cos((p * Math.PI) / 2)
    if (p < 1) fadeRaf = requestAnimationFrame(step)
    else { out.pause(); fade = null; A.volume = m; B.volume = m }
  }
  fadeRaf = requestAnimationFrame(step)
}

function load(crossfade = false): void {
  const t = current(st())
  if (!t) return
  ensureGraph()
  listen = { id: t.id, ms: 0, counted: false }
  if (t.isOnline && t.onlineId) window.nota.cancelResolves(t.onlineId) // stop resolving tracks the user already skipped
  const out = active
  const inc = crossfade && !out.paused ? other() : out
  if (inc === out) { stopFade(); out.volume = master() }
  inc.src = playableUri(t)
  inc.currentTime = 0
  active = inc
  inc.play().catch(() => st().set({ playing: false }))
  if (inc !== out) startFade(out, inc, Math.max(1, st().settings.crossfadeSec) * 1000)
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
  if (!active.src) return
  ensureGraph()
  if (active.paused) void active.play()
  else { if (fade) stopFade(); active.pause() } // finishing the fade first: otherwise the outgoing track would keep playing
}

/** `auto` = the track ended / crossfade point reached (not a user skip); `fade` = overlap with the next track. */
export function next(auto = false, fadeNext = false): void {
  const { queue, index, repeat, shuffle, stopAfterTrack } = st()
  if (!queue.length) return
  if (auto && stopAfterTrack) { st().set({ stopAfterTrack: false }); active.pause(); return }
  if (auto && repeat === 'one') { active.currentTime = 0; void active.play(); return }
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
  load(fadeNext)
}

export function prev(): void {
  const { index, shuffle } = st()
  if (active.currentTime > 3) { active.currentTime = 0; return }
  const back = shuffle ? history.pop() : index - 1
  if (back === undefined || back < 0) { active.currentTime = 0; return }
  st().set({ index: back })
  load()
}

export function seek(ms: number): void { active.currentTime = ms / 1000 }

let volTimer: ReturnType<typeof setTimeout> | undefined
export function setVolume(v: number): void {
  st().set({ volume: v })
  if (!fade) { A.volume = v; B.volume = v }
  clearTimeout(volTimer); volTimer = setTimeout(() => void persist(), 400)
}
let preMute = 0
/** Mute / unmute (remembers the previous level). */
export function toggleMute(): void {
  const v = master()
  if (v > 0) { preMute = v; setVolume(0) } else setVolume(preMute || 0.7)
}
export function seekBy(sec: number): void {
  if (!isFinite(active.duration)) return
  active.currentTime = Math.min(Math.max(0, active.currentTime + sec), active.duration)
}
export function volumeBy(delta: number): void { setVolume(Math.min(1, Math.max(0, +(master() + delta).toFixed(2)))) }

/** Applies the saved volume to the audio elements (the store only holds the number). */
export function applyVolume(): void { A.volume = master(); B.volume = master() }

/* ---------- element events (only the active element drives the UI) ---------- */
let retry = { id: 0, n: 0 }
let skips = 0 // consecutive unplayable tracks skipped automatically
/** Listening time of the current track: it joins "Recently played" only after ~10 s (or half of a very short track). */
let listen = { id: 0, ms: 0, counted: false }
let lastTick = 0
let lastSave = 0
let lastPos = 0
for (const el of [A, B]) {
  const mine = (): boolean => el === active
  el.addEventListener('play', () => { if (!mine()) return; st().set({ playing: true }); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing' })
  el.addEventListener('pause', () => {
    if (!mine()) return
    st().set({ playing: false }); lastTick = 0; void persist()
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'
  })
  el.addEventListener('ended', () => { if (mine()) next(true) })
  el.addEventListener('playing', () => { if (mine()) { retry = { id: 0, n: 0 }; skips = 0 } })
  for (const ev of ['loadstart', 'waiting']) el.addEventListener(ev, () => { if (mine()) st().set({ buffering: true }) })
  for (const ev of ['playing', 'canplay', 'error', 'emptied', 'pause']) el.addEventListener(ev, () => { if (mine() && (ev !== 'pause' || el.readyState >= 3)) st().set({ buffering: false }) })
  el.addEventListener('error', () => {
    if (!mine()) return
    const t = current(st())
    // Streams can fail transiently (network blip, slow first resolve): retry twice before bothering the user.
    if (t?.isOnline && !st().offline[t.id]) {
      if (retry.id !== t.id) retry = { id: t.id, n: 0 }
      if (retry.n < 2) {
        retry.n++
        const id = t.id
        setTimeout(() => { if (el === active && current(st())?.id === id) { el.src = playableUri(t); void el.play().catch(() => {}) } }, 1200 * retry.n)
        return
      }
    }
    st().set({ playing: false })
    if (t) notify(t.isOnline ? `Can't stream “${t.title}”. Check your connection or update yt-dlp.` : t.path ? `Can't play “${t.title}” (file missing or damaged).` : `Can't play “${t.title}”.`)
    const { queue, index } = st()
    if (t && skips < 3 && index + 1 < queue.length) { skips++; setTimeout(() => { if (current(st())?.id === t.id) next(true) }, 900) }
  })
  el.addEventListener('durationchange', () => { if (mine() && isFinite(el.duration)) st().set({ durationMs: el.duration * 1000 }) })
  el.addEventListener('timeupdate', () => {
    if (!mine()) return
    const now = performance.now()
    const t = current(st())
    const delta = now - lastTick
    if (t && !el.paused && lastTick && delta < 1500) {
      const stats = st().stats
      st().set({ stats: { ...stats, [t.id]: (stats[t.id] ?? 0) + delta } })
      if (listen.id === t.id) {
        listen.ms += delta
        if (!listen.counted && listen.ms >= Math.min(10_000, t.durationMs * 0.5 || 10_000)) {
          listen.counted = true
          st().set({ recent: [t.id, ...st().recent.filter((x) => x !== t.id)].slice(0, 50) })
        }
      }
    }
    lastTick = now
    st().set({ positionMs: el.currentTime * 1000 })
    if ('mediaSession' in navigator && isFinite(el.duration) && now - lastPos > 1000) {
      lastPos = now
      try { navigator.mediaSession.setPositionState({ duration: el.duration, position: Math.min(el.currentTime, el.duration), playbackRate: el.playbackRate }) } catch { /* not ready */ }
    }
    if (now - lastSave > 10_000) { lastSave = now; void persist() }
    // Start the crossfade when the remaining time reaches the configured overlap.
    const cf = st().settings.crossfadeSec
    const { repeat, stopAfterTrack, queue, index, shuffle } = st()
    if (cf > 0 && !fade && !stopAfterTrack && repeat !== 'one' && isFinite(el.duration) && el.duration > cf * 2 && el.duration - el.currentTime <= cf && hasNextTrack(queue.length, index, shuffle, repeat)) next(true, true)
  })
}

/** True when `next(true)` would really start another track (not end the queue). */
function hasNextTrack(len: number, index: number, shuffle: boolean, repeat: string): boolean {
  if (repeat === 'all') return len > 0
  if (len < 2) return false
  return shuffle ? played.size < len : index + 1 < len
}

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
  active.src = playableUri(t)
  active.addEventListener('loadedmetadata', () => { active.currentTime = r.positionMs / 1000 }, { once: true })
  void publishMetadata(t)
}

/** Hardware media keys and the Windows media overlay go through the Media Session API only (one path, no double toggles). */
export function initMediaKeys(): void {
  // Commands from the tray menu / mini player window.
  window.nota.onMedia((c) => { if (c === 'toggle') toggle(); else if (c === 'next') next(); else if (c === 'prev') prev() })
  if (!('mediaSession' in navigator)) return
  const m = navigator.mediaSession
  m.setActionHandler('play', () => { if (active.paused) toggle() })
  m.setActionHandler('pause', () => { if (!active.paused) toggle() })
  m.setActionHandler('nexttrack', () => next())
  m.setActionHandler('previoustrack', prev)
  m.setActionHandler('seekto', (d) => { if (d.seekTime != null) active.currentTime = d.seekTime })
}

export function pause(): void { A.pause(); B.pause() }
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
