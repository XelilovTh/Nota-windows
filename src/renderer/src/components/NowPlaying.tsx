// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import { useStore, current, toggleFavorite, remember, persist } from '../state/store'
import { toggle, next, prev, seek, jumpTo, setVolume, removeFromQueue, clearUpcoming, toggleMute } from '../state/player'
import { useSleep } from '../state/sleep'
import { Art } from './Art'
import { GlassDialog } from './Glass'
import { LyricsPanel } from './LyricsPanel'
import { Icon } from './Icon'
import { Range, Segmented } from './ui'
import { Visualizer } from './Visualizer'
import { canMorph } from '../state/ui'
import { fmt } from '../util'

interface Props { closing: boolean; onClose: () => void; onClosed: () => void }

export function NowPlaying({ closing, onClose, onClosed }: Props) {
  const s = useStore()
  const t = current(s)
  const sleep = useSleep()
  const [panel, setPanel] = useState<'lyrics' | 'queue'>('lyrics')
  const [sleepOpen, setSleepOpen] = useState(false)
  const [, tick] = useState(0)
  const art = useRef<HTMLDivElement>(null)
  const morph = canMorph()
  // The cover leans toward the pointer (a little parallax, resets when it leaves).
  const tilt = (e: React.PointerEvent): void => {
    const el = art.current; if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - 0.5) * 14}deg`)
    el.style.setProperty('--rx', `${-(((e.clientY - r.top) / r.height) - 0.5) * 14}deg`)
  }
  const untilt = (): void => { art.current?.style.removeProperty('--rx'); art.current?.style.removeProperty('--ry') }
  // Live countdown while a timer is running.
  useEffect(() => {
    if (!sleep.endsAt) return
    const id = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(id)
  }, [sleep.endsAt])
  if (!t) return null
  const pct = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  const left = sleep.endsAt ? Math.max(1, Math.ceil((sleep.endsAt - Date.now()) / 60000)) : 0
  const sleepOn = !!sleep.endsAt || s.stopAfterTrack
  const sleepLabel = s.stopAfterTrack ? 'End of track' : left ? `${left} min` : ''
  const cycleRepeat = (): void => { s.set({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }); void persist() }

  return (
    <div className={`np ${morph ? '' : closing ? 'np-out' : 'np-in'}`} onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) onClosed() }}>
      {t.artworkUrl && <div className="np-bg" style={{ backgroundImage: `url(${t.artworkUrl})` }} />}
      <button className="np-close" onClick={onClose} title="Close (Esc)" aria-label="Close player"><Icon name="down" size={24} /></button>
      <div className="np-left" onPointerMove={tilt} onPointerLeave={untilt}>
        <div ref={art} className={`np-art ${s.playing ? '' : 'paused'}`}><Art track={t} size={350} vt="np-art" /></div>
        <div className="np-title title">{t.title}</div><div className="muted">{s.buffering ? 'Loading…' : t.artist}</div>
        <Visualizer bars={34} className="viz-big" />
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <Range label="Seek" min={0} max={1000} value={pct * 10} onChange={(v) => seek((v / 1000) * s.durationMs)} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
        <div className="controls">
          <button className={s.shuffle ? 'on' : ''} aria-label="Shuffle" aria-pressed={s.shuffle} title="Shuffle" onClick={() => { s.set({ shuffle: !s.shuffle }); void persist() }}><Icon name="shuffle" /></button>
          <button aria-label="Previous" title="Previous" onClick={prev}><Icon name="prev" size={24} /></button>
          <button className={`play ${s.playing && !s.buffering ? 'live' : ''} ${s.buffering ? 'loading' : ''}`} aria-label={s.playing ? 'Pause' : 'Play'} title={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={26} /></button>
          <button aria-label="Next" title="Next" onClick={() => next()}><Icon name="next" size={24} /></button>
          <button className={s.repeat !== 'off' ? 'on' : ''} aria-label={`Repeat: ${s.repeat}`} title={`Repeat: ${s.repeat}`} onClick={cycleRepeat}><Icon name={s.repeat === 'one' ? 'repeatOne' : 'repeat'} /></button>
        </div>
        <div className="controls row2">
          <button className={s.favorites.includes(t.id) ? 'on' : ''} aria-label={s.favorites.includes(t.id) ? 'Remove from favorites' : 'Add to favorites'} title="Favorite" onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={s.favorites.includes(t.id) ? 'heart' : 'heartO'} /></button>
          <button className={`sleep-btn ${sleepOn ? 'on' : ''}`} onClick={() => setSleepOpen(true)} title="Sleep timer" aria-label="Sleep timer"><Icon name="moon" /><span className="small">{sleepLabel}</span></button>
          <div className="np-vol"><button className="icon" aria-label={s.volume ? 'Mute' : 'Unmute'} title="Mute (M)" onClick={toggleMute}><Icon name={s.volume ? 'volume' : 'mute'} size={18} /></button><Range label="Volume" value={s.volume * 100} onChange={(v) => setVolume(v / 100)} /></div>
        </div>
      </div>
      <div className="np-right">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <Segmented value={panel} onChange={setPanel} options={[['lyrics', 'Lyrics'], ['queue', 'Up next']]} />
          {panel === 'queue' && s.queue.length > 1 && <button className="btn-ghost queue-clear" onClick={clearUpcoming}>Clear queue</button>}
        </div>
        {panel === 'lyrics' ? <LyricsPanel track={t} /> : (
          <div className="ly-body queue">{s.queue.map((q, i) => (
            <div key={`${q.id}-${i}`} className={`row ${i === s.index ? 'active' : ''} ${i < s.index ? 'played' : ''}`} style={{ ['--i' as string]: i }} onClick={() => jumpTo(i)}>
              <Art track={q} size={40} /><div className="grow"><div className="title">{q.title}</div><div className="muted small">{q.artist}</div></div>
              {i !== s.index && <button className="icon" aria-label={`Remove ${q.title} from queue`} title="Remove from queue" onClick={(e) => { e.stopPropagation(); removeFromQueue(i) }}><Icon name="close" size={18} /></button>}
            </div>))}</div>)}
      </div>
      {sleepOpen && <GlassDialog onClose={() => setSleepOpen(false)}>
        <button className="icon dialog-x" aria-label="Close" onClick={() => setSleepOpen(false)}><Icon name="close" size={18} /></button>
        <h2>Sleep timer</h2>
        <p className="muted small">{sleepOn ? `Active: ${sleepLabel}` : 'Pause the music after…'}</p>
        <div className="opts">
          {[5, 15, 30, 45, 60].map((m) => <button key={m} className={`opt ${left && !s.stopAfterTrack && sleep.endsAt && Math.abs(left - m) <= 1 ? 'on' : ''}`} onClick={() => { s.set({ stopAfterTrack: false }); sleep.set(m); setSleepOpen(false) }}>{m} min</button>)}
          <button className={`opt ${s.stopAfterTrack ? 'on' : ''}`} onClick={() => { sleep.set(null); s.set({ stopAfterTrack: true }); setSleepOpen(false) }}>End of track</button>
        </div>
        {sleepOn && <button className="btn-ghost danger" onClick={() => { sleep.set(null); s.set({ stopAfterTrack: false }); setSleepOpen(false) }}>Turn off</button>}
      </GlassDialog>}
    </div>
  )
}
