// SPDX-License-Identifier: GPL-3.0-or-later
export interface Track {
  id: number
  uri: string
  path?: string
  title: string
  artist: string
  album: string
  durationMs: number
  folder: string
  /** Full directory path (local tracks) - used to tell apart folders that share a name. */
  folderPath?: string
  /** File modification time (ms), for "Recently added". */
  addedMs?: number
  /** Tags used by album/artist pages (local tracks). */
  albumArtist?: string
  trackNo?: number
  discNo?: number
  year?: number
  /** ReplayGain track gain from the file's tags (dB), used by volume normalization. */
  gainDb?: number
  isOnline: boolean
  onlineId: string | null
  artworkUrl: string | null
}

/** A playlist entry read from an .m3u file. */
export interface M3uItem { path?: string; onlineId?: string; title: string; artist: string; durationMs: number }
