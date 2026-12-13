// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'crypto'
import { createWriteStream } from 'fs'
import { mkdir, rename, unlink, copyFile, stat, readdir, utimes, readFile, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { execFile, type ChildProcess } from 'child_process'
import { join } from 'path'
import { app } from 'electron'
import { serveFile } from './files'
import type { Track } from '../shared/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
let ytP: Promise<any> | null = null
async function yt(): Promise<any> {
  if (!ytP) {
    ytP = (async () => {
      const { Innertube, UniversalCache } = await import('youtubei.js')
      return Innertube.create({ cache: new UniversalCache(false), generate_session_locally: true })
    })()
    ytP.catch(() => { ytP = null })
  }
  return ytP
}

export const onlineUri = (id: string): string => 'nota-online:///' + encodeURIComponent(id)

// Online ids are negative so they never collide with local (positive) ids, like on Android.
export function onlineTrackId(videoId: string): number {
  return -parseInt(createHash('sha1').update(videoId).digest('hex').slice(0, 10), 16)
}

const bigArt = (u?: string): string | null => (u ? u.replace(/=w\d+-h\d+/, '=w544-h544') : null)

export function toTrack(it: any): Track | null {
  const videoId: string | undefined = it?.id
  if (!videoId) return null
  return {
    id: onlineTrackId(videoId),
    uri: onlineUri(videoId),
    title: it.title?.toString?.() ?? it.title ?? 'Unknown',
    artist: (it.artists ?? it.author ? (it.artists?.map((a: any) => a.name).join(', ') || it.author?.name) : '') || 'Unknown artist',
    album: it.album?.name ?? 'YouTube Music',
    durationMs: Math.round((it.duration?.seconds ?? 0) * 1000),
    folder: 'Online',
    isOnline: true,
    onlineId: videoId,
    artworkUrl: bigArt(it.thumbnails?.[0]?.url ?? it.thumbnail?.contents?.[0]?.url)
  }
}

/** Starts the (slow) Innertube session in the background so the first search/play is not paying for it. */
export function warmup(): void { yt().catch(() => {}) }

export async function searchOnline(query: string): Promise<Track[]> {
  const q = query.trim()
  if (!q) return []
  const r = await Promise.race([
    (await yt()).music.search(q, { type: 'song' }),
    new Promise<never>((_, bad) => setTimeout(() => bad(new Error('search timeout')), 15_000))
  ])
  const items: any[] = r.songs?.contents ?? []
  return items.map(toTrack).filter((t): t is Track => !!t)
}

/* ---- yt-dlp: stream URL resolver ----
 * YouTube now withholds everything past the first ~1 MiB from clients that lack a PO token, which breaks youtubei.js
 * streams. yt-dlp keeps pace with these changes, so it resolves the URL; youtubei.js is only used for search. */
const exe = 'yt-dlp.exe'
const userBin = (): string => join(app.getPath('userData'), 'bin', exe)
const bundledBin = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'bin', exe) : join(app.getAppPath(), 'resources', 'bin', exe)

/** Prefers the self-updated copy in userData, then the bundled one, then PATH. */
export async function ytDlpPath(): Promise<string> {
  if (existsSync(userBin())) return userBin()
  if (existsSync(bundledBin())) {
    await mkdir(join(app.getPath('userData'), 'bin'), { recursive: true })
    await copyFile(bundledBin(), userBin())
    return userBin()
  }
  return 'yt-dlp'
}

const procs = new Map<string, ChildProcess>()

function run(bin: string, args: string[], timeout: number, key?: string): Promise<string> {
  return new Promise((ok, bad) => {
    const child = execFile(bin, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, out, errOut) => {
      if (key && procs.get(key) === child) procs.delete(key)
      err ? bad(new Error((errOut || err.message).toString().split(/\r?\n/).filter((l) => /ERROR/.test(l))[0] ?? err.message)) : ok(out.toString())
    })
    if (key) procs.set(key, child)
  })
}

/** Kills yt-dlp runs for every track except `keepId`: the user moved on, so those results are no longer wanted. */
export function cancelResolves(keepId: string): void {
  for (const [k, c] of procs) if (k !== keepId) { c.kill(); procs.delete(k) }
}

/** Self-updates the userData copy at most once a week (YouTube breaks extractors regularly). */
export async function maybeUpdateYtDlp(): Promise<void> {
  try {
    const bin = await ytDlpPath()
    if (bin === 'yt-dlp') return
    const age = Date.now() - (await stat(bin)).mtimeMs
    if (age < 7 * 24 * 3600_000) return
    await run(bin, ['-U'], 120_000)
  } catch { /* offline or locked: try again next launch */ }
}

// At most 3 yt-dlp processes at once so hover/queue prefetching can't starve an actual play request.
let active = 0
const waiting: (() => void)[] = []
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 3) await new Promise<void>((r) => waiting.push(r))
  active++
  try { return await fn() } finally { active--; waiting.shift()?.() }
}

/** Fire-and-forget: warms the URL cache so playback can start without the ~2.6 s yt-dlp wait. */
export function prefetchStream(videoId: string): void {
  resolveStream(videoId).catch(() => {})
}

const urlCache = new Map<string, { url: string; exp: number }>()
const pending = new Map<string, Promise<string>>()

/* ---- Charts (Deezer) ----
 * Entries carry clean metadata but no stream. Their onlineId is "q:<artist> - <title>"; the YouTube video is only
 * looked up (and cached) when the track is actually played, prefetched or downloaded. */
const norm = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()
const qMatches = new Map<string, string>()
const qFile = (): string => join(app.getPath('userData'), 'chart-matches.json')
let qLoaded: Promise<void> | null = null
/** Chart-entry -> video id matches survive restarts, so a known song skips the search step (~1-3 s). */
function loadMatches(): Promise<void> {
  return (qLoaded ??= readFile(qFile(), 'utf8').then((t) => { for (const [k, v] of Object.entries(JSON.parse(t) as Record<string, string>)) qMatches.set(k, v) }).catch(() => {}))
}
async function saveMatches(): Promise<void> {
  const entries = [...qMatches.entries()].slice(-2000)
  await writeFile(qFile(), JSON.stringify(Object.fromEntries(entries))).catch(() => {})
}

export function chartOnlineId(artist: string, title: string): string { return `q:${artist} - ${title}` }

function score(c: Track, artist: string, title: string, durMs: number): number {
  const ct = norm(c.title), tt = norm(title), ca = norm(c.artist), ta = norm(artist.split(',')[0])
  let sc = 0
  if (ct === tt) sc += 4; else if (ct.includes(tt) || tt.includes(ct)) sc += 2
  if (ca.includes(ta) || ta.includes(ca)) sc += 3
  if (durMs && c.durationMs && Math.abs(c.durationMs - durMs) <= 5000) sc += 2
  if (/live|karaoke|instrumental|cover|remix|slowed|sped/.test(ct) && !/live|karaoke|instrumental|cover|remix|slowed|sped/.test(tt)) sc -= 3
  return sc
}

/** Maps a chart entry ("q:" id) to the best-matching YouTube Music video id. Plain video ids pass through. */
export async function realVideoId(id: string, durMs = 0): Promise<string> {
  if (!id.startsWith('q:')) return id
  await loadMatches()
  const hit = qMatches.get(id)
  if (hit) return hit
  const [artist, ...rest] = id.slice(2).split(' - ')
  const title = rest.join(' - ')
  const cands = await searchOnline(`${artist} ${title}`)
  const best = cands.map((c) => ({ c, s: score(c, artist, title, durMs) })).sort((a, b) => b.s - a.s)[0]
  if (!best?.c.onlineId) throw new Error(`No match for ${id}`)
  qMatches.set(id, best.c.onlineId)
  void saveMatches()
  return best.c.onlineId
}

export async function topCharts(genreId: number): Promise<Track[]> {
  const r = await fetch(`https://api.deezer.com/chart/${genreId}/tracks?limit=100`, { signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(`Deezer HTTP ${r.status}`)
  const j: any = await r.json()
  if (j.error) throw new Error(j.error.message ?? 'Deezer error')
  const seen = new Set<string>()
  const out: Track[] = []
  for (const it of j.data ?? []) {
    const title = String(it.title ?? '').trim(), artist = String(it.artist?.name ?? '').trim()
    if (!title || !artist) continue
    const oid = chartOnlineId(artist, title)
    if (seen.has(oid)) continue
    seen.add(oid)
    out.push({
      id: onlineTrackId(oid), uri: onlineUri(oid), title, artist, album: it.album?.title || 'Online',
      durationMs: Math.max(0, +it.duration || 0) * 1000, folder: 'Online', isOnline: true, onlineId: oid,
      artworkUrl: it.album?.cover_big || it.album?.cover_medium || null
    })
  }
  return out
}

export function resolveStream(id: string, fresh = false): Promise<string> {
  const videoId = id
  const hit = urlCache.get(videoId)
  if (hit && !fresh && hit.exp > Date.now()) return Promise.resolve(hit.url)
  const inflight = pending.get(videoId)
  if (inflight) return inflight
  const p = (async () => {
    const real = await realVideoId(videoId)
    const bin = await ytDlpPath()
    // One retry: the first run of a freshly copied yt-dlp.exe can be slow (antivirus scan) or fail transiently.
    const args = ['-g', '-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', `https://www.youtube.com/watch?v=${real}`]
    let out: string
    try { out = await limited(() => run(bin, args, 40_000, videoId)) } catch (e) { if (!procs.has(videoId) && /killed|SIGTERM/i.test(String(e))) throw e; out = await limited(() => run(bin, args, 40_000, videoId)) }
    const url = out.split(/\r?\n/).find((l) => l.startsWith('http'))
    if (!url) throw new Error('yt-dlp returned no URL')
    urlCache.set(videoId, { url, exp: Date.now() + 90 * 60_000 })
    return url
  })().finally(() => pending.delete(videoId))
  pending.set(videoId, p)
  return p
}

/* ---- stream cache: whole tracks are kept on disk (LRU by modification time) up to a size limit ---- */
let cacheLimit = 500 * 1024 * 1024
export const setCacheLimitMb = (mb: number): void => { cacheLimit = Math.max(0, mb) * 1024 * 1024; void evictCache() }
const cacheDir = (): string => join(app.getPath('userData'), 'stream-cache')
const cacheFile = (vid: string): string => join(cacheDir(), `${vid}.m4a`)
const caching = new Set<string>()

async function listCache(): Promise<{ name: string; size: number; mtime: number }[]> {
  try {
    const names = (await readdir(cacheDir())).filter((n) => n.endsWith('.m4a'))
    return (await Promise.all(names.map(async (name) => { const s = await stat(join(cacheDir(), name)); return { name, size: s.size, mtime: s.mtimeMs } })))
  } catch { return [] }
}

export async function evictCache(): Promise<void> {
  const files = (await listCache()).sort((a, b) => a.mtime - b.mtime)
  let total = files.reduce((n, f) => n + f.size, 0)
  for (const f of files) {
    if (total <= cacheLimit) break
    await unlink(join(cacheDir(), f.name)).catch(() => {}); total -= f.size
  }
}
export async function cacheStats(): Promise<{ bytes: number; files: number }> {
  const f = await listCache()
  return { bytes: f.reduce((n, x) => n + x.size, 0), files: f.length }
}
export async function clearCache(): Promise<void> {
  for (const f of await listCache()) await unlink(join(cacheDir(), f.name)).catch(() => {})
}

/** Fetches the whole track once (fast: ranged requests are ~0.4 s per track) so replays and seeks are served from disk. */
async function cacheInBackground(vid: string, url: string): Promise<void> {
  if (cacheLimit <= 0 || caching.has(vid) || existsSync(cacheFile(vid))) return
  caching.add(vid)
  try {
    await mkdir(cacheDir(), { recursive: true })
    const up = await fetch(url, { headers: { Range: 'bytes=0-' } })
    if (!up.ok || !up.body) return
    const tmp = cacheFile(vid) + '.part'
    const out = createWriteStream(tmp)
    const reader = up.body.getReader()
    for (;;) { const { done, value } = await reader.read(); if (done) break; await new Promise<void>((ok, bad) => out.write(value, (e) => (e ? bad(e) : ok()))) }
    await new Promise<void>((ok) => out.end(ok))
    await rename(tmp, cacheFile(vid))
    void evictCache()
  } catch { /* best effort */ } finally { caching.delete(vid) }
}

/** Serves from the disk cache when present, else proxies a Range request to the CDN (refreshing the URL once if expired). */
export async function proxyStream(id: string, range: string | null): Promise<Response> {
  let vid: string
  try { vid = await realVideoId(id) } catch { return new Response('No match', { status: 404 }) }
  if (existsSync(cacheFile(vid))) {
    const now = new Date(); void utimes(cacheFile(vid), now, now).catch(() => {})
    return serveFile(cacheFile(vid), range, 'audio/mp4')
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const url = await resolveStream(id, attempt > 0)
    // An explicit Range is mandatory: unranged requests are throttled to ~28 KB/s (measured), ranged ones are not.
    const up = await fetch(url, { headers: { Range: range ?? 'bytes=0-' } })
    if (up.status === 403 || up.status === 410) { urlCache.delete(id); continue }
    const h = new Headers()
    for (const k of ['content-type', 'content-length', 'content-range']) {
      const v = up.headers.get(k); if (v) h.set(k, v)
    }
    h.set('accept-ranges', 'bytes')
    h.set('access-control-allow-origin', '*')
    const status = !range && up.status === 206 ? 200 : up.status
    if (status === 200) h.delete('content-range')
    if (up.ok) void cacheInBackground(vid, url)
    return new Response(up.body, { status, headers: h })
  }
  return new Response('Stream unavailable', { status: 502 })
}

/** Downloads a whole track to `dir`. Returns the saved file path. */
export async function downloadTrack(videoId: string, dir: string, onProgress: (pct: number) => void): Promise<string> {
  await mkdir(dir, { recursive: true })
  const file = join(dir, `${await realVideoId(videoId)}.m4a`)
  const tmp = file + '.part'
  const out = createWriteStream(tmp)
  try {
    const res = await proxyStream(videoId, null)
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    const total = +(res.headers.get('content-length') ?? 0)
    let got = 0
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      await new Promise<void>((ok, bad) => out.write(value, (e) => (e ? bad(e) : ok())))
      got += value.length
      if (total) onProgress(Math.min(99, Math.round((got / total) * 100)))
    }
    await new Promise<void>((ok) => out.end(ok))
    await rename(tmp, file)
    onProgress(100)
    return file
  } catch (e) {
    out.destroy(); await unlink(tmp).catch(() => {})
    throw e
  }
}

/* ---- background music video resolver (experimental, silent MP4 stream synced to NowPlaying) ---- */
const videoUrlCache = new Map<string, { url: string | null; exp: number }>()
const videoPending = new Map<string, Promise<string | null>>()

function scoreMusicVideo(it: any, artist: string, title: string, durationMs: number): number {
  const vTitle = String(it?.title?.text ?? it?.title?.toString?.() ?? '')
  const vAuthor = String(it?.author?.name ?? '')
  const vt = norm(vTitle), tt = norm(title), va = norm(vAuthor), ta = norm(artist.split(',')[0])
  if (!vt || !tt) return -10
  let sc = 0
  if (vt.includes(tt)) sc += 4
  if (ta && (va.includes(ta) || vt.includes(ta))) sc += 3
  if (/official\s*(music\s*)?video|music\s*video|m\/v|\bmv\b/i.test(vTitle)) sc += 3
  const badRe = /lyric|lyrics|karaoke|instrumental|cover|remix|reaction|review|live|concert|teaser|trailer|shorts|slowed|reverb|8d|1 hour|loop/i
  if (badRe.test(vTitle) && !badRe.test(title)) sc -= 5
  const sec = Number(it?.duration?.seconds ?? 0)
  if (durationMs > 0 && sec > 0) {
    const diff = Math.abs(sec * 1000 - durationMs)
    if (diff <= 15_000) sc += 3
    else if (diff <= 35_000) sc += 1
    else if (diff > 60_000) sc -= 6
  }
  return sc
}

/** Finds a matching official music video on YouTube and returns a <=720p MP4 stream URL, or null if none fits. */
export function resolveMusicVideo(title: string, artist: string, durationMs = 0): Promise<string | null> {
  const cleanArtist = artist.trim()
  const cleanTitle = title.trim()
  if (!cleanTitle || !cleanArtist || /^unknown artist$/i.test(cleanArtist)) return Promise.resolve(null)
  const key = `${norm(cleanArtist)}|${norm(cleanTitle)}`
  const hit = videoUrlCache.get(key)
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit.url)
  const inflight = videoPending.get(key)
  if (inflight) return inflight

  const p = (async (): Promise<string | null> => {
    try {
      const innertube = await yt()
      const r = await Promise.race([
        innertube.search(`${cleanArtist} ${cleanTitle} official music video`, { type: 'video' }),
        new Promise<never>((_, bad) => setTimeout(() => bad(new Error('video search timeout')), 12_000))
      ])
      const items: any[] = (r.videos ?? r.results ?? []).filter((x: any) => x?.id && (x.type === 'Video' || x.duration?.seconds))
      const best = items
        .slice(0, 8)
        .map((it) => ({ id: String(it.id), s: scoreMusicVideo(it, cleanArtist, cleanTitle, durationMs) }))
        .sort((a, b) => b.s - a.s)[0]
      if (!best || best.s < 6) {
        videoUrlCache.set(key, { url: null, exp: Date.now() + 30 * 60_000 })
        return null
      }
      const bin = await ytDlpPath()
      const args = ['-g', '-f', 'bestvideo[height<=720][ext=mp4]/best[height<=720][ext=mp4]', '--no-playlist', '--no-warnings', `https://www.youtube.com/watch?v=${best.id}`]
      const out = await limited(() => run(bin, args, 25_000, `vid:${key}`))
      const url = out.split(/\r?\n/).find((l) => l.startsWith('http')) ?? null
      videoUrlCache.set(key, { url, exp: Date.now() + (url ? 90 : 30) * 60_000 })
      return url
    } catch {
      videoUrlCache.set(key, { url: null, exp: Date.now() + 10 * 60_000 })
      return null
    }
  })().finally(() => videoPending.delete(key))

  videoPending.set(key, p)
  return p
}

/* ---- YouTube & Spotify playlist link importer ---- */
async function importSpotifyPlaylist(playlistId: string): Promise<{ name: string; tracks: Track[] }> {
  const r = await fetch(`https://open.spotify.com/embed/playlist/${encodeURIComponent(playlistId)}`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(15_000)
  })
  if (!r.ok) throw new Error(`Spotify HTTP ${r.status}`)
  const html = await r.text()
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (!m) throw new Error('Could not read Spotify playlist (make sure it is public).')
  const j: any = JSON.parse(m[1])
  const ent = j?.props?.pageProps?.state?.data?.entity
  const list: any[] = ent?.trackList ?? []
  if (!list.length) throw new Error('Could not read Spotify playlist (make sure it is public).')
  const name = String(ent?.name ?? 'Spotify playlist').trim() || 'Spotify playlist'
  const fallbackArt: string | null = ent?.coverArt?.sources?.[0]?.url ?? null
  const seen = new Set<string>()
  const tracks: Track[] = []
  for (const it of list) {
    const title = String(it?.title ?? '').trim()
    const artist = String(it?.subtitle ?? '').replace(/\u00a0/g, ' ').trim() || 'Unknown artist'
    if (!title) continue
    const oid = chartOnlineId(artist, title)
    if (seen.has(oid)) continue
    seen.add(oid)
    tracks.push({
      id: onlineTrackId(oid), uri: onlineUri(oid), title, artist, album: name,
      durationMs: Math.max(0, Number(it?.duration) || 0),
      folder: 'Online', isOnline: true, onlineId: oid,
      artworkUrl: it?.images?.[0]?.url ?? fallbackArt
    })
  }
  return { name, tracks }
}

async function importYouTubePlaylist(listId: string): Promise<{ name: string; tracks: Track[] }> {
  const bin = await ytDlpPath()
  const out = await limited(() => run(bin, [
    '--flat-playlist', '--dump-single-json', '--no-warnings',
    `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`
  ], 35_000))
  const j: any = JSON.parse(out)
  const name = String(j?.title ?? 'YouTube playlist').trim() || 'YouTube playlist'
  const entries: any[] = j?.entries ?? []
  const seen = new Set<string>()
  const tracks: Track[] = []
  for (const e of entries) {
    const videoId = String(e?.id ?? '').trim()
    const title = String(e?.title ?? '').trim()
    if (!videoId || !title || title === '[Deleted video]' || title === '[Private video]' || seen.has(videoId)) continue
    seen.add(videoId)
    const artist = String(e?.uploader || e?.channel || 'YouTube').replace(/\s*-\s*Topic$/i, '').trim() || 'YouTube'
    const thumbs: any[] = Array.isArray(e?.thumbnails) ? e.thumbnails : []
    const artworkUrl = thumbs[thumbs.length - 1]?.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    tracks.push({
      id: onlineTrackId(videoId), uri: onlineUri(videoId), title, artist, album: name,
      durationMs: Math.max(0, Math.round((Number(e?.duration) || 0) * 1000)),
      folder: 'Online', isOnline: true, onlineId: videoId, artworkUrl
    })
  }
  if (!tracks.length) throw new Error('No playable tracks found in that YouTube playlist.')
  return { name, tracks }
}

/** Imports a YouTube/YouTube Music or public Spotify playlist from its share URL. */
export async function importPlaylistFromUrl(rawUrl: string): Promise<{ name: string; tracks: Track[] }> {
  const s = rawUrl.trim()
  const sp = s.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/([A-Za-z0-9]+)|spotify:playlist:([A-Za-z0-9]+)/i)
  if (sp) return importSpotifyPlaylist(sp[1] || sp[2])
  try {
    const u = new URL(s)
    const listId = u.searchParams.get('list')
    if (listId && /(?:youtube\.com|youtu\.be)$/i.test(u.hostname)) return importYouTubePlaylist(listId)
  } catch { /* fall through */ }
  throw new Error('Paste a YouTube or public Spotify playlist link.')
}
