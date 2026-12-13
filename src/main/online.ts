import { createHash } from 'crypto'
import { createWriteStream } from 'fs'
import { mkdir, rename, unlink, copyFile, stat } from 'fs/promises'
import { existsSync } from 'fs'
import { execFile } from 'child_process'
import { join } from 'path'
import { app } from 'electron'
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
    uri: `nota-online://${videoId}`,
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

export async function searchOnline(query: string): Promise<Track[]> {
  const q = query.trim()
  if (!q) return []
  const r = await (await yt()).music.search(q, { type: 'song' })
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

function run(bin: string, args: string[], timeout: number): Promise<string> {
  return new Promise((ok, bad) =>
    execFile(bin, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, out, errOut) =>
      err ? bad(new Error((errOut || err.message).toString().split(/\r?\n/).filter((l) => /ERROR/.test(l))[0] ?? err.message)) : ok(out.toString())))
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

export function resolveStream(videoId: string, fresh = false): Promise<string> {
  const hit = urlCache.get(videoId)
  if (hit && !fresh && hit.exp > Date.now()) return Promise.resolve(hit.url)
  const inflight = pending.get(videoId)
  if (inflight) return inflight
  const p = (async () => {
    const bin = await ytDlpPath()
    const out = await limited(() => run(bin, ['-g', '-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', `https://www.youtube.com/watch?v=${videoId}`], 40_000))
    const url = out.split(/\r?\n/).find((l) => l.startsWith('http'))
    if (!url) throw new Error('yt-dlp returned no URL')
    urlCache.set(videoId, { url, exp: Date.now() + 90 * 60_000 })
    return url
  })().finally(() => pending.delete(videoId))
  pending.set(videoId, p)
  return p
}

/** Proxies a Range request to the CDN; refreshes the URL once if it expired. */
export async function proxyStream(videoId: string, range: string | null): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const url = await resolveStream(videoId, attempt > 0)
    // An explicit Range is mandatory: unranged requests are throttled to ~28 KB/s (measured), ranged ones are not.
    const up = await fetch(url, { headers: { Range: range ?? 'bytes=0-' } })
    if (up.status === 403 || up.status === 410) { urlCache.delete(videoId); continue }
    const h = new Headers()
    for (const k of ['content-type', 'content-length', 'content-range']) {
      const v = up.headers.get(k); if (v) h.set(k, v)
    }
    h.set('accept-ranges', 'bytes')
    h.set('access-control-allow-origin', '*')
    const status = !range && up.status === 206 ? 200 : up.status
    if (status === 200) h.delete('content-range')
    return new Response(up.body, { status, headers: h })
  }
  return new Response('Stream unavailable', { status: 502 })
}

/** Downloads a whole track to `dir`. Returns the saved file path. */
export async function downloadTrack(videoId: string, dir: string, onProgress: (pct: number) => void): Promise<string> {
  await mkdir(dir, { recursive: true })
  const file = join(dir, `${videoId}.m4a`)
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
