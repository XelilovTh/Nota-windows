// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect } from 'react'
import { useStore, current, allTracks, snapshot, rescan, checkForUpdate } from './state/store'
import { Toast } from './components/Toast'
import { initMediaKeys, restore, toggle, next, prev, applyVolume, seekBy, volumeBy, toggleMute } from './state/player'
import { PlayerBar } from './components/PlayerBar'
import { openPlayer, closePlayer } from './state/ui'
import { NowPlaying } from './components/NowPlaying'
import { Icon } from './components/Icon'
import { LensDefs } from './components/ui'
import { MiniPlayer } from './components/MiniPlayer'
import { Shortcuts } from './components/Shortcuts'
import { Home, Library, Search, Settings } from './screens/Screens'
import { Playlists } from './screens/Playlists'
import { Charts } from './screens/Charts'
import logo from './assets/icon.png'
import { ACCENTS } from './theme/accents'

const TABS = [
  ['home', 'Home', 'home', Home], ['charts', 'Charts', 'chart', Charts], ['playlists', 'Playlists', 'playlist', Playlists],
  ['search', 'Search', 'search', Search], ['library', 'Library', 'library', Library], ['settings', 'Settings', 'settings', Settings]
] as const



const NAV_STEP = 48 // item height 44 + gap 4

function setMini(on: boolean): void { useStore.getState().set({ mini: on }); window.nota.setMini(on) }

export function App() {
  const tab = useStore((s) => s.tab)
  const setTab = (t: (typeof TABS)[number][0]): void => {
    const s = useStore.getState()
    if (s.tab === t && t === 'playlists') s.set({ playlistSel: null }) // clicking the active tab goes back to its overview
    s.set({ tab: t })
    document.querySelector('.content')?.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const np = useStore((s) => s.np)
  const hasUpdate = useStore((s) => !!s.update)
  const themeMode = useStore((s) => s.settings.themeMode)
  const art = useStore((s) => current(s)?.artworkUrl ?? null)

  useEffect(() => {
    void (async () => {
      const d = (await window.nota.storeGet()) as Partial<ReturnType<typeof useStore.getState>>
      const settings = { themeMode: 'system' as const, hideShortTracks: true, folders: [], offlineLocation: 'app' as const, updateCheck: true, crossfadeSec: 0, streamCacheMb: 500, trayOnClose: false, accent: 'auto', ...(d.settings ?? {}) }
      useStore.getState().set({ settings, favorites: d.favorites ?? [], playlists: d.playlists ?? [], online: d.online ?? {}, overrides: d.overrides ?? {}, offline: d.offline ?? {}, stats: d.stats ?? {}, recent: d.recent ?? [], resume: d.resume ?? null, shuffle: d.shuffle ?? false, repeat: d.repeat ?? 'off', volume: d.volume ?? 1 })
      applyVolume()
      window.nota.onScanProgress((n) => useStore.getState().set({ scanCount: n }))
      initMediaKeys()
      window.nota.setCloseToTray(settings.trayOnClose)
      window.nota.setCacheLimit(settings.streamCacheMb)
      window.nota.onMedia((c) => {
        if (c === 'mini') setMini(true)
        else if (c === 'mini-off') useStore.getState().set({ mini: false })
      })
      window.nota.onDownloadProgress((id, pct) => { const s = useStore.getState(); if (id in s.downloads) s.set({ downloads: { ...s.downloads, [id]: pct } }) }) // ignore late events after a download finished
      if (settings.folders.length) await rescan(settings.folders)
      restore(allTracks(useStore.getState()))
      if (settings.updateCheck) {
        void checkForUpdate()
        // long-running sessions (music apps stay open for days) re-check every 6 hours
        setInterval(() => { if (useStore.getState().settings.updateCheck) void checkForUpdate() }, 6 * 3600_000)
      }
    })()
  }, [])

  // Save on window close so the last seconds of progress/listening time are not lost.
  useEffect(() => {
    const save = (): void => { if (useStore.getState().queue.length || useStore.getState().tracks.length) window.nota.storeSetSync(snapshot()) }
    window.addEventListener('beforeunload', save)
    return () => window.removeEventListener('beforeunload', save)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)
      // Space belongs to the focused control (button, checkbox, text field...), never to global play/pause.
      if (e.code === 'Space' && !typing && el.tagName !== 'BUTTON' && el.tagName !== 'A' && !el.isContentEditable) { e.preventDefault(); toggle() }
      else if (e.ctrlKey && e.code === 'ArrowRight') next()
      else if (e.ctrlKey && e.code === 'ArrowLeft') prev()
      else if (!typing && !e.ctrlKey && !e.altKey && el.tagName !== 'BUTTON' && el.tagName !== 'A' && !el.closest('[role=listbox],[role=menu],[role=radiogroup]')) {
        // plain keys: seek / volume / mute / help (only when nothing interactive has the focus)
        if (e.code === 'ArrowRight') { e.preventDefault(); seekBy(5) }
        else if (e.code === 'ArrowLeft') { e.preventDefault(); seekBy(-5) }
        else if (e.code === 'ArrowUp') { e.preventDefault(); volumeBy(0.05) }
        else if (e.code === 'ArrowDown') { e.preventDefault(); volumeBy(-0.05) }
        else if (e.code === 'KeyM') toggleMute()
        else if (e.key === '?') useStore.getState().set({ help: !useStore.getState().help })
      }
      else if (e.code === 'Escape') {
        if (useStore.getState().mini) setMini(false)
        else if (useStore.getState().np === 'open') closePlayer()
      }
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

  // Accent colors follow the cover art (or a fixed palette chosen in Settings); they cross-fade because
  // --accent/--accent2 are registered properties.
  const accentPref = useStore((s) => s.settings.accent)
  useEffect(() => {
    let alive = true
    const root = document.documentElement.style
    const fixed = ACCENTS.find((a) => a.id === accentPref)
    if (fixed) { root.setProperty('--accent', fixed.c1); root.setProperty('--accent2', fixed.c2); return }
    if (!art) { root.removeProperty('--accent'); root.removeProperty('--accent2'); return }
    void window.nota.artColors(art).then((c) => {
      if (!alive) return
      if (c) { root.setProperty('--accent', c.c1); root.setProperty('--accent2', c.c2) }
      else { root.removeProperty('--accent'); root.removeProperty('--accent2') }
    })
    return () => { alive = false }
  }, [art, accentPref])

  // Cursor-following light on glass surfaces, rows and cards (one delegated listener, rAF-throttled).
  useEffect(() => {
    let raf = 0
    const move = (e: PointerEvent): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = (e.target as HTMLElement | null)?.closest?.('.glass, .row, .card') as HTMLElement | null
        if (!el) return
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - r.left}px`)
        el.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
    }
    document.addEventListener('pointermove', move, { passive: true })
    return () => { document.removeEventListener('pointermove', move); cancelAnimationFrame(raf) }
  }, [])

  const mini = useStore((s) => s.mini)
  const title = useStore((s) => current(s)?.title ?? '')
  const artist = useStore((s) => current(s)?.artist ?? '')
  const playing = useStore((s) => s.playing)
  // Tray tooltip/menu mirror what is playing.
  useEffect(() => { window.nota.playerState({ title, artist, playing }) }, [title, artist, playing])

  const idx = TABS.findIndex((t) => t[0] === tab)
  const Screen = TABS[idx][3]
  if (mini) return (<><div className="ambient" aria-hidden><i /><i /><i /></div><MiniPlayer onExpand={() => setMini(false)} /><Toast /></>)
  return (
    <>
      <div className="ambient" aria-hidden><i /><i /><i /></div>
      <LensDefs />
      <div className="app" inert={np !== 'closed'}>
        <div className="titlebar"><img src={logo} alt="" />Nota</div>
        <aside className="sidebar">
          <nav aria-label="Main" className="side-nav">
            <span className="lens" style={{ transform: `translateY(${idx * NAV_STEP}px)` }} />
            {TABS.map(([id, label, icon]) => (
              <button key={id} className={`nav ${tab === id ? 'sel' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
                <Icon name={icon} size={22} /><span className="lbl">{label}</span>{id === 'settings' && hasUpdate && <i className="dot-badge" title="Update available" aria-label="Update available" />}
              </button>
            ))}
          </nav>
          <div className="side-foot">
            <button className="nav" onClick={() => setMini(true)} title="Mini player"><Icon name="mini" size={22} /><span className="lbl">Mini player</span></button>
          </div>
        </aside>
        <main className="content"><div className="screen" key={tab}><Screen /></div></main>
        <PlayerBar onOpen={openPlayer} />
      </div>
      {np !== 'closed' && <NowPlaying closing={np === 'closing'} onClose={closePlayer} onClosed={() => useStore.getState().set({ np: 'closed' })} />}
      <Toast />
      <Shortcuts />
    </>
  )
}
