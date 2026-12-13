import { useMemo, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, persist, useAllTracks } from '../state/store'
import { playQueue } from '../state/player'
import { TrackList } from '../components/TrackList'
import { GlassSurface, GlassDialog } from '../components/Glass'
import { Art } from '../components/Art'
import { Icon } from '../components/Icon'

type Sel = 'fav' | 'most' | 'recent' | string | null

export function Playlists() {
  const { playlists, favorites, stats, recent, set } = useStore()
  const tracks = useAllTracks()
  const [sel, setSel] = useState<Sel>(null)
  const [name, setName] = useState('')
  const [rename, setRename] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)

  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks])
  const pick = (ids: number[]): Track[] => ids.map((i) => byId.get(i)).filter((t): t is Track => !!t)
  const auto = useMemo(() => ({
    fav: pick(favorites),
    most: pick(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([id]) => +id)).filter((t) => (stats[t.id] ?? 0) > 0),
    recent: pick(recent)
  }), [tracks, favorites, stats, recent])

  const create = () => {
    if (!name.trim()) return
    set({ playlists: [...playlists, { id: crypto.randomUUID(), name: name.trim(), trackIds: [] }] }); setName(''); void persist()
  }

  if (sel === null) {
    const cards: [Sel, string, Track[]][] = [['fav', 'Favorites', auto.fav], ['most', 'Most Played', auto.most], ['recent', 'Recently Played', auto.recent]]
    return (<><h1>Playlists</h1>
      <div className="grid">
        {cards.map(([id, label, ts]) => <GlassSurface key={id} className="card" onClick={() => setSel(id)}>
          <Art track={ts[0] ?? null} size={120} /><div className="title">{label}</div><div className="muted small">{ts.length} tracks</div></GlassSurface>)}
        {playlists.map((p) => { const ts = pick(p.trackIds); return <GlassSurface key={p.id} className="card" onClick={() => setSel(p.id)}>
          <Art track={ts[0] ?? null} size={120} /><div className="title">{p.name}</div><div className="muted small">{ts.length} tracks</div></GlassSurface> })}
      </div>
      <h2>New playlist</h2>
      <div className="row-form"><input className="field" style={{ marginBottom: 0 }} placeholder="Playlist name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} /><button className="btn" onClick={create}>Create</button></div></>)
  }

  const custom = playlists.find((p) => p.id === sel)
  const list = custom ? pick(custom.trackIds) : sel === 'fav' ? auto.fav : sel === 'most' ? auto.most : auto.recent
  const title = custom?.name ?? (sel === 'fav' ? 'Favorites' : sel === 'most' ? 'Most Played' : 'Recently Played')
  const removeFrom = (id: number) => { set({ playlists: playlists.map((p) => (p.id === sel ? { ...p, trackIds: p.trackIds.filter((x) => x !== id) } : p)) }); void persist() }

  return (<>
    <button className="btn-ghost" onClick={() => setSel(null)}>← Playlists</button>
    <div className="head"><h1>{title}</h1>
      <div className="row-form">
        <button className="btn" disabled={!list.length} onClick={() => playQueue(list, 0)}><Icon name="play" size={16} /> Play</button>
        <button className="btn-ghost" disabled={!list.length} onClick={() => playQueue([...list].sort(() => Math.random() - 0.5), 0)}><Icon name="shuffle" size={16} /> Shuffle</button>
        {custom && <><button className="btn-ghost" onClick={() => setRename(custom.name)}>Rename</button><button className="btn-ghost danger" onClick={() => setConfirmDel(true)}>Delete</button></>}
      </div></div>
    <TrackList tracks={list} onRemove={custom ? removeFrom : undefined} />
    {rename !== null && custom && <GlassDialog onClose={() => setRename(null)}>
      <h2>Rename playlist</h2><input className="field" autoFocus value={rename} onChange={(e) => setRename(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && rename.trim()) { set({ playlists: playlists.map((p) => (p.id === sel ? { ...p, name: rename.trim() } : p)) }); void persist(); setRename(null) } }} />
      <div className="row-form"><button className="btn" onClick={() => { if (!rename.trim()) return; set({ playlists: playlists.map((p) => (p.id === sel ? { ...p, name: rename.trim() } : p)) }); void persist(); setRename(null) }}>Save</button></div></GlassDialog>}
    {confirmDel && custom && <GlassDialog onClose={() => setConfirmDel(false)}>
      <h2>Delete “{custom.name}”?</h2><p className="muted">The songs themselves are not deleted.</p>
      <div className="row-form"><button className="btn" onClick={() => { set({ playlists: playlists.filter((p) => p.id !== sel) }); void persist(); setConfirmDel(false); setSel(null) }}>Delete</button>
        <button className="btn-ghost" onClick={() => setConfirmDel(false)}>Cancel</button></div></GlassDialog>}
  </>)
}
