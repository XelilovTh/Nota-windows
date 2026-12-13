import { useEffect, useState } from 'react'
import { useStore, persist } from './state/store'
import { initMediaKeys } from './state/player'
import { PlayerBar } from './components/PlayerBar'
import { GlassSurface } from './components/Glass'
import { NowPlaying } from './components/NowPlaying'
import { Home, Library, Playlists, Search, Settings } from './screens/Screens'

const TABS = [['home', 'Home', Home], ['playlists', 'Playlists', Playlists], ['search', 'Search', Search], ['library', 'Library', Library], ['settings', 'Settings', Settings]] as const

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('home')
  const [npOpen, setNpOpen] = useState(false)
  const themeMode = useStore((s) => s.settings.themeMode)

  useEffect(() => {
    void (async () => {
      const d = (await window.nota.storeGet()) as Partial<ReturnType<typeof useStore.getState>>
      const settings = { themeMode: 'system' as const, hideShortTracks: true, folders: [], ...(d.settings ?? {}) }
      useStore.getState().set({ settings, favorites: d.favorites ?? [], playlists: d.playlists ?? [], shuffle: d.shuffle ?? false, repeat: d.repeat ?? 'off', volume: d.volume ?? 1, scanning: settings.folders.length > 0 })
      initMediaKeys()
      if (settings.folders.length) useStore.getState().set({ tracks: await window.nota.scan(settings.folders, settings.hideShortTracks), scanning: false })
      void persist
    })()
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
      {npOpen && <NowPlaying onClose={() => setNpOpen(false)} />}
    </div>
  )
}
