import { useMemo, useState } from 'react'
import { useStore, persist, type ThemeMode } from '../state/store'
import { TrackList } from '../components/TrackList'
import { GlassSurface } from '../components/Glass'
import { Art } from '../components/Art'

export function Library() {
  const tracks = useStore((s) => s.tracks)
  const [view, setView] = useState<'songs' | 'albums' | 'folders'>('songs')
  const [sort, setSort] = useState<'title' | 'artist' | 'album'>('title')
  const [open, setOpen] = useState<string | null>(null)
  const sorted = useMemo(() => [...tracks].sort((a, b) => a[sort].localeCompare(b[sort])), [tracks, sort])
  const groups = useMemo(() => {
    const m = new Map<string, typeof tracks>()
    if (view !== 'songs') for (const t of tracks) { const k = view === 'albums' ? t.album : t.folder; m.set(k, [...(m.get(k) ?? []), t]) }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [tracks, view])
  return (<>
    <div className="head"><h1>Library</h1>
      {view === 'songs' && <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
        <option value="title">Title</option><option value="artist">Artist</option><option value="album">Album</option></select>}</div>
    <div className="tabs">{(['songs', 'albums', 'folders'] as const).map((v) => <button key={v} className={view === v ? 'sel' : ''} onClick={() => { setView(v); setOpen(null) }}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
    {view === 'songs' && <TrackList tracks={sorted} />}
    {view !== 'songs' && open === null && <div className="grid">{groups.map(([k, ts]) => (
      <GlassSurface key={k} className="card" onClick={() => setOpen(k)}><Art track={ts[0]} size={120} /><div className="title">{k}</div><div className="muted small">{ts.length} tracks</div></GlassSurface>))}</div>}
    {view !== 'songs' && open !== null && <><button className="btn-ghost" onClick={() => setOpen(null)}>← Back</button><h2>{open}</h2><TrackList tracks={groups.find((g) => g[0] === open)?.[1] ?? []} /></>}
  </>)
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
