import type { Track } from '@shared/types'
import { Icon } from './Icon'

export function Art({ track, size }: { track: Track | null; size: number }) {
  const s = { width: size, height: size }
  return track?.artworkUrl
    ? <img className="art" style={s} src={track.artworkUrl} alt="" draggable={false} />
    : <div className="art art-empty" style={s}><Icon name="note" size={Math.round(size * 0.4)} /></div>
}
