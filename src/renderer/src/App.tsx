import { useEffect, useState } from 'react'
import { useStore, persist, allTracks } from './state/store'
import { Toast } from './components/Toast'
import { initMediaKeys, restore, toggle, next, prev } from './state/player'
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
      useStore.getState().set({ settings, favorites: d.favorites ?? [], playlists: d.playlists ?? [], online: d.online ?? {}, offline: d.offline ?? {}, stats: d.stats ?? {}, recent: d.recent ?? [], resume: d.resume ?? null, shuffle: d.shuffle ?? false, repeat: d.repeat ?? 'off', volume: d.volume ?? 1, scanning: settings.folders.length > 0 })
      initMediaKeys()
      window.nota.onDownloadProgress((id, pct) => { const s = useStore.getState(); s.set({ downloads: { ...s.downloads, [id]: pct } }) })
      if (settings.folders.length) useStore.getState().set({ tracks: await window.nota.scan(settings.folders, settings.hideShortTracks), scanning: false })
      restore(allTracks(useStore.getState()))
      if (settings.updateCheck) window.nota.checkUpdate().then((u) => useStore.getState().set({ update: u }))
    })()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && !(el as HTMLInputElement).type?.match(/range|checkbox/)) return
      if (e.code === 'Space') { e.preventDefault(); toggle() }
      else if (e.ctrlKey && e.code === 'ArrowRight') next()
      else if (e.ctrlKey && e.code === 'ArrowLeft') prev()
      else if (e.code === 'Escape') setNpOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => document.documentElement.setAttribute('data-theme', themeMode === 'system' ? (mq.matches ? 'light' : 'dark') : themeMode)
    apply(); mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [themeMode])

  const Screen = TABS.find((t) => t[0] === tab)![2]
  return (
    <div className="app">
      <div className="titlebar">Nota</div>
      <GlassSurface className="sidebar">
        {TABS.map(([id, label]) => <button key={id} className={`nav ${tab === id ? 'sel' : ''}`} onClick={() => setTab(id)}>{label}</button>)}
      </GlassSurface>
      <main className="content"><Screen /></main>
      <PlayerBar onOpen={() => setNpOpen(true)} />
      <Toast />
      {npOpen && <NowPlaying onClose={() => setNpOpen(false)} />}
    </div>
  )
}
