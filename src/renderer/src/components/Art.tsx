import type { Track } from '@shared/types'

export function Art({ track, size }: { track: Track | null; size: number }) {
  const s = { width: size, height: size }
  return track?.artworkUrl
    ? <img className="art" style={s} src={track.artworkUrl} alt="" draggable={false} />
    : <div className="art art-empty" style={s}>♪</div>
}
