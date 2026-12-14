// SPDX-License-Identifier: GPL-3.0-or-later
import type { Track } from '@shared/types'
import { useState } from 'react'
import { Icon } from './Icon'

/** Stable hue (0-359) from text, so a track without a cover always gets the same colours. */
function hue(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return h % 360
}

/** `vt` gives the cover a view-transition-name so it can morph between the player bar and the full player. */
export function Art({ track, size, vt }: { track: Track | null; size: number; vt?: string }) {
  // A cover that keeps failing (dead link, offline) falls back to the generated one; transient failures (CDN throttling) are retried first.
  const [fail, setFail] = useState<{ src: string; n: number }>({ src: '', n: 0 })
  const tries = fail.src === track?.artworkUrl ? fail.n : 0
  const bad = tries >= 3
  const s = { width: size, height: size, viewTransitionName: vt }
  if (track?.artworkUrl && !bad) {
    const src = track.artworkUrl
    return <img key={tries} className="art" style={s} src={src} alt="" draggable={false} loading="lazy" decoding="async"
      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; setTimeout(() => setFail((f) => ({ src, n: (f.src === src ? f.n : 0) + 1 })), 1200 * (tries + 1)) }} />
  }
  if (!track) return <div className="art art-empty" style={s}><Icon name="note" size={Math.round(size * 0.4)} /></div>
  // Generated cover: a gradient from the title+artist and the first letter, so a library without art still looks designed.
  const h = hue(`${track.artist}|${track.title}`)
  const letter = (track.title.trim()[0] ?? '♪').toUpperCase()
  return (
    <div className="art art-gen" style={{ ...s, background: `linear-gradient(135deg, hsl(${h} 70% 56%), hsl(${(h + 48) % 360} 72% 38%))`, fontSize: Math.round(size * 0.46) }}>
      <span>{letter}</span>
    </div>
  )
}
