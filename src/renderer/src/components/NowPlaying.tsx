import { useEffect, useState } from 'react'
import { useStore, current, toggleFavorite, remember, persist } from '../state/store'
import { toggle, next, prev, seek, jumpTo, setVolume, removeFromQueue, clearUpcoming } from '../state/player'
import { useSleep } from '../state/sleep'
import { Art } from './Art'
import { GlassSurface, GlassDialog } from './Glass'
import { LyricsPanel } from './LyricsPanel'
import { Icon } from './Icon'
import { fmt } from '../util'

export function NowPlaying({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const t = current(s)
  const sleep = useSleep()
  const [panel, setPanel] = useState<'lyrics' | 'queue'>('lyrics')
  const [sleepOpen, setSleepOpen] = useState(false)
  const [, tick] = useState(0)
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
  const cycleRepeat = () => { s.set({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }); void persist() }

  return (
    <div className="np">
      {t.artworkUrl && <div className="np-bg" style={{ backgroundImage: `url(${t.artworkUrl})` }} />}
      <button className="np-close" onClick={onClose} title="Close (Esc)" aria-label="Close player"><Icon name="down" size={24} /></button>
      <div className="np-left">
        <Art track={t} size={320} />
        <div className="np-title title">{t.title}</div><div className="muted">{t.artist}</div>
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <input type="range" aria-label="Seek" min={0} max={1000} value={pct * 10} onChange={(e) => seek((+e.target.value / 1000) * s.durationMs)} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
        <div className="controls">
          <button className={s.shuffle ? 'on' : ''} aria-label="Shuffle" aria-pressed={s.shuffle} title="Shuffle" onClick={() => { s.set({ shuffle: !s.shuffle }); void persist() }}><Icon name="shuffle" /></button>
          <button aria-label="Previous" title="Previous" onClick={prev}><Icon name="prev" size={24} /></button>
          <button className="play" aria-label={s.playing ? 'Pause' : 'Play'} title={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={26} /></button>
          <button aria-label="Next" title="Next" onClick={() => next()}><Icon name="next" size={24} /></button>
          <button className={s.repeat !== 'off' ? 'on' : ''} aria-label={`Repeat: ${s.repeat}`} title={`Repeat: ${s.repeat}`} onClick={cycleRepeat}><Icon name={s.repeat === 'one' ? 'repeatOne' : 'repeat'} /></button>
        </div>
        <div className="controls">
          <button aria-label={s.favorites.includes(t.id) ? 'Remove from favorites' : 'Add to favorites'} title="Favorite" onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={s.favorites.includes(t.id) ? 'heart' : 'heartO'} /></button>
          <button className={`sleep-btn ${sleepOn ? 'on' : ''}`} onClick={() => setSleepOpen(true)} title="Sleep timer" aria-label="Sleep timer"><Icon name="moon" /><span className="small">{sleepLabel}</span></button>
          <div className="np-vol"><Icon name="volume" size={18} /><input type="range" aria-label="Volume" min={0} max={100} value={s.volume * 100} onChange={(e) => setVolume(+e.target.value / 100)} /></div>
        </div>
      </div>
      <GlassSurface className="np-right">
        <div className="tabs"><button className={panel === 'lyrics' ? 'sel' : ''} onClick={() => setPanel('lyrics')}>Lyrics</button>
          <button className={panel === 'queue' ? 'sel' : ''} onClick={() => setPanel('queue')}>Up next</button>
          {panel === 'queue' && s.queue.length > 1 && <button className="queue-clear" onClick={clearUpcoming}>Clear queue</button>}</div>
        {panel === 'lyrics' ? <LyricsPanel track={t} /> : (
          <div className="ly-body queue">{s.queue.map((q, i) => (
            <div key={`${q.id}-${i}`} className={`row ${i === s.index ? 'active' : ''}`} onClick={() => jumpTo(i)}>
              <Art track={q} size={36} /><div className="grow"><div className="title">{q.title}</div><div className="muted small">{q.artist}</div></div>
              {i !== s.index && <button className="icon" aria-label={`Remove ${q.title} from queue`} title="Remove from queue" onClick={(e) => { e.stopPropagation(); removeFromQueue(i) }}>✕</button>}
            </div>))}</div>)}
      </GlassSurface>
      {sleepOpen && <GlassDialog onClose={() => setSleepOpen(false)}>
        <h2>Sleep timer</h2>
        <div className="row-form wrap">{[5, 15, 30, 45, 60].map((m) => <button key={m} className="btn" onClick={() => { s.set({ stopAfterTrack: false }); sleep.set(m); setSleepOpen(false) }}>{m} min</button>)}
          <button className="btn" onClick={() => { sleep.set(null); s.set({ stopAfterTrack: true }); setSleepOpen(false) }}>End of this track</button>
          {sleepOn && <button className="btn-ghost" onClick={() => { sleep.set(null); s.set({ stopAfterTrack: false }); setSleepOpen(false) }}>Turn off</button>}</div>
      </GlassDialog>}
    </div>
  )
}
