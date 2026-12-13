import { useMemo, useState } from 'react'
import { useStore, persist, type ThemeMode } from '../state/store'
import { TrackList } from '../components/TrackList'

export function Library() {
  const tracks = useStore((s) => s.tracks)
  const [sort, setSort] = useState<'title' | 'artist' | 'album'>('title')
  const sorted = useMemo(() => [...tracks].sort((a, b) => a[sort].localeCompare(b[sort])), [tracks, sort])
  return (<><div className="head"><h1>Library</h1>
    <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
      <option value="title">Title</option><option value="artist">Artist</option><option value="album">Album</option></select></div>
    <TrackList tracks={sorted} /></>)
}

export function Home() {
  const tracks = useStore((s) => s.tracks)
  const fav = useStore((s) => s.favorites)
  return (<><h1>Home</h1><h2>Favorites</h2>
    <TrackList tracks={tracks.filter((t) => fav.includes(t.id)).slice(0, 5)} />
    <h2>Recently added</h2><TrackList tracks={tracks.slice(0, 8)} /></>)
}

export function Search() {
  const tracks = useStore((s) => s.tracks)
  const [q, setQ] = useState('')
  const r = q.trim() ? tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q.toLowerCase())) : []
  return (<><h1>Search</h1><input className="field" placeholder="Search your device…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
    <TrackList tracks={r} /></>)
}

export function Playlists() {
  const { playlists, tracks, set } = useStore()
  const [name, setName] = useState('')
  const add = () => { if (!name.trim()) return; set({ playlists: [...playlists, { id: crypto.randomUUID(), name: name.trim(), trackIds: [] }] }); setName(''); void persist() }
  return (<><h1>Playlists</h1>
    <div className="row-form"><input className="field" placeholder="New playlist" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" onClick={add}>Create</button></div>
    {playlists.map((p) => (<div key={p.id}><h2>{p.name}</h2><TrackList tracks={tracks.filter((t) => p.trackIds.includes(t.id))} /></div>))}</>)
}

export function Settings() {
  const { settings, set, scanning } = useStore()
  const rescan = async (folders: string[]) => {
    set({ scanning: true })
    const tracks = await window.nota.scan(folders, settings.hideShortTracks)
    set({ tracks, scanning: false })
  }
  const addFolders = async () => {
    const picked = await window.nota.pickFolders()
    if (!picked.length) return
    const folders = [...new Set([...settings.folders, ...picked])]
    set({ settings: { ...settings, folders } }); await persist(); await rescan(folders)
  }
  return (<><h1>Settings</h1>
    <h2>Appearance</h2>
    <select value={settings.themeMode} onChange={(e) => { set({ settings: { ...settings, themeMode: e.target.value as ThemeMode } }); void persist() }}>
      <option value="system">System</option><option value="dark">Dark</option><option value="light">Light</option></select>
    <h2>Library</h2>
    {settings.folders.map((f) => <div key={f} className="muted small">{f}</div>)}
    <div className="row-form"><button className="btn" onClick={addFolders}>Add music folder</button>
      <button className="btn" disabled={scanning || !settings.folders.length} onClick={() => rescan(settings.folders)}>{scanning ? 'Scanning…' : 'Rescan'}</button></div>
    <label className="check"><input type="checkbox" checked={settings.hideShortTracks} onChange={(e) => { set({ settings: { ...settings, hideShortTracks: e.target.checked } }); void persist() }} /> Hide tracks shorter than 30 s</label></>)
}
