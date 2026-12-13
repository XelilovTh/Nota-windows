import { useState } from 'react'
import type { Track } from '@shared/types'
import { Art } from './Art'
import { GlassDialog } from './Glass'
import { useStore, current, toggleFavorite, addToPlaylist, remember, downloadOffline, removeDownload } from '../state/store'
import { playQueue, addToQueue } from '../state/player'
import { Icon } from './Icon'
import { fmt } from '../util'

let hoverTimer: ReturnType<typeof setTimeout> | undefined

export function TrackList({ tracks, onRemove, ranked }: { tracks: Track[]; onRemove?: (id: number) => void; ranked?: boolean }) {
  const cur = useStore(current)
  const fav = useStore((s) => s.favorites)
  const playlists = useStore((s) => s.playlists)
  const offline = useStore((s) => s.offline)
  const downloads = useStore((s) => s.downloads)
  const [menu, setMenu] = useState<Track | null>(null)
  if (!tracks.length) return <p className="muted pad">Nothing here yet.</p>
  return (
    <div className="list">
      {tracks.map((t, i) => (
        <div key={t.id} className={`row ${cur?.id === t.id ? 'active' : ''}`} onDoubleClick={() => playQueue(tracks, i)}
          onMouseEnter={() => { if (t.isOnline && t.onlineId && !offline[t.id]) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => window.nota.prefetch(t.onlineId as string), 300) } }}
          onMouseLeave={() => clearTimeout(hoverTimer)}>
          {ranked && <div className="rank tnum">{i + 1}</div>}
          <Art track={t} size={40} />
          <div className="grow"><div className="title">{t.title}</div><div className="muted small">{t.artist} · {t.album}</div></div>
          {t.isOnline && (t.onlineId && t.onlineId in downloads ? <span className="muted small tnum">{downloads[t.onlineId]}%</span> : offline[t.id] ? <span className="badge" title="Available offline">Offline</span> : <span className="badge">Online</span>)}
          <button className="icon" aria-label={fav.includes(t.id) ? `Remove ${t.title} from favorites` : `Add ${t.title} to favorites`} title="Favorite" onClick={() => { remember(t); toggleFavorite(t.id) }}><Icon name={fav.includes(t.id) ? 'heart' : 'heartO'} size={18} /></button>
          {onRemove && <button className="icon" aria-label={`Remove ${t.title} from playlist`} title="Remove from playlist" onClick={() => onRemove(t.id)}>✕</button>}
          <button className="icon" aria-label={`More options for ${t.title}`} title="More" onClick={() => setMenu(t)}><Icon name="more" size={18} /></button>
          <div className="muted small tnum">{fmt(t.durationMs)}</div>
        </div>
      ))}
      {menu && <GlassDialog onClose={() => setMenu(null)}>
        <h2>{menu.title}</h2>
        <div className="menu">
          <button onClick={() => { addToQueue(menu, true); setMenu(null) }}>Play next</button>
          <button onClick={() => { addToQueue(menu); setMenu(null) }}>Add to queue</button>
          {menu.isOnline && (offline[menu.id]
            ? <button onClick={() => { void removeDownload(menu); setMenu(null) }}>Remove download</button>
            : <button onClick={() => { void downloadOffline(menu); setMenu(null) }}>Download for offline</button>)}
          <div className="muted small">Add to playlist</div>
          {playlists.map((p) => <button key={p.id} onClick={() => { remember(menu); addToPlaylist(p.id, menu.id); setMenu(null) }}>{p.name}</button>)}
          {!playlists.length && <div className="muted small">Create a playlist first.</div>}
        </div>
      </GlassDialog>}
    </div>
  )
}
