// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { TrackList } from '../components/TrackList'
import { Icon } from '../components/Icon'
import { playQueue } from '../state/player'
import { notify, shuffled } from '../state/store'
import { EmptyState, SkeletonRows } from '../components/ui'

const GENRES: [number, string][] = [
  [0, 'Top 100'], [132, 'Pop'], [116, 'Rap / Hip-Hop'], [152, 'Rock'], [113, 'Dance'], [165, 'R&B'], [85, 'Alternative'],
  [106, 'Electro'], [197, 'Latin'], [129, 'Jazz'], [98, 'Classical'], [173, 'Films & Games'], [16, 'Asian']
]

export function Charts() {
  const [genre, setGenre] = useState(0)
  const [tracks, setTracks] = useState<Track[]>([])
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')

  const req = useRef(0)
  const load = (force = false) => {
    const mine = ++req.current // a newer request (quick genre switching) makes this one stale
    setState('loading')
    window.nota.charts(genre, force)
      .then((t) => { if (mine !== req.current) return; setTracks(t); setState('ok'); t.slice(0, 4).forEach((x, i) => { if (x.onlineId) setTimeout(() => { if (mine === req.current) window.nota.prefetch(x.onlineId as string) }, i * 2500) }) })
      .catch(() => { if (mine !== req.current) return; setState('error'); notify('Could not load charts. Check your connection.') })
  }
  useEffect(() => { load() }, [genre])

  return (<>
    <div className="head"><h1>Top charts</h1>
      <div className="row-form">
        <button className="btn" disabled={!tracks.length} onClick={() => playQueue(tracks, 0)}><Icon name="play" size={16} /> Play</button>
        <button className="btn-ghost" disabled={!tracks.length} onClick={() => playQueue(shuffled(tracks), 0)}><Icon name="shuffle" size={16} /> Shuffle</button>
        <button className="btn-ghost" onClick={() => load(true)}>Refresh</button>
      </div></div>
    <div className="chips">{GENRES.map(([id, name]) => <button key={id} className={genre === id ? 'sel' : ''} onClick={() => setGenre(id)}>{name}</button>)}</div>
    {state === 'loading' && <SkeletonRows n={8} />}
    {state === 'error' && <EmptyState icon="chart" title="Charts are unavailable" hint="Check your connection and try again." action={<button className="btn" onClick={() => load(true)}><Icon name="refresh" size={16} />Retry</button>} />}
    {state === 'ok' && <TrackList tracks={tracks} ranked />}
  </>)
}
