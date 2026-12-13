import { useState } from 'react'
import { useStore, current, toggleFavorite, remember } from '../state/store'
import { toggle, next, prev, seek, jumpTo } from '../state/player'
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
  if (!t) return null
  const pct = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  const left = sleep.endsAt ? Math.max(0, Math.ceil((sleep.endsAt - Date.now()) / 60000)) : 0
  return (
    <div className="np">
      {t.artworkUrl && <div className="np-bg" style={{ backgroundImage: `url(${t.artworkUrl})` }} />}
      <button className="np-close" onClick={onClose} title="Close"><Icon name="down" size={28} /></button>
      <div className="np-left">
        <Art track={t} size={320} />
        <div className="np-title">{t.title}</div><div className="muted">{t.artist}</div>
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <input type="range" min={0} max={1000} value={pct * 10} onChange={(e) => seek((+e.target.value / 1000) * s.durationMs)} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
        <div className="controls">
          <button onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={s.favorites.includes(t.id) ? 'heart' : 'heartO'} /></button>
          <button onClick={prev}><Icon name="prev" size={24} /></button><button className="play" onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={26} /></button><button onClick={() => next()}><Icon name="next" size={24} /></button>
          <button className={sleep.endsAt ? 'on' : ''} onClick={() => setSleepOpen(true)} title="Sleep timer"><Icon name="moon" />{left ? ` ${left}m` : ''}</button>
        </div>
      </div>
      <GlassSurface className="np-right">
        <div className="tabs"><button className={panel === 'lyrics' ? 'sel' : ''} onClick={() => setPanel('lyrics')}>Lyrics</button>
          <button className={panel === 'queue' ? 'sel' : ''} onClick={() => setPanel('queue')}>Up next</button></div>
        {panel === 'lyrics' ? <LyricsPanel track={t} /> : (
          <div className="ly-body">{s.queue.map((q, i) => (
            <div key={`${q.id}-${i}`} className={`row ${i === s.index ? 'active' : ''}`} onClick={() => jumpTo(i)}>
              <Art track={q} size={36} /><div className="grow"><div className="title">{q.title}</div><div className="muted small">{q.artist}</div></div></div>))}</div>)}
      </GlassSurface>
      {sleepOpen && <GlassDialog onClose={() => setSleepOpen(false)}>
        <h2>Sleep timer</h2>
        <div className="row-form wrap">{[15, 30, 45, 60].map((m) => <button key={m} className="btn" onClick={() => { sleep.set(m); setSleepOpen(false) }}>{m} min</button>)}
          {sleep.endsAt && <button className="btn" onClick={() => { sleep.set(null); setSleepOpen(false) }}>Turn off</button>}</div>
      </GlassDialog>}
    </div>
  )
}
