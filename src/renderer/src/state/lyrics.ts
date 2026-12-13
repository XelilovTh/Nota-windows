// SPDX-License-Identifier: GPL-3.0-or-later
import type { Track } from '@shared/types'

export interface LyricWord { timeMs: number; text: string }
export interface LyricLine { timeMs: number; text: string; words?: LyricWord[] }
export interface Lyrics { synced: boolean; lines: LyricLine[]; source: string; /** language -> translated text per line (same order as lines) */ translations?: Record<string, string[]> }

const TAG = /\[(\d+):(\d+(?:\.\d+)?)\]/g
const WORD = /<(\d+):(\d+(?:\.\d+)?)>/g
const ms = (m: string, s: string): number => Math.round((+m * 60 + +s) * 1000)

/** Parses standard LRC, Enhanced LRC (<mm:ss.xx> word tags) or plain text. Timestamps never leak into text. */
export function parseLrc(raw: string, source: string): Lyrics | null {
  const lines: LyricLine[] = []
  let synced = false
  for (const row of raw.split(/\r?\n/)) {
    const times = [...row.matchAll(TAG)]
    const body = row.replace(TAG, '').trim()
    if (times.length) {
      synced = true
      const words: LyricWord[] = [...body.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)]
        .map((m) => ({ timeMs: ms(m[1], m[2]), text: m[3].trim() })).filter((w) => w.text)
      const text = body.replace(WORD, '').replace(/\s+/g, ' ').trim()
      for (const t of times) lines.push({ timeMs: ms(t[1], t[2]), text, words: words.length ? words : undefined })
    } else if (body && !/^\[[a-z]+:/i.test(row)) lines.push({ timeMs: -1, text: body.replace(WORD, '').trim() })
  }
  if (!lines.length) return null
  if (synced) lines.sort((a, b) => a.timeMs - b.timeMs)
  return { synced, lines: synced ? lines.filter((l) => l.timeMs >= 0) : lines, source }
}

export function activeLine(l: Lyrics, posMs: number): number {
  if (!l.synced) return -1
  let lo = 0, hi = l.lines.length - 1, ans = -1
  while (lo <= hi) { const m = (lo + hi) >> 1; if (l.lines[m].timeMs <= posMs) { ans = m; lo = m + 1 } else hi = m - 1 }
  return ans
}

const mem = new Map<number, Lyrics | null>()
const key = (id: number): string => `lyrics:${id}`

export function loadCached(id: number): Lyrics | null | undefined {
  if (mem.has(id)) return mem.get(id)
  const s = localStorage.getItem(key(id))
  if (s) { const v = JSON.parse(s) as Lyrics; mem.set(id, v); return v }
  return undefined
}
/** Drops any cached result (including a cached miss) so the next fetch really goes online again. */
export function forgetLyrics(id: number): void { mem.delete(id); localStorage.removeItem(key(id)) }
export function saveLyrics(id: number, l: Lyrics | null): void {
  mem.set(id, l)
  if (l) localStorage.setItem(key(id), JSON.stringify(l)); else localStorage.removeItem(key(id))
}

async function getJson(url: string): Promise<any> {
  const r = await fetch(url, { headers: { 'Lrclib-Client': 'Nota Windows' }, signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

/** Order: cache -> local .lrc next to file -> LRCLIB -> lyrics.ovh. */
const norm = (x: string): string => x.toLowerCase().normalize('NFD').split('').filter((c) => /[a-z0-9]/.test(c)).join('')
const UNKNOWN_ARTIST = /^unknown artist$/i

/**
 * Order: cache -> local .lrc next to the file -> LRCLIB -> lyrics.ovh. Songs with no artist tag are never searched online
 * (a title alone like "Home" matches the wrong song); search hits must match the artist and, when known, the duration.
 * `skipLocal` is used by "Search online again" so a local .lrc does not shadow the internet.
 */
export async function fetchLyrics(t: Track, skipLocal = false): Promise<Lyrics | null> {
  const c = loadCached(t.id)
  if (c !== undefined) return c
  let out: Lyrics | null = null
  try {
    if (t.path && !skipLocal) {
      const raw = await window.nota.readFile(t.path.replace(/\.[^.\\/]+$/, '.lrc'))
      if (raw) out = parseLrc(raw, 'Local .lrc')
    }
    const known = !UNKNOWN_ARTIST.test(t.artist.trim())
    if (!out && known) {
      const secs = Math.round(t.durationMs / 1000)
      const q = new URLSearchParams({ track_name: t.title, artist_name: t.artist, album_name: t.album, duration: String(secs) })
      let hit: any = null
      try { hit = await getJson(`https://lrclib.net/api/get?${q}`) } catch { /* fall through to search */ }
      if (!hit) {
        const r: any[] = (await getJson(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: t.title, artist_name: t.artist })}`)) ?? []
        hit = r.find((x) => {
          const a = norm(String(x.artistName ?? '')), mine = norm(t.artist)
          const artistOk = !!a && (a.includes(mine) || mine.includes(a))
          const durOk = !secs || !x.duration || Math.abs(Number(x.duration) - secs) <= 6
          return artistOk && durOk
        })
      }
      const raw = hit?.syncedLyrics || hit?.plainLyrics
      if (raw) out = parseLrc(raw, 'LRCLIB')
    }
    if (!out && known) {
      const j = await getJson(`https://api.lyrics.ovh/v1/${encodeURIComponent(t.artist)}/${encodeURIComponent(t.title)}`)
      if (j?.lyrics) out = parseLrc(j.lyrics, 'lyrics.ovh')
    }
  } catch (e) {
    // An HTTP status (e.g. 404) is a real miss and may be cached; anything else means we could not reach the service.
    if (!/^[0-9]+$/.test((e as Error).message)) throw new Error('NETWORK')
  }
  saveLyrics(t.id, out)
  return out
}

export async function importLrc(t: Track, raw: string): Promise<Lyrics | null> {
  const l = parseLrc(raw, 'Imported .lrc'); saveLyrics(t.id, l); return l
}

/** Translates all lines (cached per language on the lyrics object and in localStorage). */
export async function translateLyrics(trackId: number, l: Lyrics, language: string): Promise<Lyrics> {
  if (l.translations?.[language]) return l
  const out = await window.nota.translate(l.lines.map((x) => x.text), language)
  const next: Lyrics = { ...l, translations: { ...(l.translations ?? {}), [language]: out } }
  saveLyrics(trackId, next)
  return next
}

/** True when a translation adds nothing (identical to the original line). */
export const sameText = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()
