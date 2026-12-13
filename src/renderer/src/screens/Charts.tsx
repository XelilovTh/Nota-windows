import { useEffect, useState } from 'react'
import type { Track } from '@shared/types'
import { TrackList } from '../components/TrackList'
import { Icon } from '../components/Icon'
import { playQueue } from '../state/player'
import { notify } from '../state/store'

const GENRES: [number, string][] = [
  [0, 'Top 100'], [132, 'Pop'], [116, 'Rap / Hip-Hop'], [152, 'Rock'], [113, 'Dance'], [165, 'R&B'], [85, 'Alternative'],
  [106, 'Electro'], [197, 'Latin'], [129, 'Jazz'], [98, 'Classical'], [173, 'Films & Games'], [16, 'Asian']
]

export function Charts() {
  const [genre, setGenre] = useState(0)
  const [tracks, setTracks] = useState<Track[]>([])
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')

  const load = (force = false) => {
    setState('loading')
    window.nota.charts(genre, force).then((t) => { setTracks(t); setState('ok') }).catch(() => { setState('error'); notify('Could not load charts. Check your connection.') })
  }
  useEffect(() => { load() }, [genre])

  return (<>
    <div className="head"><h1>Top charts</h1>
      <div className="row-form">
        <button className="btn" disabled={!tracks.length} onClick={() => playQueue(tracks, 0)}><Icon name="play" size={16} /> Play</button>
        <button className="btn-ghost" disabled={!tracks.length} onClick={() => playQueue([...tracks].sort(() => Math.random() - 0.5), 0)}><Icon name="shuffle" size={16} /> Shuffle</button>
        <button className="btn-ghost" onClick={() => load(true)}>Refresh</button>
      </div></div>
    <div className="chips">{GENRES.map(([id, name]) => <button key={id} className={genre === id ? 'sel' : ''} onClick={() => setGenre(id)}>{name}</button>)}</div>
    {state === 'loading' && <p className="muted pad">Loading…</p>}
    {state === 'error' && <p className="muted pad">Charts are unavailable right now.</p>}
    {state === 'ok' && <TrackList tracks={tracks} ranked />}
  </>)
}
