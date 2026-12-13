// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'

interface Props {
  trackKey: string
  title: string
  artist: string
  durationMs: number
  playing: boolean
  positionMs: number
  enabled: boolean
}

/** Plays a muted matching music video behind NowPlaying when available; renders nothing if none is found. */
export function VideoBg({ trackKey, title, artist, durationMs, playing, positionMs, enabled }: Props) {
  const [url, setUrl] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const posRef = useRef(positionMs)
  posRef.current = positionMs

  useEffect(() => {
    setUrl(null)
    setReady(false)
    if (!enabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let cancelled = false
    window.nota.resolveVideo(title, artist, durationMs).then((u) => {
      if (!cancelled && u) setUrl(u)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [trackKey, title, artist, durationMs, enabled])

  useEffect(() => {
    const v = videoRef.current
    if (!v || !url || !ready) return
    const targetSec = Math.max(0, posRef.current / 1000)
    if (Math.abs(v.currentTime - targetSec) > 1.8) v.currentTime = targetSec
    if (playing) void v.play().catch(() => {})
    else v.pause()
  }, [playing, url, ready, positionMs])

  if (!enabled || !url) return null

  return (
    <div className={`np-video-wrap ${ready ? 'ready' : ''}`} aria-hidden="true">
      <video
        ref={videoRef}
        className="np-video"
        src={url}
        muted
        playsInline
        preload="auto"
        onCanPlay={() => setReady(true)}
        onError={() => { setUrl(null); setReady(false) }}
      />
    </div>
  )
}
