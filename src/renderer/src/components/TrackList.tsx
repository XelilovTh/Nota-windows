import type { Track } from '@shared/types'
import { Art } from './Art'
import { useStore, current } from '../state/store'
import { playQueue } from '../state/player'
import { fmt } from '../util'

export function TrackList({ tracks }: { tracks: Track[] }) {
  const cur = useStore(current)
  if (!tracks.length) return <p className="muted pad">Nothing here yet.</p>
  return (
    <div className="list">
      {tracks.map((t, i) => (
        <div key={t.id} className={`row ${cur?.id === t.id ? 'active' : ''}`} onDoubleClick={() => playQueue(tracks, i)}>
          <Art track={t} size={40} />
          <div className="grow"><div className="title">{t.title}</div><div className="muted small">{t.artist} · {t.album}</div></div>
          <div className="muted small tnum">{fmt(t.durationMs)}</div>
        </div>
      ))}
    </div>
  )
}
