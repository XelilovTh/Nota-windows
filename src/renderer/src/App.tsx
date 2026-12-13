import { useEffect, useState } from 'react'
import { useStore, allTracks, snapshot, rescan } from './state/store'
import { Toast } from './components/Toast'
import { initMediaKeys, restore, toggle, next, prev, applyVolume } from './state/player'
import { PlayerBar } from './components/PlayerBar'
import { GlassSurface } from './components/Glass'
import { NowPlaying } from './components/NowPlaying'
import { Home, Library, Search, Settings } from './screens/Screens'
import { Playlists } from './screens/Playlists'
import { Charts } from './screens/Charts'

const TABS = [['home', 'Home', Home], ['charts', 'Charts', Charts], ['playlists', 'Playlists', Playlists], ['search', 'Search', Search], ['library', 'Library', Library], ['settings', 'Settings', Settings]] as const

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('home')
  const [npOpen, setNpOpen] = useState(false)
  const themeMode = useStore((s) => s.settings.themeMode)

  useEffect(() => {
    void (async () => {
      const d = (await window.nota.storeGet()) as Partial<ReturnType<typeof useStore.getState>>
      const settings = { themeMode: 'system' as const, hideShortTracks: true, folders: [], offlineLocation: 'app' as const, updateCheck: true, ...(d.settings ?? {}) }
      useStore.getState().set({ settings, favorites: d.favorites ?? [], playlists: d.playlists ?? [], online: d.online ?? {}, offline: d.offline ?? {}, stats: d.stats ?? {}, recent: d.recent ?? [], resume: d.resume ?? null, shuffle: d.shuffle ?? false, repeat: d.repeat ?? 'off', volume: d.volume ?? 1, })
      applyVolume()
      window.nota.onScanProgress((n) => useStore.getState().set({ scanCount: n }))
      initMediaKeys()
      window.nota.onDownloadProgress((id, pct) => { const s = useStore.getState(); s.set({ downloads: { ...s.downloads, [id]: pct } }) })
      if (settings.folders.length) await rescan(settings.folders)
      restore(allTracks(useStore.getState()))
      if (settings.updateCheck) window.nota.checkUpdate().then((r) => { if (r.status === 'available') useStore.getState().set({ update: { version: r.version, url: r.url } }) })
    })()
  }, [])

  // Save on window close so the last seconds of progress/listening time are not lost.
  useEffect(() => {
    const save = (): void => { if (useStore.getState().queue.length || useStore.getState().tracks.length) window.nota.storeSetSync(snapshot()) }
    window.addEventListener('beforeunload', save)
    return () => window.removeEventListener('beforeunload', save)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)
      // Space belongs to the focused control (button, checkbox, text field...), never to global play/pause.
      if (e.code === 'Space' && !typing && el.tagName !== 'BUTTON' && el.tagName !== 'A' && !el.isContentEditable) { e.preventDefault(); toggle() }
      else if (e.ctrlKey && e.code === 'ArrowRight') next()
      else if (e.ctrlKey && e.code === 'ArrowLeft') prev()
      else if (e.code === 'Escape') setNpOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
      const light = themeMode === 'system' ? mq.matches : themeMode === 'light'
      document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark')
      window.nota.setThemeLight(light) // keeps the native min/max/close glyphs visible
    }
    apply(); mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [themeMode])

  const Screen = TABS.find((t) => t[0] === tab)![2]
  return (
    <>
      <div className="app" inert={npOpen}>
        <div className="titlebar">Nota</div>
        <GlassSurface className="sidebar">
          <nav aria-label="Main" className="side-nav">
            {TABS.map(([id, label]) => <button key={id} className={`nav ${tab === id ? 'sel' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>)}
          </nav>
        </GlassSurface>
        <main className="content"><Screen /></main>
        <PlayerBar onOpen={() => setNpOpen(true)} />
      </div>
      {npOpen && <NowPlaying onClose={() => setNpOpen(false)} />}
      <Toast />
    </>
  )
}
