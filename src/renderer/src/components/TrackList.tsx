import { useState } from 'react'
import type { Track } from '@shared/types'
import { Art } from './Art'
import { GlassDialog } from './Glass'
import { useStore, current, toggleFavorite, addToPlaylist } from '../state/store'
import { playQueue, addToQueue } from '../state/player'
import { Icon } from './Icon'
import { fmt } from '../util'

export function TrackList({ tracks, onRemove }: { tracks: Track[]; onRemove?: (id: number) => void }) {
  const cur = useStore(current)
  const fav = useStore((s) => s.favorites)
  const playlists = useStore((s) => s.playlists)
  const [menu, setMenu] = useState<Track | null>(null)
  if (!tracks.length) return <p className="muted pad">Nothing here yet.</p>
  return (
    <div className="list">
      {tracks.map((t, i) => (
        <div key={t.id} className={`row ${cur?.id === t.id ? 'active' : ''}`} onDoubleClick={() => playQueue(tracks, i)}>
          <Art track={t} size={40} />
          <div className="grow"><div className="title">{t.title}</div><div className="muted small">{t.artist} · {t.album}</div></div>
          <button className="icon" onClick={() => toggleFavorite(t.id)}><Icon name={fav.includes(t.id) ? 'heart' : 'heartO'} size={18} /></button>
          {onRemove && <button className="icon" title="Remove from playlist" onClick={() => onRemove(t.id)}>✕</button>}
          <button className="icon" onClick={() => setMenu(t)}><Icon name="more" size={18} /></button>
          <div className="muted small tnum">{fmt(t.durationMs)}</div>
        </div>
      ))}
      {menu && <GlassDialog onClose={() => setMenu(null)}>
        <h2>{menu.title}</h2>
        <div className="menu">
          <button onClick={() => { addToQueue(menu, true); setMenu(null) }}>Play next</button>
          <button onClick={() => { addToQueue(menu); setMenu(null) }}>Add to queue</button>
          <div className="muted small">Add to playlist</div>
          {playlists.map((p) => <button key={p.id} onClick={() => { addToPlaylist(p.id, menu.id); setMenu(null) }}>{p.name}</button>)}
          {!playlists.length && <div className="muted small">Create a playlist first.</div>}
        </div>
      </GlassDialog>}
    </div>
  )
}
