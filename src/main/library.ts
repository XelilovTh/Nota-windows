// SPDX-License-Identifier: GPL-3.0-or-later
import { readdir, stat, mkdir, writeFile, access } from 'fs/promises'
import { join, extname, basename, dirname } from 'path'
import { createHash } from 'crypto'
import { parseFile } from 'music-metadata'
import type { Track } from '../shared/types'

const EXT = new Set(['.mp3', '.m4a', '.flac', '.ogg', '.opus', '.wav', '.aac', '.wma'])
const SHORT_MS = 30_000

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
    else if (EXT.has(extname(e.name).toLowerCase())) yield p
  }
}

// Stable positive id from path (online tracks use negative ids, like on Android).
function idFor(path: string): number {
  return parseInt(createHash('sha1').update(path).digest('hex').slice(0, 12), 16)
}

export async function scanFolders(folders: string[], coverDir: string, hideShort: boolean, onProgress?: (found: number) => void): Promise<Track[]> {
  await mkdir(coverDir, { recursive: true })
  const tracks: Track[] = []
  const seen = new Set<string>()
  for (const root of folders) {
    for await (const file of walk(root)) {
      if (seen.has(file)) continue
      seen.add(file)
      try {
        const id = idFor(file)
        const meta = await parseFile(file, { skipPostHeaders: true })
        const durationMs = Math.round((meta.format.duration ?? 0) * 1000)
        // Not decodable audio (garbage / zero-length): skip instead of listing a track that can never play.
        if (!durationMs && !meta.format.codec && !meta.format.container) continue
        if (hideShort && durationMs > 0 && durationMs < SHORT_MS) continue
        let artworkUrl: string | null = null
        const pic = meta.common.picture?.[0]
        if (pic) {
          const cover = join(coverDir, `${id}.jpg`)
          const exists = await access(cover).then(() => true, () => false)
          if (!exists) await writeFile(cover, pic.data)
          artworkUrl = 'nota-file:///' + encodeURIComponent(cover)
        }
        const addedMs = (await stat(file)).mtimeMs
        tracks.push({
          id,
          uri: 'nota-file:///' + encodeURIComponent(file),
          path: file,
          title: meta.common.title || basename(file, extname(file)),
          artist: meta.common.artist || 'Unknown artist',
          album: meta.common.album || 'Unknown album',
          durationMs,
          folder: basename(dirname(file)),
          folderPath: dirname(file),
          addedMs,
          isOnline: false,
          onlineId: null,
          artworkUrl
        })
        if (tracks.length % 25 === 0) onProgress?.(tracks.length)
      } catch {
        /* unreadable file: skip */
      }
    }
  }
  return tracks
}
