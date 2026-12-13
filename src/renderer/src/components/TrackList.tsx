// SPDX-License-Identifier: GPL-3.0-or-later
import { useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { Art } from './Art'
import { Icon } from './Icon'
import { EqBars } from './ui'
import { TrackMenu } from './TrackMenu'
import { useStore, current, toggleFavorite, remember } from '../state/store'
import { playQueue } from '../state/player'
import { EmptyState } from './ui'
import { fmt } from '../util'

let hoverTimer: ReturnType<typeof setTimeout> | undefined

export function TrackList({ tracks, onRemove, ranked }: { tracks: Track[]; onRemove?: (id: number) => void; ranked?: boolean }) {
  const cur = useStore(current)
  const playing = useStore((s) => s.playing)
  const fav = useStore((s) => s.favorites)
  const offline = useStore((s) => s.offline)
  const downloads = useStore((s) => s.downloads)
  const [menu, setMenu] = useState<{ track: Track; anchor: DOMRect } | null>(null)
  const refs = useRef<Record<number, HTMLButtonElement | null>>({})
  if (!tracks.length) return <EmptyState icon="note" title="Nothing here yet" hint="Songs you add will show up in this list." />
  return (
    <div className="list">
      {tracks.map((t, i) => {
        const active = cur?.id === t.id
        return (
          <div key={t.id} className={`row ${active ? 'active' : ''}`} style={{ ['--i' as string]: i }} tabIndex={0} aria-label={`${t.title} by ${t.artist}`} onDoubleClick={() => playQueue(tracks, i)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) playQueue(tracks, i) }}
            onMouseEnter={() => { if (t.isOnline && t.onlineId && !offline[t.id]) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => window.nota.prefetch(t.onlineId as string), 300) } }}
            onMouseLeave={() => clearTimeout(hoverTimer)}>
            {ranked && <div className="rank">{i + 1}</div>}
            <span className="artwrap">
              <Art track={t} size={44} />
              {active && <EqBars paused={!playing} />}
              <button className="rowplay" aria-label={`Play ${t.title}`} title="Play" onClick={(e) => { e.stopPropagation(); playQueue(tracks, i) }}><Icon name="play" size={20} /></button>
            </span>
            <div className="grow"><div className="title">{t.title}</div><div className="muted small">{t.artist} · {t.album}</div></div>
            {t.isOnline && (t.onlineId && t.onlineId in downloads ? <span className="muted small tnum">{downloads[t.onlineId]}%</span> : offline[t.id] ? <span className="badge" title="Available offline">Offline</span> : <span className="badge">Online</span>)}
            <button className={`icon ${fav.includes(t.id) ? 'on' : ''}`} aria-label={fav.includes(t.id) ? `Remove ${t.title} from favorites` : `Add ${t.title} to favorites`} title="Favorite" onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={fav.includes(t.id) ? 'heart' : 'heartO'} size={18} /></button>
            {onRemove && <button className="icon" aria-label={`Remove ${t.title} from playlist`} title="Remove from playlist" onClick={() => onRemove(t.id)}><Icon name="close" size={18} /></button>}
            <button ref={(el) => { refs.current[t.id] = el }} className="icon" aria-label={`More options for ${t.title}`} title="More" onClick={() => setMenu({ track: t, anchor: refs.current[t.id]!.getBoundingClientRect() })}><Icon name="more" size={18} /></button>
            <div className="muted small tnum" style={{ width: 40, textAlign: 'right' }}>{fmt(t.durationMs)}</div>
          </div>
        )
      })}
      {menu && <TrackMenu track={menu.track} anchor={menu.anchor} onClose={() => setMenu(null)} />}
    </div>
  )
}
