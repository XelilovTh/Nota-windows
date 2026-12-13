export interface Track {
  id: number
  uri: string
  path?: string
  title: string
  artist: string
  album: string
  durationMs: number
  folder: string
  isOnline: boolean
  onlineId: string | null
  artworkUrl: string | null
}
