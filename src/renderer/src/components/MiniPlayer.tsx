import { useStore, current } from '../state/store'
import { toggle, next, prev, seek } from '../state/player'
import { GlassSurface } from './Glass'
import { Art } from './Art'
import { Icon } from './Icon'
import { Range } from './ui'
import { fmt } from '../util'

/** Compact always-on-top player. The window itself is resized by the main process (see setMini). */
export function MiniPlayer({ onExpand }: { onExpand: () => void }) {
  const s = useStore()
  const t = current(s)
  const prog = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  return (
    <GlassSurface elevated className="mini" style={{ ['--prog' as string]: prog }}>
      <Art track={t} size={72} />
      <div className="info">
        <div className="title" style={{ fontWeight: 650 }}>{t?.title ?? 'Nothing playing'}</div>
        <div className="muted small title">{t?.artist ?? ''}</div>
        <div className="controls" style={{ gap: 2 }}>
          <button aria-label="Previous" onClick={prev}><Icon name="prev" size={20} /></button>
          <button className={`play ${s.playing ? 'live' : ''}`} aria-label={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={22} /></button>
          <button aria-label="Next" onClick={() => next()}><Icon name="next" size={20} /></button>
          <button aria-label="Back to full window" title="Back to full window" onClick={onExpand} style={{ marginLeft: 'auto' }}><Icon name="expand" size={18} /></button>
        </div>
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <Range label="Seek" min={0} max={1000} value={prog * 10} onChange={(v) => seek((v / 1000) * s.durationMs)} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
      </div>
    </GlassSurface>
  )
}
