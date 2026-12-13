import { useEffect, useMemo, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, persist, notify, useAllTracks, type ThemeMode } from '../state/store'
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
  const tracks = useAllTracks()
  const fav = useStore((s) => s.favorites)
  return (<><h1>Home</h1><h2>Favorites</h2>
    <TrackList tracks={tracks.filter((t) => fav.includes(t.id)).slice(0, 5)} />
    <h2>Recently added</h2><TrackList tracks={tracks.filter((t) => !t.isOnline).slice(0, 8)} /></>)
}

export function Search() {
  const tracks = useStore((s) => s.tracks)
  const [mode, setMode] = useState<'device' | 'online'>('device')
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Track[]>([])
  const [busy, setBusy] = useState(false)
  const [searched, setSearched] = useState('')
  const local = q.trim() ? tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q.toLowerCase())) : []

  const runOnline = async () => {
    const query = q.trim()
    if (!query) return
    setBusy(true); setSearched(query)
    try {
      const found = await window.nota.searchOnline(query)
      setResults(found)
      if (found[0]?.onlineId) window.nota.prefetch(found[0].onlineId) // most likely to be played first
    }
    catch { setResults([]); notify('Online search failed. Check your connection.') }
    finally { setBusy(false) }
  }

  return (<><h1>Search</h1>
    <div className="tabs">{(['device', 'online'] as const).map((m) => <button key={m} className={mode === m ? 'sel' : ''} onClick={() => setMode(m)}>{m === 'device' ? 'Device' : 'Online'}</button>)}</div>
    <input className="field" placeholder={mode === 'device' ? 'Search your device…' : 'Search songs online and press Enter…'} value={q}
      onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => mode === 'online' && e.key === 'Enter' && runOnline()} autoFocus />
    {mode === 'device' && <TrackList tracks={local} />}
    {mode === 'online' && (busy ? <p className="muted pad">Searching…</p>
      : searched ? <TrackList tracks={results} /> : <p className="muted pad">Type a song or artist and press Enter.</p>)}
  </>)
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
    <AiKeys />
    <h2>Online &amp; Offline Storage</h2>
    <select value={settings.offlineLocation} onChange={(e) => { set({ settings: { ...settings, offlineLocation: e.target.value as 'app' | 'music' } }); void persist() }}>
      <option value="app">App data (private)</option><option value="music">Music/Nota folder</option></select>
    <div className="muted small">Where downloaded online tracks are saved.</div>
    <h2>Library</h2>
    {settings.folders.map((f) => <div key={f} className="muted small">{f}</div>)}
    <div className="row-form"><button className="btn" onClick={addFolders}>Add music folder</button>
      <button className="btn" disabled={scanning || !settings.folders.length} onClick={() => rescan(settings.folders)}>{scanning ? 'Scanning…' : 'Rescan'}</button></div>
    <label className="check"><input type="checkbox" checked={settings.hideShortTracks} onChange={(e) => { set({ settings: { ...settings, hideShortTracks: e.target.checked } }); void persist() }} /> Hide tracks shorter than 30 s</label></>)
}

function AiKeys() {
  const [status, setStatus] = useState<{ gemini: boolean; groq: boolean }>({ gemini: false, groq: false })
  const [draft, setDraft] = useState<{ gemini: string; groq: string }>({ gemini: '', groq: '' })
  const refresh = () => window.nota.keyStatus().then(setStatus)
  useEffect(() => { void refresh() }, [])
  const save = async (p: 'gemini' | 'groq', key: string | null) => {
    try { await window.nota.setKey(p, key); setDraft({ ...draft, [p]: '' }); await refresh(); notify(key ? 'API key saved (encrypted).' : 'API key removed.') }
    catch { notify('Could not store the key securely.') }
  }
  const row = (p: 'gemini' | 'groq', label: string) => (
    <div className="row-form">
      <span style={{ width: 90 }}>{label}</span>
      <input className="field" style={{ marginBottom: 0 }} type="password" autoComplete="off" placeholder={status[p] ? 'Saved — enter a new key to replace' : 'Paste API key'}
        value={draft[p]} onChange={(e) => setDraft({ ...draft, [p]: e.target.value })} />
      <button className="btn" disabled={!draft[p].trim()} onClick={() => save(p, draft[p])}>Save</button>
      {status[p] && <button className="btn-ghost danger" onClick={() => save(p, null)}>Remove</button>}
    </div>)
  return (<><h2>AI lyrics transcription</h2>
    {row('gemini', 'Gemini')}{row('groq', 'Groq')}
    <div className="muted small">Keys are encrypted with Windows secure storage and never shown again. Used only to transcribe songs you choose.</div></>)
}
