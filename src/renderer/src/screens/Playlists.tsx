// SPDX-License-Identifier: GPL-3.0-or-later
import { useMemo, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, persist, useAllTracks, shuffled, notify, reorderPlaylist, exportPlaylist, importPlaylist, importPlaylistUrl } from '../state/store'
import { playQueue } from '../state/player'
import { TrackList } from '../components/TrackList'
import { GlassDialog } from '../components/Glass'
import { Card } from '../components/Card'
import { Art } from '../components/Art'
import { Icon } from '../components/Icon'
import { EmptyState } from '../components/ui'

type Sel = 'fav' | 'most' | 'recent' | string | null

/** 2x2 collage of the first covers (single cover when fewer than 4). */
function Mosaic({ tracks, name }: { tracks: Track[]; name?: string }) {
  if (!tracks.length && name) return <Art track={{ id: 0, uri: '', title: name, artist: 'playlist', album: '', durationMs: 0, folder: '', isOnline: false, onlineId: null, artworkUrl: null }} size={120} />
  if (tracks.length < 4) return <Art track={tracks[0] ?? null} size={120} />
  return <div className="mosaic">{tracks.slice(0, 4).map((t) => <Art key={t.id} track={t} size={60} />)}</div>
}

export function Playlists() {
  const { playlists, favorites, stats, recent, set } = useStore()
  const tracks = useAllTracks()
  const sel = useStore((x) => x.playlistSel)
  const setSel = (v: Sel): void => useStore.getState().set({ playlistSel: v })
  const [name, setName] = useState('')
  const [rename, setRename] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)

  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks])
  const pick = (ids: number[]): Track[] => ids.map((i) => byId.get(i)).filter((t): t is Track => !!t)
  const auto = useMemo(() => ({
    fav: pick(favorites),
    most: pick(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([id]) => +id)).filter((t) => (stats[t.id] ?? 0) >= 30_000),
    recent: pick(recent)
  }), [tracks, favorites, stats, recent])

  const taken = (n: string, except?: string): boolean => playlists.some((p) => p.id !== except && p.name.toLowerCase() === n.trim().toLowerCase())
  const create = () => {
    if (!name.trim()) return
    if (taken(name)) { notify('A playlist with this name already exists.'); return }
    set({ playlists: [...playlists, { id: crypto.randomUUID(), name: name.trim(), trackIds: [] }] }); setName(''); void persist()
  }

  const importLink = async () => {
    const u = linkUrl.trim()
    if (!u || linkBusy) return
    setLinkBusy(true)
    const id = await importPlaylistUrl(u)
    setLinkBusy(false)
    if (id) { setLinkOpen(false); setLinkUrl(''); setSel(id) }
  }

  if (sel === null) {
    const cards: [Sel, string, Track[]][] = [['fav', 'Favorites', auto.fav], ['most', 'Most Played', auto.most], ['recent', 'Recently Played', auto.recent]]
    return (<><h1>Playlists</h1>
      <h2>New playlist</h2>
      <div className="row-form wrap" style={{ marginBottom: 'var(--section-gap)' }}><input className="field" style={{ marginBottom: 0 }} placeholder="Playlist name" aria-label="Playlist name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} /><button className="btn" disabled={!name.trim()} onClick={create}>Create</button>
        <button className="btn-ghost" onClick={async () => { const id = await importPlaylist(); if (id) setSel(id) }}><Icon name="upload" size={16} />Import .m3u</button>
        <button className="btn-ghost" onClick={() => setLinkOpen(true)}><Icon name="plus" size={16} />Import link</button></div>
      <div className="grid">
        {cards.map(([id, label, ts], n) => <Card key={id} index={n} cover={<Mosaic tracks={ts} />} title={label} subtitle={ts.length === 1 ? '1 track' : `${ts.length} tracks`} onOpen={() => setSel(id)} onPlay={ts.length ? () => playQueue(ts, 0) : undefined} />)}
        {playlists.map((pl, n) => { const ts = pick(pl.trackIds); return <Card key={pl.id} index={n + 3} cover={<Mosaic tracks={ts} name={pl.name} />} title={pl.name} subtitle={ts.length === 1 ? '1 track' : `${ts.length} tracks`} onOpen={() => setSel(pl.id)} onPlay={ts.length ? () => playQueue(ts, 0) : undefined} /> })}
      </div>
      {linkOpen && <GlassDialog onClose={() => { if (!linkBusy) setLinkOpen(false) }}>
        <button className="icon dialog-x" aria-label="Close" disabled={linkBusy} onClick={() => setLinkOpen(false)}><Icon name="close" size={18} /></button>
        <h2>Import playlist from link</h2>
        <p className="muted small">Paste a YouTube, YouTube Music, or public Spotify playlist URL.</p>
        <input className="field" aria-label="Playlist URL" placeholder="https://youtube.com/playlist?list=… or https://open.spotify.com/playlist/…" autoFocus disabled={linkBusy} value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void importLink() }} />
        <div className="row-form">
          <button className="btn" disabled={!linkUrl.trim() || linkBusy} onClick={() => void importLink()}>{linkBusy ? 'Importing…' : 'Import'}</button>
          <button className="btn-ghost" disabled={linkBusy} onClick={() => setLinkOpen(false)}>Cancel</button>
        </div>
      </GlassDialog>}</>)
  }

  const custom = playlists.find((p) => p.id === sel)
  const list = custom ? pick(custom.trackIds) : sel === 'fav' ? auto.fav : sel === 'most' ? auto.most : auto.recent
  const title = custom?.name ?? (sel === 'fav' ? 'Favorites' : sel === 'most' ? 'Most Played' : 'Recently Played')
  const doRename = (): void => {
    if (rename === null) return
    if (!rename.trim()) { notify('Enter a name for the playlist.'); return }
    if (taken(rename, custom?.id)) { notify('A playlist with this name already exists.'); return }
    set({ playlists: playlists.map((p) => (p.id === sel ? { ...p, name: rename.trim() } : p)) }); void persist(); setRename(null)
  }
  const removeFrom = (id: number) => { set({ playlists: playlists.map((p) => (p.id === sel ? { ...p, trackIds: p.trackIds.filter((x) => x !== id) } : p)) }); void persist() }

  return (<>
    <button className="btn-ghost" onClick={() => setSel(null)}><Icon name="down" size={16} style={{ transform: 'rotate(90deg)' }} />Playlists</button>
    <div className="detail">
      <div className="cover"><Mosaic tracks={list} name={custom?.name ?? title} /></div>
      <div className="grow">
        <div className="eyebrow">{custom ? 'Playlist' : 'Smart playlist'}</div>
        <h1 className="title">{title}</h1>
        <div className="muted">{list.length === 1 ? '1 track' : `${list.length} tracks`}</div>
        <div className="row-form wrap">
          {list.length > 0 && <button className="btn" onClick={() => playQueue(list, 0)}><Icon name="play" size={16} /> Play</button>}
          {list.length > 0 && <button className="btn-ghost" onClick={() => playQueue(shuffled(list), 0)}><Icon name="shuffle" size={16} /> Shuffle</button>}
          {list.length > 0 && <button className="btn-ghost" title="Save as .m3u8 (works in other players too)" onClick={() => void exportPlaylist(title, list)}><Icon name="download" size={16} /> Export</button>}
          {custom && <><button className="btn-ghost" onClick={() => setRename(custom.name)}>Rename</button><button className="btn-ghost danger" onClick={() => setConfirmDel(true)}>Delete</button></>}
        </div>
      </div>
    </div>
    {!list.length && <EmptyState icon="playlist" title={custom ? 'This playlist is empty' : 'Nothing here yet'} hint={custom ? 'Add songs from any list with the ⋯ menu, or start with the charts.' : sel === 'fav' ? 'Tap the heart on a song to keep it here.' : 'Play some music and it will appear here.'}
      action={<button className="btn" onClick={() => useStore.getState().set({ tab: 'charts' })}>Browse charts</button>} />}
    {custom && list.length > 1 && <p className="muted small">Drag songs by the handle to change the order.</p>}
    {list.length > 0 && <TrackList tracks={list} onRemove={custom ? removeFrom : undefined} onReorder={custom && list.length > 1 ? (from, to) => {
      // `list` skips ids whose songs are gone; map positions back to the stored id list.
      const ids = custom.trackIds
      reorderPlaylist(custom.id, ids.indexOf(list[from].id), ids.indexOf(list[to].id))
    } : undefined} />}
    {rename !== null && custom && <GlassDialog onClose={() => setRename(null)}>
      <h2>Rename playlist</h2><input className="field" aria-label="Playlist name" autoFocus maxLength={60} value={rename} onChange={(e) => setRename(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') doRename() }} />
      <div className="row-form"><button className="btn" onClick={doRename}>Save</button><button className="btn-ghost" onClick={() => setRename(null)}>Cancel</button></div></GlassDialog>}
    {confirmDel && custom && <GlassDialog onClose={() => setConfirmDel(false)}>
      <h2>Delete “{custom.name}”?</h2><p className="muted">The songs themselves are not deleted.</p>
      <div className="row-form"><button className="btn" onClick={() => { set({ playlists: playlists.filter((p) => p.id !== sel) }); void persist(); setConfirmDel(false); setSel(null) }}>Delete</button>
        <button className="btn-ghost" onClick={() => setConfirmDel(false)}>Cancel</button></div></GlassDialog>}
  </>)
}
