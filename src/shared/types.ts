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
  isOnline: boolean
  onlineId: string | null
  artworkUrl: string | null
}
