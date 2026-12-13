// SPDX-License-Identifier: GPL-3.0-or-later
import { readdir, stat, mkdir, writeFile, readFile, rename, copyFile, access, unlink } from 'fs/promises'
import { watch, type FSWatcher } from 'fs'
import { join, extname, basename, dirname, sep, normalize } from 'path'
import { createHash } from 'crypto'
import { parseFile } from 'music-metadata'
import type { Track } from '../shared/types'

export const AUDIO_EXT = new Set(['.mp3', '.m4a', '.flac', '.ogg', '.opus', '.wav', '.aac', '.wma'])
const SHORT_MS = 30_000
const CACHE_VERSION = 1
const MAX_ORPHANS = 5000

/*
 * Library cache (userData/library.json)
 * - files: every audio file seen, keyed by absolute path, with its mtime/size and parsed track (null = not playable).
 *   A rescan only parses files that are new or whose mtime/size changed, so startup and rescans are fast.
 * - orphans: fingerprint -> track id of files that disappeared. When a file with the same fingerprint shows up
 *   somewhere else (moved/renamed), it keeps its old id, so favorites, playlists and play counts follow it.
 */
interface Entry { m: number; s: number; t: Track | null }
interface Cache { v: number; files: Record<string, Entry>; orphans: Record<string, number> }

let cache: Cache | null = null
let cacheFile = ''

async function* walk(dir: string): AsyncGenerator<string> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* walk(p)
    else if (AUDIO_EXT.has(extname(e.name).toLowerCase())) yield p
  }
}

// Stable positive id from the path a file was first seen at (online tracks use negative ids, like on Android).
function idFor(path: string): number {
  return parseInt(createHash('sha1').update(path).digest('hex').slice(0, 12), 16)
}

/** Same song file = same size, length, title and artist. Used to recognise a moved or renamed file. */
const fingerprint = (size: number, t: Track): string =>
  `${size}|${Math.round(t.durationMs / 1000)}|${t.title.toLowerCase()}|${t.artist.toLowerCase()}`

async function loadCache(file: string): Promise<Cache> {
  if (cache && cacheFile === file) return cache
  cacheFile = file
  try {
    const c = JSON.parse(await readFile(file, 'utf8')) as Cache
    cache = c.v === CACHE_VERSION && c.files ? { v: CACHE_VERSION, files: c.files, orphans: c.orphans ?? {} } : { v: CACHE_VERSION, files: {}, orphans: {} }
    for (const [p, e] of Object.entries(cache.files)) {
      const k = norm(p)
      if (p !== k) {
        if (!cache.files[k]) cache.files[k] = e
        delete cache.files[p]
      }
    }
  } catch {
    cache = { v: CACHE_VERSION, files: {}, orphans: {} }
  }
  return cache
}

let saveChain: Promise<unknown> = Promise.resolve()
function saveCache(): Promise<void> {
  const job = saveChain.then(async () => {
    if (!cache) return
    await mkdir(dirname(cacheFile), { recursive: true })
    const tmp = `${cacheFile}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(cache))
    await rename(tmp, cacheFile)
  })
  saveChain = job.catch(() => {})
  return job
}

const norm = (p: string): string => normalize(p).toLowerCase()
/** True when `file` lives inside `root` (case-insensitive, Windows paths). */
function inside(file: string, root: string): boolean {
  const r = norm(root)
  return norm(file).startsWith(r.endsWith(sep) ? r : r + sep)
}

async function parseTrack(file: string, id: number, coverDir: string, mtime: number): Promise<Track | null> {
  const meta = await parseFile(file, { skipPostHeaders: true })
  const durationMs = Math.round((meta.format.duration ?? 0) * 1000)
  // Not decodable audio (garbage / zero-length): remember it as unplayable instead of listing it.
  if (!durationMs && !meta.format.codec) return null
  let artworkUrl: string | null = null
  const pic = meta.common.picture?.[0]
  if (pic) {
    const cover = join(coverDir, `${id}.jpg`)
    await writeFile(cover, pic.data)
    artworkUrl = 'nota-file:///' + encodeURIComponent(cover)
  }
  const rg = meta.common.replayGainTrackGain?.dB
  return {
    id,
    uri: 'nota-file:///' + encodeURIComponent(file),
    path: file,
    title: meta.common.title || basename(file, extname(file)),
    artist: meta.common.artist || 'Unknown artist',
    album: meta.common.album || 'Unknown album',
    albumArtist: meta.common.albumArtist || undefined,
    trackNo: meta.common.trackNumber ?? undefined,
    discNo: meta.common.discNumber ?? undefined,
    year: meta.common.year ?? undefined,
    gainDb: typeof rg === 'number' && isFinite(rg) ? rg : undefined,
    durationMs,
    folder: basename(dirname(file)),
    folderPath: dirname(file),
    addedMs: mtime,
    isOnline: false,
    onlineId: null,
    artworkUrl
  }
}

const visible = (t: Track | null, hideShort: boolean): t is Track => !!t && !(hideShort && t.durationMs > 0 && t.durationMs < SHORT_MS)

/** Tracks known from the last scan, without touching the disk (instant startup; a real scan follows). */
export async function cachedTracks(roots: string[], files: string[], cachePath: string, hideShort: boolean): Promise<Track[]> {
  const c = await loadCache(cachePath)
  const extra = new Set(files.map(norm))
  const out: Track[] = []
  for (const [p, e] of Object.entries(c.files)) {
    if ((extra.has(norm(p)) || roots.some((r) => inside(p, r))) && visible(e.t, hideShort)) out.push(e.t)
  }
  return out
}

/**
 * Scans music folders (+ individually added files). Unchanged files come from the cache; only new or modified
 * files are parsed. Moved files keep their id (see Cache). Unreachable folders (unplugged drive) keep their
 * cache entries so nothing is forgotten while the drive is away.
 */
export async function scanLibrary(roots: string[], files: string[], coverDir: string, cachePath: string, hideShort: boolean, onProgress?: (found: number) => void): Promise<Track[]> {
  await mkdir(coverDir, { recursive: true })
  const c = await loadCache(cachePath)

  // Pass 1: list every audio file with its size/mtime.
  const found = new Map<string, { p: string; m: number; s: number }>()
  const reachable: string[] = []
  const list = async (p: string): Promise<void> => {
    const k = norm(p)
    if (found.has(k)) return
    try { const st = await stat(p); found.set(k, { p, m: st.mtimeMs, s: st.size }) } catch { /* vanished */ }
  }
  for (const root of roots) {
    try { await access(root) } catch { continue }
    reachable.push(root)
    for await (const f of walk(root)) await list(f)
  }
  for (const f of files) if (AUDIO_EXT.has(extname(f).toLowerCase())) await list(f)

  // Files that are gone from a reachable folder (or from the extra list), or whose folder was removed from the
  // library: forget them, but remember their id as an orphan in case they reappear elsewhere.
  const extra = new Set(files.map(norm))
  for (const [k, e] of Object.entries(c.files)) {
    if (found.has(k)) continue
    const covered = reachable.some((r) => inside(k, r)) || extra.has(k)
    const forgotten = !roots.some((r) => inside(k, r)) && !extra.has(k)
    if (covered || forgotten) {
      if (e.t) c.orphans[fingerprint(e.s, e.t)] = e.t.id
      delete c.files[k]
    }
  }

  // Pass 2: parse what is new or changed.
  const used = new Set<number>()
  for (const [k, e] of Object.entries(c.files)) if (found.has(k) && e.t) used.add(e.t.id)
  const tracks: Track[] = []
  let parsed = 0
  for (const [k, info] of found) {
    const hit = c.files[k]
    if (hit && hit.m === info.m && hit.s === info.s) {
      if (visible(hit.t, hideShort)) tracks.push(hit.t)
      continue
    }
    try {
      // A changed file keeps its id; a new one gets a path id and may inherit a moved file's id below.
      let id = hit?.t?.id ?? idFor(info.p)
      let t = await parseTrack(info.p, id, coverDir, info.m)
      if (t && !hit) {
        const fp = fingerprint(info.s, t)
        const old = c.orphans[fp]
        if (old != null && !used.has(old)) {
          delete c.orphans[fp]
          if (t.artworkUrl && id !== old) {
            const from = join(coverDir, `${id}.jpg`), to = join(coverDir, `${old}.jpg`)
            await copyFile(from, to).catch(() => {})
            await unlink(from).catch(() => {})
            t = { ...t, artworkUrl: 'nota-file:///' + encodeURIComponent(to) }
          }
          id = old
          t = { ...t, id }
        }
      }
      if (t) used.add(t.id)
      c.files[k] = { m: info.m, s: info.s, t }
      if (visible(t, hideShort)) tracks.push(t)
    } catch {
      c.files[k] = { m: info.m, s: info.s, t: null } // unreadable: don't retry until it changes
    }
    if (++parsed % 25 === 0) onProgress?.(tracks.length)
  }
  onProgress?.(tracks.length)

  // Keep the orphan list bounded (oldest entries go first).
  const keys = Object.keys(c.orphans)
  if (keys.length > MAX_ORPHANS) for (const k of keys.slice(0, keys.length - MAX_ORPHANS)) delete c.orphans[k]
  await saveCache().catch(() => {})
  return tracks
}

/* ---------- watch folders: tell the renderer when audio files appear, change or disappear ---------- */
let watchers: FSWatcher[] = []
let watchTimer: ReturnType<typeof setTimeout> | undefined
export function watchFolders(roots: string[], onChange: () => void): void {
  for (const w of watchers) w.close()
  watchers = []
  for (const root of roots) {
    try {
      const w = watch(root, { recursive: true }, (_ev, name) => {
        // Audio files, or folders (no extension: a folder was added, renamed or removed).
        const n = String(name ?? '')
        const ext = extname(n).toLowerCase()
        if (n && ext && !AUDIO_EXT.has(ext)) return
        clearTimeout(watchTimer)
        watchTimer = setTimeout(onChange, 2500) // copying an album fires many events: wait until it settles
      })
      w.on('error', () => { try { w.close() } catch { /* already closed */ } })
      watchers.push(w)
    } catch { /* folder missing: nothing to watch */ }
  }
}

/** Splits dropped paths into folders, audio files and playlists. */
export async function classifyPaths(paths: string[]): Promise<{ dirs: string[]; audio: string[]; playlists: string[] }> {
  const out = { dirs: [] as string[], audio: [] as string[], playlists: [] as string[] }
  for (const p of paths) {
    try {
      const st = await stat(p)
      const ext = extname(p).toLowerCase()
      if (st.isDirectory()) out.dirs.push(p)
      else if (AUDIO_EXT.has(ext)) out.audio.push(p)
      else if (ext === '.m3u' || ext === '.m3u8') out.playlists.push(p)
    } catch { /* ignore */ }
  }
  return out
}
