// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, persist, notify, dismissUpdateBanner, useAllTracks, addFolders, removeFolder, rescan, shuffled, type ThemeMode } from '../state/store'
import { playQueue, toggle } from '../state/player'
import { TrackList } from '../components/TrackList'
import { GlassDialog } from '../components/Glass'
import { Card } from '../components/Card'
import { Art } from '../components/Art'
import { Icon } from '../components/Icon'
import { EmptyState, Range, Segmented, Select, Setting, Switch, SkeletonRows } from '../components/ui'
import { ACCENTS } from '../theme/accents'

/** Case/diacritic-insensitive text for searching (handles Azerbaijani/Turkish letters like ə ı ö ü ğ ş ç). */
const fold = (x: string): string => x.replace(/İ/g, 'i').toLowerCase().replace(/ı/g, 'i').replace(/ə/g, 'e').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`

/** First-run guidance: shown wherever a local library would be. */
function EmptyLibrary() {
  const { tracks, settings, scanning, scanCount } = useStore()
  if (tracks.length) return null
  if (scanning) return <div><p className="muted pad">Scanning your music… {scanCount ? `${plural(scanCount, 'song')} found` : ''}</p><SkeletonRows n={4} /></div>
  return (
    <div className="empty">
      <svg className="vinyl" viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="48" fill="var(--container-high)" /><circle cx="50" cy="50" r="40" fill="none" stroke="var(--control-border)" strokeWidth="1.2" /><circle cx="50" cy="50" r="31" fill="none" stroke="var(--control-border)" strokeWidth="1.2" /><circle cx="50" cy="50" r="22" fill="none" stroke="var(--control-border)" strokeWidth="1.2" /><circle cx="50" cy="50" r="14" fill="var(--accent)" /><circle cx="50" cy="50" r="3" fill="var(--bg)" /></svg>
      <h2>{settings.folders.length ? 'No songs found' : 'Add your music'}</h2>
      <p className="muted">
        {settings.folders.length
          ? 'None of your music folders contain playable songs. Check the folders in Settings or add another one.'
          : 'Pick the folders where your music lives and Nota will build your library. You can also explore Charts and Online search without adding anything.'}
      </p>
      <div className="row-form"><button className="btn" onClick={() => void addFolders()}><Icon name="plus" size={18} />Add music folder</button></div>
    </div>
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
        <Select label="Sort by" value={sort} onChange={setSort} options={[['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['added', 'Date added']]} />
        <button className="btn-ghost" onClick={() => setDesc(!desc)} aria-label="Toggle sort direction">{desc ? 'Z → A' : 'A → Z'}</button>
        {tracks.length > 0 && <button className="btn" onClick={() => playQueue(shuffled(tracks), 0)}><Icon name="shuffle" size={16} />Shuffle all</button>}
      </div></div>
    <EmptyLibrary />
    {tracks.length > 0 && <>
      <Segmented value={view} onChange={(v) => { setView(v); setOpen(null) }} options={[['songs', 'Songs'], ['albums', 'Albums'], ['folders', 'Folders']]} />
      {view === 'songs' && <TrackList tracks={sorted} />}
      {view !== 'songs' && open === null && <div className="grid">{groups.map((g, i) => (
        <Card key={g.key} index={i} cover={<Art track={g.tracks[0]} size={170} />} title={g.label} subtitle={plural(g.tracks.length, 'track')} onOpen={() => setOpen(g.key)} onPlay={() => playQueue(g.tracks, 0)} />))}</div>}
      {view !== 'songs' && open !== null && (() => {
        const g = groups.find((x) => x.key === open)
        if (!g) return null
        return <>
          <button className="btn-ghost" onClick={() => setOpen(null)}><Icon name="down" size={16} style={{ transform: 'rotate(90deg)' }} />Back</button>
          <div className="detail">
            <div className="cover"><Art track={g.tracks[0]} size={190} /></div>
            <div className="grow">
              <div className="eyebrow">{view === 'albums' ? 'Album' : 'Folder'}</div>
              <h1 className="title">{g.label}</h1>
              <div className="muted">{plural(g.tracks.length, 'track')}</div>
              <div className="row-form">
                <button className="btn" onClick={() => playQueue(g.tracks, 0)}><Icon name="play" size={18} />Play</button>
                <button className="btn-ghost" onClick={() => playQueue(shuffled(g.tracks), 0)}><Icon name="shuffle" size={16} />Shuffle</button>
              </div>
            </div>
          </div>
          <TrackList tracks={g.tracks} />
        </>
      })()}
    </>}
  </>)
}

const greeting = (): string => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

export function Home() {
  const tracks = useAllTracks()
  const { favorites, recent, stats, playing } = useStore()
  const cur = useStore((s) => s.queue[s.index] ?? null)
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks])
  const played = recent.map((id) => byId.get(id)).filter((t): t is Track => !!t).slice(0, 8)
  const favCount = tracks.filter((t) => favorites.includes(t.id)).length
  const mostCount = Object.values(stats).filter((v) => v >= 30_000).length
  const added = useMemo(() => tracks.filter((t) => !t.isOnline).sort((a, b) => (b.addedMs ?? 0) - (a.addedMs ?? 0)).slice(0, 8), [tracks])
  const hero = cur ?? played[0] ?? null
  const [charts, setCharts] = useState<Track[]>([])
  useEffect(() => { void window.nota.charts(0).then((t) => setCharts(t.slice(0, 14))).catch(() => {}) }, [])
  const go = (sel: string): void => useStore.getState().set({ tab: 'playlists', playlistSel: sel })
  const update = useStore((s) => s.update)
  const bannerHidden = useStore((s) => s.bannerHidden)

  return (<>
    <h1>{greeting()}</h1>
    {update && bannerHidden !== update.version && (
      <div className="update-banner" role="status">
        <Icon name="download" size={20} />
        <div className="grow"><b>Nota {update.version} is available</b><div className="muted small">A newer version is ready to download.</div></div>
        <button className="btn" onClick={() => window.nota.openExternal(update.url)}>Download</button>
        <button className="icon" aria-label="Dismiss" title="Dismiss" onClick={() => dismissUpdateBanner(update.version)}><Icon name="close" size={18} /></button>
      </div>
    )}
    <EmptyLibrary />
    {hero && (
      <div className="hero" style={{ ['--art' as string]: hero.artworkUrl ? `url("${hero.artworkUrl}")` : 'none' }}>
        <Art track={hero} size={132} />
        <div className="grow">
          <div className="eyebrow">{cur ? (playing ? 'Now playing' : 'Paused') : 'Continue listening'}</div>
          <h3 className="title">{hero.title}</h3>
          <div className="muted">{hero.artist}</div>
          <div className="row-form">
            <button className="btn" onClick={() => (cur ? toggle() : playQueue(played.length ? played : [hero], 0))}><Icon name={cur && playing ? 'pause' : 'play'} size={18} />{cur && playing ? 'Pause' : 'Play'}</button>
          </div>
        </div>
      </div>
    )}
    {!hero && tracks.length === 0 && charts.length > 0 && (
      <div className="hero" style={{ ['--art' as string]: charts[0].artworkUrl ? `url("${charts[0].artworkUrl}")` : 'none' }}>
        <Art track={charts[0]} size={132} />
        <div className="grow">
          <div className="eyebrow">Trending now</div>
          <h3 className="title">{charts[0].title}</h3>
          <div className="muted">{charts[0].artist}</div>
          <div className="row-form"><button className="btn" onClick={() => playQueue(charts, 0)}><Icon name="play" size={18} />Play the charts</button>
            <button className="btn-ghost" onClick={() => useStore.getState().set({ tab: 'search' })}><Icon name="search" size={16} />Search music</button></div>
        </div>
      </div>
    )}
    {tracks.some((t) => !t.isOnline) && <div className="row-form"><button className="btn" onClick={() => playQueue(shuffled(tracks.filter((t) => !t.isOnline)), 0)}><Icon name="shuffle" size={16} />Shuffle my library</button></div>}
    <h2>Your music</h2>
    <div className="quick">
      {([['fav', 'Favorites', 'heart', favCount ? plural(favCount, 'song') : 'Tap ♥ on any song'], ['most', 'Most played', 'chart', plural(mostCount, 'song')], ['recent', 'Recently played', 'refresh', plural(recent.length, 'song')]] as const).map(([id, label, icon, sub], n) => (
        <div key={id} className="tile" role="button" tabIndex={0} style={{ ['--i' as string]: n }} onClick={() => go(id)} onKeyDown={(e) => { if (e.key === 'Enter') go(id) }}>
          <span className="ico"><Icon name={icon} size={22} /></span><div><div>{label}</div><div className="muted small">{sub}</div></div>
        </div>))}
    </div>
    {charts.length > 0 && <>
      <div className="head"><h2>Top charts</h2><button className="btn-ghost" onClick={() => useStore.getState().set({ tab: 'charts' })}>See all<Icon name="chevronR" size={16} /></button></div>
      <div className="shelf">{charts.map((t, i) => (
        <Card key={t.id} index={i} cover={<Art track={t} size={160} />} title={t.title} subtitle={t.artist} onOpen={() => playQueue(charts, i)} onPlay={() => playQueue(charts, i)} />))}</div>
    </>}
    {played.length > 0 && <><h2>Recently played</h2><TrackList tracks={played} /></>}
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
  const local = q.trim() ? tracks.filter((t) => fold(`${t.title} ${t.artist} ${t.album}`).includes(fold(q.trim()))) : []

  const searchReq = useRef(0)
  const runOnline = async (): Promise<void> => {
    const query = q.trim()
    if (!query) return
    const mine = ++searchReq.current
    setBusy(true); setSearched(query)
    try {
      const found = await window.nota.searchOnline(query)
      if (mine !== searchReq.current) return // a newer search superseded this one
      setResults(found)
      if (found[0]?.onlineId) window.nota.prefetch(found[0].onlineId) // most likely to be played first
    } catch { if (mine === searchReq.current) { setResults([]); notify('Online search failed. Check your connection.') } }
    finally { if (mine === searchReq.current) setBusy(false) }
  }

  return (<><h1>Search</h1>
    <Segmented value={mode} onChange={setMode} options={[['device', 'Device'], ['online', 'Online']]} />
    <div className="searchbox"><Icon name="search" size={20} />
      <input className="field" aria-label="Search" placeholder={mode === 'device' ? 'Search your device…' : 'Search songs online and press Enter…'} value={q}
        onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => mode === 'online' && e.key === 'Enter' && runOnline()} autoFocus /></div>
    {mode === 'device' && (q.trim() ? (local.length ? <TrackList tracks={local} /> : <EmptyState icon="search" title={`No songs match “${q.trim()}”`} hint="Try the Online tab to search millions of songs." action={<button className="btn" onClick={() => setMode('online')}>Search online</button>} />) : <EmptyState icon="search" title="Search your music" hint="Find songs by title, artist or album." />)}
    {mode === 'online' && (busy ? <SkeletonRows n={7} />
      : !searched ? <EmptyState icon="sparkle" title="Search the whole internet" hint="Type a song or artist and press Enter. Results stream instantly." />
      : <>
          {q.trim() !== searched && <p className="muted small pad">Showing results for “{searched}”. Press Enter to search for “{q.trim()}”.</p>}
          {results.length ? <TrackList tracks={results} /> : <EmptyState icon="search" title={`No results for “${searched}”`} hint="Check the spelling or try fewer words." />}
        </>)}
  </>)
}

export function Settings() {
  const { settings, set, scanning, scanCount } = useStore()
  const missingNow = useMissing(settings.folders)
  const save = (patch: Partial<typeof settings>): void => { set({ settings: { ...settings, ...patch } }); void persist() }
  return (<><h1>Settings</h1>
    <h2>Appearance</h2>
    <Setting title="Theme" desc="Follow Windows or pick one."><Select label="Theme" value={settings.themeMode} onChange={(v) => save({ themeMode: v as ThemeMode })} options={[['system', 'System'], ['dark', 'Dark'], ['light', 'Light']]} /></Setting>

    <Setting title="Accent colour" desc="Follow the album art, or pick a fixed colour scheme.">
      <div className="swatches" role="radiogroup" aria-label="Accent colour">
        <button role="radio" aria-checked={settings.accent === 'auto'} className={`swatch auto ${settings.accent === 'auto' ? 'on' : ''}`} title="Auto (from album art)" onClick={() => save({ accent: 'auto' })}>Auto</button>
        {ACCENTS.map((a) => <button key={a.id} role="radio" aria-checked={settings.accent === a.id} aria-label={a.name} title={a.name} className={`swatch ${settings.accent === a.id ? 'on' : ''}`} style={{ background: `linear-gradient(135deg, ${a.c1}, ${a.c2})` }} onClick={() => save({ accent: a.id })} />)}
      </div>
    </Setting>

    <h2>Library</h2>
    {!settings.folders.length && <p className="muted small">No music folders yet.</p>}
    {settings.folders.map((f) => (
      <div key={f} className="folder-row">
        <Icon name="folder" size={18} /><span className="grow title" title={f}>{f}</span>
        {missingNow.includes(f) && <span className="badge" style={{ color: 'var(--error)' }}>Unavailable</span>}
        <button className="icon" aria-label={`Remove folder ${f}`} title="Remove folder" onClick={() => void removeFolder(f)}><Icon name="close" size={18} /></button>
      </div>))}
    <div className="row-form"><button className="btn" onClick={() => void addFolders()}><Icon name="plus" size={18} />Add music folder</button>
      <button className="btn-ghost" disabled={scanning || !settings.folders.length} onClick={() => void rescan()}><Icon name="refresh" size={16} />{scanning ? `Scanning… ${scanCount || ''}` : 'Rescan'}</button></div>
    <Setting title="Hide short tracks" desc="Skip files shorter than 30 seconds (voice notes, clips)."><Switch label="Hide short tracks" checked={settings.hideShortTracks} onChange={(v) => { set({ settings: { ...settings, hideShortTracks: v } }); void persist().then(() => rescan()) }} /></Setting>

    <h2>Playback</h2>
    <Setting title="Crossfade" desc={settings.crossfadeSec ? `Songs overlap by ${settings.crossfadeSec} seconds.` : 'Off: songs play back to back.'}>
      <div className="row-form" style={{ margin: 0 }}><Range label="Crossfade seconds" min={0} max={12} value={settings.crossfadeSec} style={{ width: 160 }} onChange={(v) => save({ crossfadeSec: v })} /><span className="tnum small muted" style={{ width: 32 }}>{settings.crossfadeSec ? `${settings.crossfadeSec}s` : 'Off'}</span></div>
    </Setting>

    <h2>Window</h2>
    <Setting title="Keep playing in the tray" desc="Off: closing the window quits Nota. On: it hides to the system tray and music continues (right-click the tray icon to quit)."><Switch label="Keep playing in the tray" checked={settings.trayOnClose} onChange={(v) => { save({ trayOnClose: v }); window.nota.setCloseToTray(v) }} /></Setting>
    <div className="row-form"><button className="btn-ghost" onClick={() => { useStore.getState().set({ mini: true }); window.nota.setMini(true) }}><Icon name="mini" size={16} />Open mini player</button></div>

    <AiKeys />

    <h2>Online &amp; Offline Storage</h2>
    <CacheSetting />
    <Setting title="Download location" desc="Where downloaded online tracks are saved."><Select label="Offline storage location" value={settings.offlineLocation} onChange={(v) => save({ offlineLocation: v })} options={[['app', 'App data (private)'], ['music', 'Music/Nota folder']]} /></Setting>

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
  const refresh = (): Promise<void> => window.nota.keyStatus().then(setStatus)
  useEffect(() => { void refresh() }, [])
  const save = async (p: 'gemini' | 'groq', key: string | null): Promise<void> => {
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
  const [legal, setLegal] = useState(false)
  useEffect(() => { void window.nota.version().then(setVersion) }, [])
  const check = async (): Promise<void> => {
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
    <div className="row-form">
      <button className="btn-ghost" onClick={() => setLegal(true)}>Open-source licenses</button>
      <button className="btn-ghost" onClick={() => window.nota.openExternal('https://github.com/XelilovTh/Nota-windows')}>Source code</button>
      <button className="btn-ghost" onClick={() => useStore.getState().set({ help: true })}>Keyboard shortcuts</button>
    </div>
    <Setting title="Check for updates on startup" desc="Contacts GitHub; sends no identifiers."><Switch label="Check for updates on startup" checked={settings.updateCheck} onChange={(v) => { set({ settings: { ...settings, updateCheck: v } }); void persist() }} /></Setting>
    {open && <Feedback onClose={() => setOpen(false)} version={version} />}
    {legal && <Licenses onClose={() => setLegal(false)} />}
  </>)
}

/** GPL text and the third-party notices, as required when distributing GPL software. */
function Licenses({ onClose }: { onClose: () => void }) {
  const [doc, setDoc] = useState<'notices' | 'license'>('notices')
  const [text, setText] = useState<{ license: string; notices: string } | null>(null)
  useEffect(() => { void window.nota.legal().then(setText) }, [])
  return (<GlassDialog onClose={onClose}>
    <button className="icon dialog-x" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button>
    <h2>Open-source licenses</h2>
    <p className="muted small">Nota is free software under the GNU GPL v3 or later. It includes the components below, each under its own license.</p>
    <Segmented value={doc} onChange={setDoc} options={[['notices', 'Third-party'], ['license', 'Nota (GPL-3.0)']]} />
    <pre className="legal">{text ? text[doc] : 'Loading…'}</pre>
  </GlassDialog>)
}

function Feedback({ onClose, version }: { onClose: () => void; version: string }) {
  const [category, setCategory] = useState('idea')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    setBusy(true)
    const r = await window.nota.sendFeedback(category, message, contact)
    setBusy(false)
    if (r === 'sent') { notify('Thanks! Your feedback was sent.'); onClose() }
    else notify(r === 'rate_limited' ? 'Too many messages today. Try again tomorrow.' : 'Could not send. Check your connection.')
  }
  return (<GlassDialog onClose={onClose}><h2>Send feedback</h2>
    <Segmented value={category} onChange={setCategory} options={CATEGORIES as [string, string][]} />
    <textarea className="field area" aria-label="Your feedback" placeholder="What's on your mind?" maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
    <input className="field" aria-label="Contact (optional)" placeholder="Email or @handle (optional)" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
    <div className="muted small">Also sent: app version {version} and your Windows version.</div>
    <div className="row-form"><button className="btn" disabled={busy || message.trim().length < 3} onClick={send}>{busy ? 'Sending…' : 'Send'}</button><button className="btn-ghost" onClick={onClose}>Cancel</button></div>
  </GlassDialog>)
}

const mb = (b: number): string => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`)

function CacheSetting() {
  const { settings, set } = useStore()
  const [stats, setStats] = useState({ bytes: 0, files: 0 })
  const refresh = (): Promise<void> => window.nota.cacheStats().then(setStats)
  useEffect(() => { void refresh() }, [])
  const change = (v: number): void => { set({ settings: { ...settings, streamCacheMb: v } }); window.nota.setCacheLimit(v); void persist() }
  return (
    <Setting title="Stream cache" desc={`${settings.streamCacheMb ? `Up to ${settings.streamCacheMb >= 1000 ? `${settings.streamCacheMb / 1000} GB` : `${settings.streamCacheMb} MB`}` : 'Off'} · using ${mb(stats.bytes)} (${plural(stats.files, 'song')}). Replays and seeks are served from disk.`}>
      <div className="row-form" style={{ margin: 0 }}>
        <Range label="Stream cache size" min={0} max={2000} step={100} value={settings.streamCacheMb} style={{ width: 140 }} onChange={(v) => change(Math.round(v / 100) * 100)} />
        <button className="btn-ghost" onClick={() => { void window.nota.clearCache().then(refresh).then(() => notify('Stream cache cleared.')) }}>Clear</button>
      </div>
    </Setting>
  )
}
