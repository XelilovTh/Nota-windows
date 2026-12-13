import { useEffect, useMemo, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, persist, notify, useAllTracks, addFolders, removeFolder, rescan, type ThemeMode } from '../state/store'
import { TrackList } from '../components/TrackList'
import { GlassSurface, GlassDialog } from '../components/Glass'
import { Art } from '../components/Art'

const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`

/** First-run guidance: shown wherever a local library would be. */
function EmptyLibrary() {
  const { tracks, settings, scanning, scanCount } = useStore()
  if (tracks.length) return null
  if (scanning) return <p className="muted pad">Scanning your music… {scanCount ? `${plural(scanCount, 'song')} found` : ''}</p>
  return (
    <GlassSurface className="empty">
      <h2>{settings.folders.length ? 'No songs found' : 'Add your music'}</h2>
      <p className="muted">
        {settings.folders.length
          ? 'None of your music folders contain playable songs. Check the folders in Settings or add another one.'
          : 'Pick the folders where your music lives and Nota will build your library. You can also explore Charts and Online search without adding anything.'}
      </p>
      <div className="row-form"><button className="btn" onClick={() => void addFolders()}>Add music folder</button></div>
    </GlassSurface>
  )
}

type SortKey = 'title' | 'artist' | 'album' | 'added'

export function Library() {
  const tracks = useStore((s) => s.tracks)
  const [view, setView] = useState<'songs' | 'albums' | 'folders'>('songs')
  const [sort, setSort] = useState<SortKey>('title')
  const [desc, setDesc] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  const cmp = (a: Track, b: Track): number => (sort === 'added' ? (a.addedMs ?? 0) - (b.addedMs ?? 0) : a[sort].localeCompare(b[sort]))
  const sorted = useMemo(() => [...tracks].sort((a, b) => (desc ? -cmp(a, b) : cmp(a, b))), [tracks, sort, desc])

  // Folders are keyed by full path (two "Mix" folders in different places stay separate); albums by name.
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; tracks: Track[] }>()
    if (view !== 'songs') {
      for (const t of tracks) {
        const key = view === 'albums' ? t.album : t.folderPath ?? t.folder
        const g = m.get(key) ?? { label: view === 'albums' ? t.album : t.folder, tracks: [] }
        g.tracks.push(t); m.set(key, g)
      }
    }
    const labels = [...m.values()].map((g) => g.label)
    const arr = [...m.entries()].map(([key, g]) => ({ key, ...g, label: labels.filter((l) => l === g.label).length > 1 && view === 'folders' ? key.split(/[\\/]/).slice(-2).join(' / ') : g.label }))
    return arr.sort((a, b) => (desc ? -1 : 1) * a.label.localeCompare(b.label))
  }, [tracks, view, desc])

  return (<>
    <div className="head"><h1>Library</h1>
      <div className="row-form">
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="title">Title</option><option value="artist">Artist</option><option value="album">Album</option><option value="added">Date added</option></select>
        <button className="btn-ghost" onClick={() => setDesc(!desc)} aria-label="Toggle sort direction">{desc ? 'Z → A' : 'A → Z'}</button>
      </div></div>
    <EmptyLibrary />
    {tracks.length > 0 && <>
      <div className="tabs">{(['songs', 'albums', 'folders'] as const).map((v) => <button key={v} className={view === v ? 'sel' : ''} onClick={() => { setView(v); setOpen(null) }}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
      {view === 'songs' && <TrackList tracks={sorted} />}
      {view !== 'songs' && open === null && <div className="grid">{groups.map((g) => (
        <GlassSurface key={g.key} className="card" onClick={() => setOpen(g.key)}><Art track={g.tracks[0]} size={120} /><div className="title">{g.label}</div><div className="muted small">{plural(g.tracks.length, 'track')}</div></GlassSurface>))}</div>}
      {view !== 'songs' && open !== null && <><button className="btn-ghost" onClick={() => setOpen(null)}>← Back</button><h2>{groups.find((g) => g.key === open)?.label}</h2><TrackList tracks={groups.find((g) => g.key === open)?.tracks ?? []} /></>}
    </>}
  </>)
}

export function Home() {
  const tracks = useAllTracks()
  const { favorites, recent } = useStore()
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks])
  const played = recent.map((id) => byId.get(id)).filter((t): t is Track => !!t).slice(0, 8)
  const fav = tracks.filter((t) => favorites.includes(t.id)).slice(0, 5)
  const added = useMemo(() => tracks.filter((t) => !t.isOnline).sort((a, b) => (b.addedMs ?? 0) - (a.addedMs ?? 0)).slice(0, 8), [tracks])
  return (<><h1>Home</h1>
    <EmptyLibrary />
    {played.length > 0 && <><h2>Recently played</h2><TrackList tracks={played} /></>}
    {fav.length > 0 && <><h2>Favorites</h2><TrackList tracks={fav} /></>}
    {added.length > 0 && <><h2>Recently added</h2><TrackList tracks={added} /></>}
  </>)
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
    } catch { setResults([]); notify('Online search failed. Check your connection.') }
    finally { setBusy(false) }
  }

  return (<><h1>Search</h1>
    <div className="tabs">{(['device', 'online'] as const).map((m) => <button key={m} className={mode === m ? 'sel' : ''} onClick={() => setMode(m)}>{m === 'device' ? 'Device' : 'Online'}</button>)}</div>
    <input className="field" aria-label="Search" placeholder={mode === 'device' ? 'Search your device…' : 'Search songs online and press Enter…'} value={q}
      onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => mode === 'online' && e.key === 'Enter' && runOnline()} autoFocus />
    {mode === 'device' && (q.trim() && !local.length ? <p className="muted pad">No songs match “{q.trim()}”.</p> : <TrackList tracks={local} />)}
    {mode === 'online' && (busy ? <p className="muted pad">Searching…</p>
      : !searched ? <p className="muted pad">Type a song or artist and press Enter.</p>
      : <>
          {q.trim() !== searched && <p className="muted small pad">Showing results for “{searched}”. Press Enter to search for “{q.trim()}”.</p>}
          {results.length ? <TrackList tracks={results} /> : <p className="muted pad">No results for “{searched}”.</p>}
        </>)}
  </>)
}

export function Settings() {
  const { settings, set, scanning, scanCount } = useStore()
  const missingNow = useMissing(settings.folders)
  return (<><h1>Settings</h1>
    <h2>Appearance</h2>
    <select aria-label="Theme" value={settings.themeMode} onChange={(e) => { set({ settings: { ...settings, themeMode: e.target.value as ThemeMode } }); void persist() }}>
      <option value="system">System</option><option value="dark">Dark</option><option value="light">Light</option></select>

    <h2>Library</h2>
    {!settings.folders.length && <p className="muted small">No music folders yet.</p>}
    {settings.folders.map((f) => (
      <div key={f} className="folder-row">
        <span className="grow title" title={f}>{f}</span>
        {missingNow.includes(f) && <span className="badge" style={{ color: 'var(--error)' }}>Unavailable</span>}
        <button className="icon" aria-label={`Remove folder ${f}`} title="Remove folder" onClick={() => void removeFolder(f)}>✕</button>
      </div>))}
    <div className="row-form"><button className="btn" onClick={() => void addFolders()}>Add music folder</button>
      <button className="btn-ghost" disabled={scanning || !settings.folders.length} onClick={() => void rescan()}>{scanning ? `Scanning… ${scanCount || ''}` : 'Rescan'}</button></div>
    <label className="check"><input type="checkbox" checked={settings.hideShortTracks} onChange={(e) => {
      set({ settings: { ...settings, hideShortTracks: e.target.checked } }); void persist().then(() => rescan())
    }} /> Hide tracks shorter than 30 s</label>

    <AiKeys />

    <h2>Online &amp; Offline Storage</h2>
    <select aria-label="Offline storage location" value={settings.offlineLocation} onChange={(e) => { set({ settings: { ...settings, offlineLocation: e.target.value as 'app' | 'music' } }); void persist() }}>
      <option value="app">App data (private)</option><option value="music">Music/Nota folder</option></select>
    <div className="muted small">Where downloaded online tracks are saved.</div>

    <About />
  </>)
}

/** Folders that can't be read right now (unplugged drive, renamed...). Re-checked when the list or a scan changes. */
function useMissing(folders: string[]): string[] {
  const scanning = useStore((s) => s.scanning)
  const [missing, setMissing] = useState<string[]>([])
  useEffect(() => { void window.nota.missingFolders(folders).then(setMissing) }, [folders, scanning])
  return missing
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
    <div className="row-form key-row">
      <span className="key-label">{label}</span>
      <input className="field" style={{ marginBottom: 0 }} type="password" autoComplete="off" aria-label={`${label} API key`} placeholder={status[p] ? 'Saved — enter a new key to replace' : 'Paste API key'}
        value={draft[p]} onChange={(e) => setDraft({ ...draft, [p]: e.target.value })} />
      <button className="btn" disabled={!draft[p].trim()} onClick={() => save(p, draft[p])}>Save</button>
      {status[p] && <button className="btn-ghost danger" onClick={() => save(p, null)}>Remove</button>}
    </div>)
  return (<><h2>AI lyrics transcription</h2>
    {row('gemini', 'Gemini')}{row('groq', 'Groq')}
    <div className="muted small">Keys are encrypted with Windows secure storage and never shown again. Used only to transcribe songs you choose.</div></>)
}

const CATEGORIES: [string, string][] = [['idea', 'Idea'], ['complaint', 'Complaint'], ['bug', 'Bug'], ['other', 'Other']]

function About() {
  const { settings, update, set } = useStore()
  const [version, setVersion] = useState('')
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  useEffect(() => { void window.nota.version().then(setVersion) }, [])
  const check = async () => {
    setChecking(true)
    const r = await window.nota.checkUpdate()
    setChecking(false)
    if (r.status === 'error') { notify('Could not check for updates. Check your connection.'); return }
    set({ update: r.status === 'available' ? { version: r.version, url: r.url } : null })
    notify(r.status === 'available' ? `Version ${r.version} is available.` : 'You are on the latest version.')
  }
  return (<><h2>About</h2>
    <div className="muted small">Nota for Windows {version} · GPL-3.0-or-later</div>
    {update && <div className="row-form"><span>Update available: <b>{update.version}</b></span><button className="btn" onClick={() => window.nota.openExternal(update.url)}>Download</button></div>}
    <div className="row-form">
      <button className="btn-ghost" disabled={checking} onClick={check}>{checking ? 'Checking…' : 'Check for updates'}</button>
      <button className="btn-ghost" onClick={() => setOpen(true)}>Send feedback</button>
      <button className="btn-ghost" onClick={async () => window.nota.openExternal(await window.nota.privacyUrl())}>Privacy policy</button>
    </div>
    <label className="check"><input type="checkbox" checked={settings.updateCheck} onChange={(e) => { set({ settings: { ...settings, updateCheck: e.target.checked } }); void persist() }} /> Check for updates on startup (contacts GitHub; sends no identifiers)</label>
    {open && <Feedback onClose={() => setOpen(false)} version={version} />}
  </>)
}

function Feedback({ onClose, version }: { onClose: () => void; version: string }) {
  const [category, setCategory] = useState('idea')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    const r = await window.nota.sendFeedback(category, message, contact)
    setBusy(false)
    if (r === 'sent') { notify('Thanks! Your feedback was sent.'); onClose() }
    else notify(r === 'rate_limited' ? 'Too many messages today. Try again tomorrow.' : 'Could not send. Check your connection.')
  }
  return (<GlassDialog onClose={onClose}><h2>Send feedback</h2>
    <div className="tabs">{CATEGORIES.map(([id, label]) => <button key={id} className={category === id ? 'sel' : ''} onClick={() => setCategory(id)}>{label}</button>)}</div>
    <textarea className="field area" aria-label="Your feedback" placeholder="What's on your mind?" maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
    <input className="field" aria-label="Contact (optional)" placeholder="Email or @handle (optional)" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
    <div className="muted small">Also sent: app version {version} and your Windows version.</div>
    <div className="row-form"><button className="btn" disabled={busy || message.trim().length < 3} onClick={send}>{busy ? 'Sending…' : 'Send'}</button><button className="btn-ghost" onClick={onClose}>Cancel</button></div>
  </GlassDialog>)
}
