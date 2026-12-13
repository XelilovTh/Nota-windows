import { useStore, current, persist } from '../state/store'
import { toggle, next, prev, seek, setVolume } from '../state/player'
import { GlassSurface } from './Glass'
import { Art } from './Art'
import { Icon } from './Icon'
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
          <button className={s.shuffle ? 'on' : ''} onClick={() => { s.set({ shuffle: !s.shuffle }); void persist() }}><Icon name="shuffle" /></button>
          <button onClick={prev}><Icon name="prev" size={22} /></button>
          <button className="play" onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={24} /></button>
          <button onClick={() => next()}><Icon name="next" size={22} /></button>
          <button className={s.repeat !== 'off' ? 'on' : ''} onClick={() => { s.set({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }); void persist() }}><Icon name={s.repeat === 'one' ? 'repeatOne' : 'repeat'} /></button>
        </div>
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <input type="range" min={0} max={1000} value={pct * 10} onChange={(e) => seek((+e.target.value / 1000) * s.durationMs)} style={{ ['--pct' as string]: `${pct}%` }} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
      </div>
      <div className="pb-vol"><Icon name="volume" size={18} /><input type="range" min={0} max={100} value={s.volume * 100} onChange={(e) => setVolume(+e.target.value / 100)} /></div>
    </GlassSurface>
  )
}
