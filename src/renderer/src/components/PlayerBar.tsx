// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore, current, persist, remember, toggleFavorite } from '../state/store'
import { toggle, next, prev, seek, setVolume, toggleMute } from '../state/player'
import { GlassSurface } from './Glass'
import { Art } from './Art'
import { Icon } from './Icon'
import { Range } from './ui'
import { Visualizer } from './Visualizer'
import { fmt } from '../util'

/** Clicking anywhere on the bar opens the full player, except on the controls themselves. */
export function PlayerBar({ onOpen }: { onOpen: () => void }) {
  const s = useStore()
  const t = current(s)
  const morph = s.np === 'closed' ? 'np-art' : undefined // only one element may own the name at a time
  const prog = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  const open = (e: React.MouseEvent): void => {
    if (!t) return
    if ((e.target as HTMLElement).closest('button, input, a, [data-nopen]')) return
    onOpen()
  }
  return (
    <GlassSurface elevated className={`playerbar ${s.playing && !s.buffering ? 'is-playing' : ''}`} style={{ ['--prog' as string]: prog, cursor: t ? 'pointer' : 'default' }} onClick={open}>
      <span className="glow" aria-hidden />
      <div className="pb-track" role={t ? 'button' : undefined} tabIndex={t ? 0 : undefined} aria-label={t ? 'Open player' : undefined}
        onKeyDown={(e) => { if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}>
        <Art track={t} size={58} vt={morph} />
        <div className="grow"><div className="title">{t?.title ?? 'Nothing playing'}</div><div className="muted small title">{s.buffering ? 'Loading…' : t?.artist ?? 'Pick a song to start'}</div></div>
        {t && <button className={`icon fav-btn ${s.favorites.includes(t.id) ? 'on' : ''}`} aria-label={s.favorites.includes(t.id) ? 'Remove from favorites' : 'Add to favorites'} title="Favorite" onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={s.favorites.includes(t.id) ? 'heart' : 'heartO'} size={18} /></button>}
      </div>
      <div className="pb-center">
        <div className="controls">
          <button className={s.shuffle ? 'on' : ''} aria-label="Shuffle" aria-pressed={s.shuffle} title="Shuffle" onClick={() => { s.set({ shuffle: !s.shuffle }); void persist() }}><Icon name="shuffle" /></button>
          <button aria-label="Previous" title="Previous" onClick={prev}><Icon name="prev" size={22} /></button>
          <button className={`play ${s.playing && !s.buffering ? 'live' : ''} ${s.buffering ? 'loading' : ''}`} aria-label={s.playing ? 'Pause' : 'Play'} title={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={24} /></button>
          <button aria-label="Next" title="Next" onClick={() => next()}><Icon name="next" size={22} /></button>
          <button className={s.repeat !== 'off' ? 'on' : ''} aria-label={`Repeat: ${s.repeat}`} title={`Repeat: ${s.repeat}`} onClick={() => { s.set({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }); void persist() }}><Icon name={s.repeat === 'one' ? 'repeatOne' : 'repeat'} /></button>
        </div>
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <Range label="Seek" min={0} max={1000} value={prog * 10} onChange={(v) => seek((v / 1000) * s.durationMs)} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
      </div>
      <div className="pb-vol"><Visualizer bars={14} className="viz" /><button className="icon" aria-label={s.volume ? 'Mute' : 'Unmute'} title="Mute (M)" onClick={toggleMute}><Icon name={s.volume ? 'volume' : 'mute'} size={18} /></button><Range label="Volume" value={s.volume * 100} onChange={(v) => setVolume(v / 100)} /></div>
    </GlassSurface>
  )
}
