// SPDX-License-Identifier: GPL-3.0-or-later
import { readFile, writeFile, access } from 'fs/promises'
import { dirname, isAbsolute, resolve, basename, extname } from 'path'
import { fileURLToPath } from 'url'
import type { M3uItem } from '../shared/types'

const YT = /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/

/** Extended M3U (UTF-8). Online tracks are written as YouTube links (or Nota's own link for chart entries). */
export function toM3u(items: M3uItem[]): string {
  const lines = ['#EXTM3U']
  for (const it of items) {
    const loc = it.path ?? (it.onlineId ? (it.onlineId.startsWith('q:') ? 'nota-online:///' + encodeURIComponent(it.onlineId) : `https://music.youtube.com/watch?v=${it.onlineId}`) : null)
    if (!loc) continue
    lines.push(`#EXTINF:${Math.round(it.durationMs / 1000) || -1},${(it.artist ? `${it.artist} - ` : '') + it.title}`.replace(/[\r\n]/g, ' '))
    lines.push(loc)
  }
  return lines.join('\r\n') + '\r\n'
}

export async function writeM3u(file: string, items: M3uItem[]): Promise<void> {
  await writeFile(file, toM3u(items), 'utf8')
}

/** Parses .m3u / .m3u8. Relative paths are resolved against the playlist's folder; missing local files are dropped. */
export async function readM3u(file: string): Promise<{ name: string; items: M3uItem[]; missing: number }> {
  const raw = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '')
  const items: M3uItem[] = []
  let missing = 0
  let info: { title: string; artist: string; durationMs: number } | null = null
  for (const line0 of raw.split(/\r?\n/)) {
    const line = line0.trim()
    if (!line) continue
    if (line.startsWith('#EXTINF:')) {
      const m = /^#EXTINF:(-?\d+(?:\.\d+)?)[^,]*,(.*)$/.exec(line)
      if (m) {
        const text = m[2].trim()
        const dash = text.indexOf(' - ')
        info = { durationMs: Math.max(0, +m[1]) * 1000, artist: dash > 0 ? text.slice(0, dash) : '', title: dash > 0 ? text.slice(dash + 3) : text }
      }
      continue
    }
    if (line.startsWith('#')) continue
    const meta = info ?? { title: '', artist: '', durationMs: 0 }
    info = null
    if (line.startsWith('nota-online:///')) {
      const id = decodeURIComponent(line.slice('nota-online:///'.length))
      if (id) items.push({ ...meta, onlineId: id, title: meta.title || id.replace(/^q:/, '') })
      continue
    }
    const yt = YT.exec(line)
    if (yt) { items.push({ ...meta, onlineId: yt[1], title: meta.title || yt[1] }); continue }
    if (/^[a-z][a-z0-9+.-]+:\/\//i.test(line) && !/^file:\/\//i.test(line)) { missing++; continue } // other web links
    let p: string
    if (/^file:\/\//i.test(line)) {
      try { p = fileURLToPath(line) } catch { missing++; continue }
    } else {
      p = line
    }
    if (!isAbsolute(p)) p = resolve(dirname(file), p)
    try { await access(p); items.push({ ...meta, path: p, title: meta.title || basename(p, extname(p)) }) } catch { missing++ }
  }
  return { name: basename(file, extname(file)), items, missing }
}
