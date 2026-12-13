// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { Art } from './Art'
import { Icon } from './Icon'
import { EqBars } from './ui'
import { TrackMenu } from './TrackMenu'
import { useStore, current, toggleFavorite, remember, openAlbum, openArtist } from '../state/store'
import { playQueue } from '../state/player'
import { EmptyState } from './ui'
import { fmt } from '../util'

let hoverTimer: ReturnType<typeof setTimeout> | undefined

/** Lists longer than this render only the rows near the viewport (big libraries stay fast). */
const VIRTUAL_FROM = 120
const OVERSCAN = 12

interface Props {
  tracks: Track[]
  onRemove?: (id: number) => void
  ranked?: boolean
  /** Enables drag & drop sorting; `to` is the final position. */
  onReorder?: (from: number, to: number) => void
}

export function TrackList({ tracks, onRemove, ranked, onReorder }: Props) {
  const cur = useStore(current)
  const playing = useStore((s) => s.playing)
  const fav = useStore((s) => s.favorites)
  const offline = useStore((s) => s.offline)
  const downloads = useStore((s) => s.downloads)
  const [menu, setMenu] = useState<{ track: Track; anchor: DOMRect } | null>(null)
  const refs = useRef<Record<number, HTMLButtonElement | null>>({})
  const wrap = useRef<HTMLDivElement>(null)
  const virtual = tracks.length > VIRTUAL_FROM
  const [win, setWin] = useState<[number, number]>([0, 40])
  const rowH = useRef(60)
  const [drag, setDrag] = useState<number | null>(null)
  /** Drop position while dragging: before row `dropAt` (0..n). */
  const [dropAt, setDropAt] = useState<number | null>(null)

  // Virtual window: follow the scroll position of the screen's scroller.
  useLayoutEffect(() => {
    if (!virtual) return
    const el = wrap.current
    const sc = el?.closest('.content, .ly-body') as HTMLElement | null
    if (!el || !sc) return
    const update = (): void => {
      const first = el.querySelector<HTMLElement>('.row')
      if (first?.offsetHeight) rowH.current = first.offsetHeight
      const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top
      const h = rowH.current
      const start = Math.max(0, Math.floor(-top / h) - OVERSCAN)
      const end = Math.max(start, Math.min(tracks.length, Math.ceil((sc.clientHeight - top) / h) + OVERSCAN))
      setWin((w) => (w[0] === start && w[1] === end ? w : [start, end]))
    }
    update()
    sc.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update); ro.observe(sc)
    return () => { sc.removeEventListener('scroll', update); ro.disconnect() }
  }, [virtual, tracks.length])

  // Auto-scroll the parent scroller when dragging near its top/bottom edge (especially in virtualized lists).
  useEffect(() => {
    if (drag == null || !onReorder) return
    const sc = wrap.current?.closest('.content, .ly-body') as HTMLElement | null
    if (!sc) return
    const EDGE = 64
    let pointerY: number | null = null
    let raf = 0
    const onOver = (e: DragEvent): void => { pointerY = e.clientY }
    const step = (): void => {
      if (pointerY != null) {
        const r = sc.getBoundingClientRect()
        const topDist = pointerY - r.top
        const botDist = r.bottom - pointerY
        if (topDist < EDGE && topDist > -24) sc.scrollTop -= Math.max(2, Math.ceil(((EDGE - Math.max(0, topDist)) / EDGE) * 18))
        else if (botDist < EDGE && botDist > -24) sc.scrollTop += Math.max(2, Math.ceil(((EDGE - Math.max(0, botDist)) / EDGE) * 18))
      }
      raf = requestAnimationFrame(step)
    }
    window.addEventListener('dragover', onOver, true)
    raf = requestAnimationFrame(step)
    return () => { window.removeEventListener('dragover', onOver, true); cancelAnimationFrame(raf) }
  }, [drag != null, !!onReorder])

  if (!tracks.length) return <EmptyState icon="note" title="Nothing here yet" hint="Songs you add will show up in this list." />
  const [start, end] = virtual ? [win[0], Math.min(win[1], tracks.length)] : [0, tracks.length]
  const h = rowH.current

  const finishDrop = (): void => {
    if (drag != null && dropAt != null && onReorder) {
      const to = dropAt > drag ? dropAt - 1 : dropAt
      if (to !== drag) onReorder(drag, to)
    }
    setDrag(null); setDropAt(null)
  }

  const renderRow = (t: Track, i: number, hidden = false) => {
    const active = cur?.id === t.id
    const local = !t.isOnline
    const mark = drag != null && dropAt != null ? (dropAt === i ? 'drop-before' : dropAt === tracks.length && i === tracks.length - 1 ? 'drop-after' : '') : ''
    return (
      <div key={t.id} className={`row ${active ? 'active' : ''} ${drag === i ? 'drag-src' : ''} ${mark}`}
        style={hidden ? { position: 'fixed', left: -9999, top: -9999, pointerEvents: 'none' } : { ['--i' as string]: i }}
        tabIndex={hidden ? -1 : 0} aria-hidden={hidden || undefined} aria-label={`${t.title} by ${t.artist}`}
        onDoubleClick={() => playQueue(tracks, i)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) playQueue(tracks, i) }}
        onMouseEnter={() => { if (t.isOnline && t.onlineId && !offline[t.id]) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => window.nota.prefetch(t.onlineId as string), 300) } }}
        onMouseLeave={() => clearTimeout(hoverTimer)}
        draggable={!!onReorder}
        onDragStart={onReorder ? (e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-nota-row', String(i)) } : undefined}
        onDragOver={onReorder ? (e) => {
          if (drag == null) return
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          const at = e.clientY > r.top + r.height / 2 ? i + 1 : i
          setDropAt((d) => (d === at ? d : at))
        } : undefined}
        onDrop={onReorder ? (e) => { e.preventDefault(); e.stopPropagation(); finishDrop() } : undefined}
        onDragEnd={onReorder ? () => { setDrag(null); setDropAt(null) } : undefined}>
        {onReorder && <span className="grip" title="Drag to reorder" aria-hidden><Icon name="drag" size={18} /></span>}
        {ranked && <div className="rank">{i + 1}</div>}
        <span className="artwrap">
          <Art track={t} size={44} />
          {active && <EqBars paused={!playing} />}
          <button className="rowplay" aria-label={`Play ${t.title}`} title="Play" onClick={(e) => { e.stopPropagation(); playQueue(tracks, i) }}><Icon name="play" size={20} /></button>
        </span>
        <div className="grow"><div className="title">{t.title}</div>
          <div className="muted small">
            {local ? <>
              <span className="link" title={`Open artist ${t.artist}`} onClick={(e) => { e.stopPropagation(); openArtist(t.artist) }}>{t.artist}</span> · <span className="link" title={`Open album ${t.album}`} onClick={(e) => { e.stopPropagation(); openAlbum(t) }}>{t.album}</span>
            </> : <>{t.artist} · {t.album}</>}
          </div>
        </div>
        {t.isOnline && (t.onlineId && t.onlineId in downloads ? <span className="muted small tnum">{downloads[t.onlineId]}%</span> : offline[t.id] ? <span className="badge" title="Available offline">Offline</span> : <span className="badge">Online</span>)}
        <button className={`icon ${fav.includes(t.id) ? 'on' : ''}`} aria-label={fav.includes(t.id) ? `Remove ${t.title} from favorites` : `Add ${t.title} to favorites`} title="Favorite" onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={fav.includes(t.id) ? 'heart' : 'heartO'} size={18} /></button>
        {onRemove && <button className="icon" aria-label={`Remove ${t.title} from playlist`} title="Remove from playlist" onClick={() => onRemove(t.id)}><Icon name="close" size={18} /></button>}
        <button ref={(el) => { refs.current[t.id] = el }} className="icon" aria-label={`More options for ${t.title}`} title="More" onClick={() => setMenu({ track: t, anchor: refs.current[t.id]!.getBoundingClientRect() })}><Icon name="more" size={18} /></button>
        <div className="muted small tnum" style={{ width: 40, textAlign: 'right' }}>{fmt(t.durationMs)}</div>
      </div>
    )
  }

  return (
    <div ref={wrap} className={`list ${virtual ? 'virt' : ''} ${drag != null ? 'dragging' : ''}`}
      onDragOver={onReorder ? (e) => { if (drag != null) e.preventDefault() } : undefined}
      onDrop={onReorder ? (e) => { e.preventDefault(); finishDrop() } : undefined}>
      {virtual && <div key="top" style={{ height: start * h }} aria-hidden />}
      {virtual && drag != null && drag < start && tracks[drag] && renderRow(tracks[drag], drag, true)}
      {tracks.slice(start, end).map((t, k) => renderRow(t, start + k))}
      {virtual && drag != null && drag >= end && tracks[drag] && renderRow(tracks[drag], drag, true)}
      {virtual && <div key="bot" style={{ height: (tracks.length - end) * h }} aria-hidden />}
      {menu && <TrackMenu track={menu.track} anchor={menu.anchor} onClose={() => setMenu(null)} />}
    </div>
  )
}
