import { useStore, current, persist } from '../state/store'
import { toggle, next, prev, seek, setVolume } from '../state/player'
import { GlassSurface } from './Glass'
import { Art } from './Art'
import { fmt } from '../util'

export function PlayerBar({ onOpen }: { onOpen: () => void }) {
  const s = useStore()
  const t = current(s)
  const pct = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  return (
    <GlassSurface elevated className="playerbar">
      <div className="pb-track" style={{ cursor: t ? 'pointer' : undefined }} onClick={() => t && onOpen()}><Art track={t} size={52} />
        <div><div className="title">{t?.title ?? 'Nothing playing'}</div><div className="muted small">{t?.artist ?? ''}</div></div>
      </div>
      <div className="pb-center">
        <div className="controls">
          <button className={s.shuffle ? 'on' : ''} onClick={() => { s.set({ shuffle: !s.shuffle }); void persist() }}>⇄</button>
          <button onClick={prev}>⏮</button>
          <button className="play" onClick={toggle}>{s.playing ? '⏸' : '▶'}</button>
          <button onClick={() => next()}>⏭</button>
          <button className={s.repeat !== 'off' ? 'on' : ''} onClick={() => { s.set({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }); void persist() }}>{s.repeat === 'one' ? '🔂' : '🔁'}</button>
        </div>
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <input type="range" min={0} max={1000} value={pct * 10} onChange={(e) => seek((+e.target.value / 1000) * s.durationMs)} style={{ ['--pct' as string]: `${pct}%` }} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
      </div>
      <div className="pb-vol"><input type="range" min={0} max={100} value={s.volume * 100} onChange={(e) => setVolume(+e.target.value / 100)} /></div>
    </GlassSurface>
  )
}
