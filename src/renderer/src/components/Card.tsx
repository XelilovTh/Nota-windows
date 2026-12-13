// SPDX-License-Identifier: GPL-3.0-or-later
import type { ReactNode } from 'react'
import { Icon } from './Icon'

/** A borderless cover card: the cover lifts on hover and reveals a play button. */
export function Card({ cover, title, subtitle, onOpen, onPlay, index = 0, round }: { cover: ReactNode; title: string; subtitle?: string; onOpen: () => void; onPlay?: () => void; index?: number; round?: boolean }) {
  return (
    <div className={`card ${round ? 'round' : ''}`} role="button" tabIndex={0} style={{ ['--i' as string]: index }} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen() }}>
      <div className="cover">
        {cover}
        {onPlay && <button className="fab" aria-label={`Play ${title}`} title="Play" onClick={(e) => { e.stopPropagation(); onPlay() }}><Icon name="play" size={22} /></button>}
      </div>
      <div className="meta"><div className="title" style={{ fontWeight: 600 }}>{title}</div>{subtitle && <div className="muted small title">{subtitle}</div>}</div>
    </div>
  )
}
