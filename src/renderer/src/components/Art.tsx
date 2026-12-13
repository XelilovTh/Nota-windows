import type { Track } from '@shared/types'
import { Icon } from './Icon'

/** `vt` gives the cover a view-transition-name so it can morph between the player bar and the full player. */
export function Art({ track, size, vt }: { track: Track | null; size: number; vt?: string }) {
  const s = { width: size, height: size, viewTransitionName: vt }
  return track?.artworkUrl
    ? <img className="art" style={s} src={track.artworkUrl} alt="" draggable={false} />
    : <div className="art art-empty" style={s}><Icon name="note" size={Math.round(size * 0.4)} /></div>
}
