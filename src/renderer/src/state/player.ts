// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore, current, persist, remember, notify, moveItem, createPlaylist, freePlaylistName } from './store'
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

/* ---------- Web Audio graph ----------
 * element A ─ gain (normalization) ─┐
 * element B ─ gain (normalization) ─┴─ 10-band EQ ─ preamp ─ limiter ─ analyser ─ speakers
 * Volume and crossfade stay on the elements themselves.
 */
export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
export const EQ_PRESETS: Record<string, { name: string; gains: number[] }> = {
  flat: { name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass: { name: 'Bass boost', gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  treble: { name: 'Treble boost', gains: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] },
  vocal: { name: 'Vocal', gains: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1] },
  rock: { name: 'Rock', gains: [5, 4, 2, -1, -2, -1, 2, 3, 4, 4] },
  pop: { name: 'Pop', gains: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
  electronic: { name: 'Electronic', gains: [5, 4, 1, 0, -2, 1, 0, 2, 4, 5] },
  acoustic: { name: 'Acoustic', gains: [3, 3, 2, 1, 1, 1, 2, 3, 2, 1] },
  night: { name: 'Late night', gains: [-3, -2, 0, 1, 2, 2, 1, 0, -2, -3] }
}
let ctx: AudioContext | null = null
let analyser: AnalyserNode | null = null
let filters: BiquadFilterNode[] = []
let preamp: GainNode | null = null
let limiter: DynamicsCompressorNode | null = null
let qaOut: GainNode | null = null
const normGain = new Map<HTMLAudioElement, GainNode>()
function ensureGraph(): void {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return }
  try {
    ctx = new AudioContext()
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.82
    filters = EQ_BANDS.map((f, i) => {
      const b = ctx!.createBiquadFilter()
      b.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking'
      b.frequency.value = f; b.Q.value = 1.1; b.gain.value = 0
      return b
    })
    for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1])
    preamp = ctx.createGain()
    limiter = ctx.createDynamicsCompressor()
    qaOut = ctx.createGain()
    filters[filters.length - 1].connect(preamp).connect(limiter).connect(analyser).connect(qaOut).connect(ctx.destination)
    for (const el of [A, B]) {
      const g = ctx.createGain()
      ctx.createMediaElementSource(el).connect(g).connect(filters[0])
      normGain.set(el, g)
    }
    applyEq()
    setElementGain(active, current(st()))
  } catch { ctx = null; analyser = null }
}
export const getAnalyser = (): AnalyserNode | null => analyser
;(window as unknown as { __notaAnalyser: () => AnalyserNode | null }).__notaAnalyser = () => analyser

/** Applies the EQ settings (and switches the peak limiter on only when something can push the level up). */
export function applyEq(): void {
  if (!ctx || !preamp || !limiter) return
  const { eq, normalize } = st().settings
  const gains = eq.on ? eq.gains : EQ_BANDS.map(() => 0)
  const now = ctx.currentTime
  filters.forEach((f, i) => f.gain.setTargetAtTime(gains[i] ?? 0, now, 0.05))
  // Boosted bands would clip: pull the whole signal down by part of the largest boost.
  const boost = Math.max(0, ...gains)
  preamp.gain.setTargetAtTime(Math.pow(10, (-boost * 0.6) / 20), now, 0.05)
  const limit = eq.on || normalize
  limiter.threshold.value = limit ? -1.5 : 0
  limiter.knee.value = 0
  limiter.ratio.value = limit ? 20 : 1
  limiter.attack.value = 0.002
  limiter.release.value = 0.2
}
// QA harness only: route output to no device so automated runs stay silent.
;(window as unknown as { __notaSilence: () => void }).__notaSilence = () => { ensureGraph(); if (qaOut) qaOut.gain.value = 0 }
;(window as unknown as { __notaEq: () => unknown }).__notaEq = () => ({ bands: filters.map((f) => +f.gain.value.toFixed(2)), preamp: preamp?.gain.value, norm: [...normGain.values()].map((g) => +g.gain.value.toFixed(3)) })

/* ---------- volume normalization ---------- */
const TARGET_DB = -18 // same reference loudness as ReplayGain
const clampGain = (db: number): number => Math.max(-15, Math.min(8, db))
const measuring = new Set<number>()

/** Correction for a track in dB, or null when it is unknown (not measured yet / not measurable). */
function gainFor(t: Track): number | null {
  if (Number.isFinite(t.gainDb)) return clampGain(t.gainDb!)
  const m = st().gains[t.id]
  return Number.isFinite(m) ? m : null
}

function setElementGain(el: HTMLAudioElement, t: Track | null, ramp = false): void {
  const g = normGain.get(el)
  if (!g || !ctx) return
  const db = t && st().settings.normalize ? gainFor(t) ?? 0 : 0
  const v = Math.pow(10, db / 20)
  g.gain.cancelScheduledValues(ctx.currentTime)
  if (ramp) g.gain.setTargetAtTime(v, ctx.currentTime, 0.4)
  else g.gain.setValueAtTime(v, ctx.currentTime)
}

/** Re-applies normalization to whatever is loaded (after the setting changes). */
export function applyNormalization(): void {
  applyEq()
  const t = current(st())
  setElementGain(active, t, true)
  if (pre) {
    const pt = peekNext()
    if (pt && pt.id === pre.id) setElementGain(pre.el, pt)
  }
  if (t && st().settings.normalize) void measure(t).then(() => { const n = peekNext(); if (n) void measure(n) })
}

/**
 * Measures a local file's loudness (gated mean power of the first ~8 MB of decoded audio) and stores a correction
 * towards TARGET_DB, limited so the peak does not go far above full scale (the limiter catches the rest).
 */
async function measure(t: Track): Promise<void> {
  const uri = playableUri(t)
  if (!uri.startsWith('nota-file:') || gainFor(t) !== null || measuring.has(t.id)) return
  measuring.add(t.id)
  try {
    const decode = async (range: boolean): Promise<AudioBuffer> => {
      const res = await fetch(uri, range ? { headers: { Range: 'bytes=0-8388607' } } : {})
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const total = +(res.headers.get('Content-Range')?.split('/')[1] ?? res.headers.get('Content-Length') ?? 0)
      if (!range && total > 80e6) throw new Error('too big')
      const oc = new OfflineAudioContext(1, 1, 44100)
      return oc.decodeAudioData(await res.arrayBuffer())
    }
    // A partial file decodes for MP3/OGG/WAV; containers with the index at the end (some M4A) need the whole file.
    const buf = await decode(true).catch(() => decode(false))
    const sr = buf.sampleRate, block = Math.floor(sr * 0.4)
    const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c))
    const powers: number[] = []
    let peak = 0
    for (let i = 0; i + block <= buf.length; i += block) {
      let sum = 0
      for (const d of chans) for (let k = i; k < i + block; k++) { const x = d[k]; sum += x * x; const a = x < 0 ? -x : x; if (a > peak) peak = a }
      powers.push(sum / (block * chans.length))
    }
    const db = (p: number): number => 10 * Math.log10(p || 1e-12)
    const loud = powers.filter((p) => db(p) > -70)
    if (!loud.length) return
    const mean = loud.reduce((a, b) => a + b, 0) / loud.length
    const gated = loud.filter((p) => db(p) > db(mean) - 10)
    const level = db(gated.reduce((a, b) => a + b, 0) / (gated.length || 1))
    let gain = clampGain(TARGET_DB - level)
    if (peak > 0) gain = Math.min(gain, -20 * Math.log10(peak) + 3)
    const gains = { ...st().gains, [t.id]: +gain.toFixed(2) }
    st().set({ gains })
    if (current(st())?.id === t.id) setElementGain(active, t, true)
    if (pre?.id === t.id) setElementGain(pre.el, t)
    void persist()
  } catch { /* unsupported or unreadable: play as is */ } finally { measuring.delete(t.id) }
}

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
  clearTimeout(gapTimer); gapTimer = undefined
  if (t.isOnline && t.onlineId) window.nota.cancelResolves(t.onlineId) // stop resolving tracks the user already skipped
  const out = active
  // Gapless: the next song may already be loaded (and buffered) in the other element.
  const ready = pre && pre.id === t.id && pre.el === other() && !pre.el.error && pre.src === playableUri(t) ? pre.el : null
  pre = null
  const inc = ready ?? (crossfade && !out.paused ? other() : out)
  if (!crossfade || out.paused) { stopFade(); inc.volume = master() }
  if (inc !== ready) { inc.src = playableUri(t); inc.currentTime = 0 }
  setElementGain(inc, t)
  active = inc
  if (inc !== out && (!crossfade || out.paused)) out.pause()
  inc.play().catch(() => st().set({ playing: false }))
  if (inc !== out && crossfade && !out.paused) startFade(out, inc, Math.max(1, st().settings.crossfadeSec) * 1000)
  void publishMetadata(t)
  prefetchNext()
  if (st().settings.normalize) void measure(t).then(() => { const n = peekNext(); if (n) void measure(n) })
}

/* ---------- gapless ---------- */
let pre: { id: number; el: HTMLAudioElement; src: string } | null = null
let gapTimer: ReturnType<typeof setTimeout> | undefined
/** Shuffle pick made in advance (so the preloaded song is the one that really plays next). */
let planned: number | null = null

/** The track `next(true)` will play, without side effects (picks the shuffle target now). */
function peekNext(): Track | null {
  const { queue, index, repeat, shuffle, stopAfterTrack } = st()
  if (!queue.length || stopAfterTrack || repeat === 'one') return null
  if (shuffle && queue.length > 1) {
    if (planned == null || planned === index || played.has(planned)) {
      const pool = queue.map((_, i) => i).filter((i) => !played.has(i))
      if (!pool.length) return null // a new cycle: chosen when it starts
      planned = pool[Math.floor(Math.random() * pool.length)]
    }
    return queue[planned] ?? null
  }
  const n = index + 1 < queue.length ? index + 1 : repeat === 'all' ? 0 : -1
  return n >= 0 ? queue[n] : null
}

/** Loads the next song into the idle element shortly before the current one ends. */
function preloadNext(): void {
  const t = peekNext()
  if (!t || (pre && pre.id === t.id)) return
  if (t.isOnline && !st().offline[t.id]) return // streams are prefetched by the main process instead
  const el = other()
  if (fade) return
  const src = playableUri(t)
  el.src = src; el.currentTime = 0; el.volume = master()
  setElementGain(el, t)
  el.load()
  pre = { id: t.id, el, src }
}

/** Warms the stream URL of the next online track so the transition is instant. */
function prefetchNext(): void {
  const n = peekNext()
  if (n?.isOnline && n.onlineId && !st().offline[n.id]) window.nota.prefetch(n.onlineId)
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
const resetOrder = (index: number): void => { played = new Set([index]); history = []; planned = null; pre = null }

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
    n = planned != null && pool.includes(planned) ? planned : pool[Math.floor(Math.random() * pool.length)]
    planned = null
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
    // Gapless: buffer the next song ~20 s ahead, then switch on time instead of waiting for "ended" + loading.
    if (!cf && st().settings.gapless && isFinite(el.duration) && !el.paused) {
      const left = el.duration - el.currentTime
      if (left < 20) preloadNext()
      const t2 = current(st())
      const nxt = peekNext()
      if (left < 0.6 && !gapTimer && pre && nxt && pre.id === nxt.id && pre.el.readyState >= 3 && t2) {
        const id = t2.id
        gapTimer = setTimeout(() => { gapTimer = undefined; if (current(st())?.id === id && el === active && !el.paused && el.duration - el.currentTime < 1) next(true) }, Math.max(0, left * 1000 - 40))
      }
    }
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
  resetOrder(index)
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

/** Drag & drop in "Up next". `to` is the final position; the playing song keeps playing. */
export function moveInQueue(from: number, to: number): void {
  const { queue, index } = st()
  if (from < 0 || from >= queue.length) return
  const dest = Math.max(0, Math.min(to, queue.length - 1))
  if (from === dest) return
  const q = moveItem(queue, from, dest)
  const remap = (i: number): number => {
    if (i === from) return dest
    if (from < dest) return i > from && i <= dest ? i - 1 : i
    return i >= dest && i < from ? i + 1 : i
  }
  const ni = index >= 0 ? remap(index) : -1
  played = new Set([...played].map(remap))
  history = history.map(remap)
  if (planned != null) planned = remap(planned)
  st().set({ queue: q, index: ni })
  if (pre && peekNext()?.id !== pre.id) {
    pre = null
    clearTimeout(gapTimer); gapTimer = undefined
  }
  void persist()
}

/** Saves the current queue as a new playlist. */
export function saveQueueAsPlaylist(name?: string): string | null {
  const { queue } = st()
  if (!queue.length) return null
  queue.forEach(remember)
  const n = freePlaylistName(name || 'Queue')
  const id = createPlaylist(n, queue.map((t) => t.id))
  if (id) notify(`Saved the queue as “${n}”.`)
  return id
}
