// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore, current } from '../state/store'
import { toggle, next, prev, seek } from '../state/player'
import { Art } from './Art'
import { Icon } from './Icon'
import { Range } from './ui'
import { Visualizer } from './Visualizer'
import { fmt } from '../util'

/**
 * Compact always-on-top player. The window itself is resized by the main process (see setMini).
 * Only the slim strip at the top drags the window; everything else is a plain, always-clickable control.
 * Ways out: the expand button, Esc, the tray menu, or the native close button.
 */
export function MiniPlayer({ onExpand }: { onExpand: () => void }) {
  const s = useStore()
  const t = current(s)
  const prog = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  return (
    <div className="mini" style={{ ['--art' as string]: t?.artworkUrl ? `url("${t.artworkUrl}")` : 'none' }}>
      <Visualizer bars={48} className="viz-mini" />
      <div className="mini-grip" title="Drag to move"><span /></div>
      <div className="mini-body">
        <Art track={t} size={76} />
        <div className="info">
          <div className="title" style={{ fontWeight: 650 }}>{t?.title ?? 'Nothing playing'}</div>
          <div className="muted small title">{s.buffering ? 'Loading…' : t?.artist ?? ''}</div>
          <div className="controls" style={{ gap: 2 }}>
            <button aria-label="Previous" onClick={prev}><Icon name="prev" size={20} /></button>
            <button className={`play ${s.playing && !s.buffering ? 'live' : ''} ${s.buffering ? 'loading' : ''}`} aria-label={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={22} /></button>
            <button aria-label="Next" onClick={() => next()}><Icon name="next" size={20} /></button>
            <button className="mini-exit" aria-label="Back to full window (Esc)" title="Back to full window (Esc)" onClick={onExpand}><Icon name="expand" size={18} /><span className="small">Expand</span></button>
          </div>
          <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
            <Range label="Seek" min={0} max={1000} value={prog * 10} onChange={(v) => seek((v / 1000) * s.durationMs)} />
            <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
        </div>
      </div>
    </div>
  )
}
