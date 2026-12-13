// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import type { LyricLine } from '../state/lyrics'
import { Icon } from './Icon'

interface LyricsBroadcast {
  title: string
  artist: string
  lines: LyricLine[]
  activeIdx: number
  time: number
  playing: boolean
}

/** Frameless always-on-top Liquid Glass floating lyrics bar synced via BroadcastChannel('nota-lyrics'). */
export function DesktopLyrics() {
  const [data, setData] = useState<LyricsBroadcast | null>(null)
  const [clockMs, setClockMs] = useState(0)
  const anchorRef = useRef({ baseTime: 0, at: 0, playing: false })

  useEffect(() => {
    const ch = new BroadcastChannel('nota-lyrics')
    ch.onmessage = (e: MessageEvent<LyricsBroadcast>) => {
      const msg = e.data
      if (!msg || !Array.isArray(msg.lines)) return
      anchorRef.current = { baseTime: msg.time, at: performance.now(), playing: msg.playing }
      setData(msg)
      setClockMs(msg.time)
    }
    return () => ch.close()
  }, [])

  const active = data && data.activeIdx >= 0 ? data.lines[data.activeIdx] : null
  const next = data && data.activeIdx >= 0 ? data.lines[data.activeIdx + 1] : data?.lines[0] ?? null
  const hasWords = !!(active?.words?.length)

  // Smooth 60fps clock interpolation for word-by-word sweep between BroadcastChannel updates.
  useEffect(() => {
    if (!data?.playing || !hasWords) return
    let raf = 0
    const tick = (): void => {
      const { baseTime, at, playing } = anchorRef.current
      if (playing) setClockMs(baseTime + (performance.now() - at))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [data?.playing, hasWords])

  return (
    <div
      className="desktop-lyrics"
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '10px 18px 14px',
        background: 'var(--glass-elevated)',
        backdropFilter: 'blur(var(--blur)) saturate(1.5)',
        border: '1px solid var(--rim-b)',
        borderRadius: 'var(--radius)',
        boxShadow: '0 12px 36px var(--shadow)',
        color: 'var(--on-surface)',
        fontFamily: 'var(--font)',
        userSelect: 'none',
        boxSizing: 'border-box',
        ['WebkitAppRegion' as string]: 'drag'
      }}
    >
      <div className="dl-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
        <span className="dl-meta" style={{ fontSize: 12, color: 'var(--on-surface-variant)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {data ? `${data.title}${data.artist ? ` · ${data.artist}` : ''}` : 'Nota Lyrics'}
        </span>
        <button
          className="dl-close"
          aria-label="Close desktop lyrics"
          title="Close desktop lyrics"
          onClick={() => void window.nota.toggleDesktopLyrics()}
          style={{
            ['WebkitAppRegion' as string]: 'no-drag',
            width: 24,
            height: 24,
            borderRadius: 'var(--radius-pill)',
            border: 'none',
            background: 'var(--fill)',
            color: 'var(--on-surface-variant)',
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          <Icon name="close" size={14} />
        </button>
      </div>

      <div className="dl-body" style={{ display: 'flex', flexDirection: 'column', gap: 3, textAlign: 'center', overflow: 'hidden' }}>
        {active ? (
          <div className="dl-line" style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {active.words?.length ? (
              active.words.map((w, wi) => {
                const start = w.timeMs
                const end = active.words![wi + 1]?.timeMs ?? next?.timeMs ?? start + 600
                const p = Math.max(0, Math.min(1, (clockMs - start) / Math.max(1, end - start)))
                return (
                  <span
                    key={`${wi}-${w.timeMs}`}
                    style={{
                      display: 'inline-block',
                      marginRight: wi < active.words!.length - 1 ? '0.28em' : 0,
                      backgroundImage: `linear-gradient(90deg, var(--on-surface) ${p * 100}%, var(--on-surface-variant) ${p * 100}%)`,
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                      color: 'transparent'
                    }}
                  >
                    {w.text}
                  </span>
                )
              })
            ) : (
              active.text
            )}
          </div>
        ) : (
          <div className="dl-line" style={{ fontSize: 18, fontWeight: 600, color: 'var(--on-surface-variant)' }}>
            {data ? '♪' : 'Waiting for lyrics…'}
          </div>
        )}
        {next && (
          <div className="dl-next" style={{ fontSize: 13, color: 'var(--on-surface-variant)', opacity: 0.78, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {next.text}
          </div>
        )}
      </div>
    </div>
  )
}
