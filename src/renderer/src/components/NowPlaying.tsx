// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import { useStore, current, toggleFavorite, remember, persist, openAlbum, openArtist, freePlaylistName, downloadOffline, removeDownload } from '../state/store'
import { toggle, next, prev, seek, jumpTo, setVolume, removeFromQueue, clearUpcoming, toggleMute, moveInQueue, saveQueueAsPlaylist, getAnalyser } from '../state/player'
import { useSleep } from '../state/sleep'
import { Art } from './Art'
import { GlassDialog } from './Glass'
import { LyricsPanel } from './LyricsPanel'
import { MeshBg } from './MeshBg'
import { VideoBg } from './VideoBg'
import { Icon } from './Icon'
import { Range, Segmented } from './ui'
import { Visualizer } from './Visualizer'
import { canMorph } from '../state/ui'
import { fmt } from '../util'

interface Props { closing: boolean; onClose: () => void; onClosed: () => void }

export function NowPlaying({ closing, onClose, onClosed }: Props) {
  const s = useStore()
  const t = current(s)
  const sleep = useSleep()
  const [panel, setPanel] = useState<'lyrics' | 'queue'>('lyrics')
  const [sleepOpen, setSleepOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [focus, setFocus] = useState(false)
  const [idle, setIdle] = useState(false)
  const [dlOpen, setDlOpen] = useState(false)
  const [videoOn, setVideoOn] = useState(true)
  const [, tick] = useState(0)
  const [drag, setDrag] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const art = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [vinyl, setVinyl] = useState(() => localStorage.getItem('np:vinyl') === '1')
  const [burst, setBurst] = useState(0)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const morph = canMorph()
  // The cover leans toward the pointer (a little parallax, resets when it leaves).
  const tilt = (e: React.PointerEvent): void => {
    const el = art.current; if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - 0.5) * 14}deg`)
    el.style.setProperty('--rx', `${-(((e.clientY - r.top) / r.height) - 0.5) * 14}deg`)
  }
  const untilt = (): void => { art.current?.style.removeProperty('--rx'); art.current?.style.removeProperty('--ry') }
  // Live countdown while a timer is running.
  useEffect(() => {
    if (!sleep.endsAt) return
    const id = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(id)
  }, [sleep.endsAt])

  // Sync Desktop Lyrics window open state.
  useEffect(() => window.nota.onDesktopLyricsChange(setDlOpen), [])

  // Focus/Cinema mode: auto-fade controls after 3s of pointer inactivity.
  const wakeControls = (): void => {
    if (!focus) return
    setIdle(false)
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setIdle(true), 3000)
  }
  useEffect(() => {
    if (!focus) { setIdle(false); clearTimeout(idleTimer.current); return }
    idleTimer.current = setTimeout(() => setIdle(true), 3000)
    return () => clearTimeout(idleTimer.current)
  }, [focus])

  // Bass-reactive cover halo: smoothly lerp low-frequency energy into --bass on .np-art.
  useEffect(() => {
    const el = art.current
    if (!s.playing || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el?.style.setProperty('--bass', '0'); root.current?.style.setProperty('--bass', '0')
      return
    }
    let raf = 0
    let bass = 0
    let buf: Uint8Array<ArrayBuffer> | null = null
    const step = (): void => {
      const an = getAnalyser()
      if (an && art.current) {
        if (!buf || buf.length !== an.frequencyBinCount) buf = new Uint8Array(an.frequencyBinCount)
        an.getByteFrequencyData(buf)
        const raw = ((buf[0] ?? 0) + (buf[1] ?? 0) + (buf[2] ?? 0) + (buf[3] ?? 0)) / (4 * 255)
        bass = bass * 0.82 + raw * 0.18
        art.current.style.setProperty('--bass', bass.toFixed(3))
        root.current?.style.setProperty('--bass', bass.toFixed(3))
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); art.current?.style.setProperty('--bass', '0'); root.current?.style.setProperty('--bass', '0') }
  }, [s.playing, t?.id])
  if (!t) return null
  const pct = s.durationMs ? (s.positionMs / s.durationMs) * 100 : 0
  const left = sleep.endsAt ? Math.max(1, Math.ceil((sleep.endsAt - Date.now()) / 60000)) : 0
  const sleepOn = !!sleep.endsAt || s.stopAfterTrack
  const sleepLabel = s.stopAfterTrack ? 'End of track' : left ? `${left} min` : ''
  const cycleRepeat = (): void => { s.set({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }); void persist() }

  return (
    <div ref={root} className={`np ${morph ? '' : closing ? 'np-out' : 'np-in'} ${focus ? 'focus' : ''} ${focus && idle ? 'idle' : ''}`}
      onPointerMove={wakeControls} onPointerDown={wakeControls}
      onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) onClosed() }}>
      <MeshBg art={t.artworkUrl ?? undefined} className="np-bg-canvas" />
      {focus && (
        <div className="focus-bar">
          <div className="fb-meta"><span className="title">{t.title}</span><span className="muted"> · {t.artist}</span></div>
          <div className="fb-ctl">
            <button aria-label="Previous" title="Previous" onClick={prev}><Icon name="prev" size={20} /></button>
            <button className="fb-play" aria-label={s.playing ? 'Pause' : 'Play'} title={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={20} /></button>
            <button aria-label="Next" title="Next" onClick={() => next()}><Icon name="next" size={20} /></button>
          </div>
          <div className="fb-prog" aria-hidden><i style={{ width: `${pct}%` }} /></div>
        </div>
      )}
      <VideoBg trackKey={String(t.id)} title={t.title} artist={t.artist} durationMs={s.durationMs || t.durationMs} playing={s.playing} positionMs={s.positionMs} enabled={videoOn} />
      <button className="np-close" onClick={onClose} title="Close (Esc)" aria-label="Close player"><Icon name="down" size={24} /></button>
      <div className="np-left" onPointerMove={tilt} onPointerLeave={untilt}>
        <div ref={art} className={`np-art ${s.playing ? '' : 'paused'} ${vinyl ? 'vinyl' : ''}`}><div key={t.id} className="np-art-swap"><Art track={t} size={350} vt="np-art" /></div></div>
        <div className="np-title title">{t.title}</div>
        <div className="muted">
          {s.buffering ? 'Loading…' : !t.isOnline ? (
            <>
              <span className="link" title={`Open artist ${t.artist}`} onClick={() => { openArtist(t.artist); onClose() }}>{t.artist}</span>
              {t.album && <> · <span className="link" title={`Open album ${t.album}`} onClick={() => { openAlbum(t); onClose() }}>{t.album}</span></>}
            </>
          ) : (
            <>{t.artist}{t.album ? ` · ${t.album}` : ''}</>
          )}
        </div>
        <Visualizer bars={34} className="viz-big" />
        <div className="seek"><span className="tnum small muted">{fmt(s.positionMs)}</span>
          <Range label="Seek" min={0} max={1000} value={pct * 10} onChange={(v) => seek((v / 1000) * s.durationMs)} />
          <span className="tnum small muted">{fmt(s.durationMs)}</span></div>
        <div className="controls">
          <button className={s.shuffle ? 'on' : ''} aria-label="Shuffle" aria-pressed={s.shuffle} title="Shuffle" onClick={() => { s.set({ shuffle: !s.shuffle }); void persist() }}><Icon name="shuffle" /></button>
          <button aria-label="Previous" title="Previous" onClick={prev}><Icon name="prev" size={24} /></button>
          <button className={`play ${s.playing && !s.buffering ? 'live' : ''} ${s.buffering ? 'loading' : ''}`} aria-label={s.playing ? 'Pause' : 'Play'} title={s.playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={s.playing ? 'pause' : 'play'} size={26} /></button>
          <button aria-label="Next" title="Next" onClick={() => next()}><Icon name="next" size={24} /></button>
          <button className={s.repeat !== 'off' ? 'on' : ''} aria-label={`Repeat: ${s.repeat}`} title={`Repeat: ${s.repeat}`} onClick={cycleRepeat}><Icon name={s.repeat === 'one' ? 'repeatOne' : 'repeat'} /></button>
        </div>
        <div className="controls row2">
          <button className={`fav-btn ${s.favorites.includes(t.id) ? 'on' : ''}`} aria-label={s.favorites.includes(t.id) ? 'Remove from favorites' : 'Add to favorites'} title="Favorite" onClick={() => { if (!s.favorites.includes(t.id)) setBurst((n) => n + 1); remember(t); toggleFavorite(t.id) }}><Icon name={s.favorites.includes(t.id) ? 'heart' : 'heartO'} />{burst > 0 && <i key={burst} className="burst" aria-hidden />}</button>
          <button className={vinyl ? 'on' : ''} aria-label="Vinyl mode" aria-pressed={vinyl} title="Vinyl mode" onClick={() => { const v = !vinyl; setVinyl(v); localStorage.setItem('np:vinyl', v ? '1' : '0') }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="5.5" opacity=".55" /><circle cx="12" cy="12" r="1.8" fill="currentColor" /><path d="M6.2 8.4A7 7 0 0 1 10 5.2" opacity=".9" /></svg></button>
          {t.isOnline && (
            t.onlineId && t.onlineId in s.downloads
              ? <button className="on" disabled aria-label={`Downloading ${s.downloads[t.onlineId]}%`} title={`Downloading ${s.downloads[t.onlineId]}%`}><span className="tnum small">{s.downloads[t.onlineId]}%</span></button>
              : s.offline[t.id]
                ? <button className="on" aria-label="Remove download" title="Available offline — click to remove" onClick={() => void removeDownload(t)}><Icon name="check2" /></button>
                : <button aria-label="Download for offline" title="Download for offline" onClick={() => void downloadOffline(t)}><Icon name="download" /></button>
          )}
          <button className={`sleep-btn ${sleepOn ? 'on' : ''}`} onClick={() => setSleepOpen(true)} title="Sleep timer" aria-label="Sleep timer"><Icon name="moon" />{sleepLabel && <span className="small">{sleepLabel}</span>}</button>
          <div className="np-vol"><button className="icon" aria-label={s.volume ? 'Mute' : 'Unmute'} title="Mute (M)" onClick={toggleMute}><Icon name={s.volume ? 'volume' : 'mute'} size={18} /></button><Range label="Volume" value={s.volume * 100} onChange={(v) => setVolume(v / 100)} /></div>
        </div>
      </div>
      <div className="np-right">
        <div className="np-right-head">
          <Segmented value={panel} onChange={(v) => { setPanel(v); if (v === 'queue') setFocus(false) }} options={[['lyrics', 'Lyrics'], ['queue', 'Up next']]} />
          {panel === 'lyrics' && <div className="queue-actions">
            <button className={`btn-ghost ${videoOn ? 'on' : ''}`} aria-pressed={videoOn} title="Background music video" onClick={() => setVideoOn((v) => !v)}><Icon name="play" size={16} />Video</button>
            <button className={`btn-ghost ${dlOpen ? 'on' : ''}`} aria-pressed={dlOpen} title="Desktop lyrics window" onClick={() => void window.nota.toggleDesktopLyrics().then(setDlOpen)}><Icon name="lyricsWindow" size={16} />Desktop</button>
            <button className={`btn-ghost ${focus ? 'on' : ''}`} aria-pressed={focus} title="Focus mode" onClick={() => { setFocus((f) => !f); setIdle(false) }}><Icon name="focus" size={16} />{focus ? 'Exit focus' : 'Focus'}</button>
          </div>}
          {panel === 'queue' && s.queue.length > 0 && <div className="queue-actions">
            <button className="btn-ghost" title="Save the queue as a playlist" onClick={() => { setSaveName(freePlaylistName('Queue')); setSaveOpen(true) }}><Icon name="save" size={16} />Save as playlist</button>
            {s.queue.length > 1 && <button className="btn-ghost" onClick={clearUpcoming}>Clear queue</button>}</div>}
        </div>
        {panel === 'lyrics' ? <LyricsPanel track={t} /> : (
          <div className={`ly-body queue ${drag != null ? 'dragging' : ''}`}>{s.queue.map((q, i) => (
            <div key={`${q.id}-${i}`} className={`row ${i === s.index ? 'active' : ''} ${i < s.index ? 'played' : ''} ${drag === i ? 'drag-src' : ''} ${drag != null && dropAt === i ? 'drop-before' : ''} ${drag != null && dropAt === s.queue.length && i === s.queue.length - 1 ? 'drop-after' : ''}`}
              style={{ ['--i' as string]: i }} onClick={() => jumpTo(i)} draggable={s.queue.length > 1}
              onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-nota-row', String(i)) }}
              onDragOver={(e) => { if (drag == null) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const at = e.clientY > r.top + r.height / 2 ? i + 1 : i; if (at !== dropAt) setDropAt(at) }}
              onDrop={(e) => { e.preventDefault(); if (drag != null && dropAt != null) { const to = dropAt > drag ? dropAt - 1 : dropAt; if (to !== drag) moveInQueue(drag, to) } setDrag(null); setDropAt(null) }}
              onDragEnd={() => { setDrag(null); setDropAt(null) }}>
              {s.queue.length > 1 && <span className="grip" title="Drag to reorder" aria-hidden><Icon name="drag" size={16} /></span>}
              <Art track={q} size={40} /><div className="grow"><div className="title">{q.title}</div><div className="muted small">
                {!q.isOnline ? (
                  <>
                    <span className="link" title={`Open artist ${q.artist}`} onClick={(e) => { e.stopPropagation(); openArtist(q.artist); onClose() }}>{q.artist}</span>
                    {q.album && <> · <span className="link" title={`Open album ${q.album}`} onClick={(e) => { e.stopPropagation(); openAlbum(q); onClose() }}>{q.album}</span></>}
                  </>
                ) : q.artist}
              </div></div>
              {i !== s.index && <button className="icon" aria-label={`Remove ${q.title} from queue`} title="Remove from queue" onClick={(e) => { e.stopPropagation(); removeFromQueue(i) }}><Icon name="close" size={18} /></button>}
            </div>))}</div>)}
      </div>
      {saveOpen && <GlassDialog onClose={() => setSaveOpen(false)}>
        <button className="icon dialog-x" aria-label="Close" onClick={() => setSaveOpen(false)}><Icon name="close" size={18} /></button>
        <h2>Save queue as playlist</h2>
        <input className="field" aria-label="Playlist name" placeholder="Playlist name" autoFocus maxLength={60} value={saveName}
          onChange={(e) => setSaveName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && saveName.trim()) { if (saveQueueAsPlaylist(saveName.trim())) setSaveOpen(false) } }} />
        <div className="row-form">
          <button className="btn" disabled={!saveName.trim()} onClick={() => { if (saveQueueAsPlaylist(saveName.trim())) setSaveOpen(false) }}>Save</button>
          <button className="btn-ghost" onClick={() => setSaveOpen(false)}>Cancel</button>
        </div>
      </GlassDialog>}
      {sleepOpen && <GlassDialog onClose={() => setSleepOpen(false)}>
        <button className="icon dialog-x" aria-label="Close" onClick={() => setSleepOpen(false)}><Icon name="close" size={18} /></button>
        <h2>Sleep timer</h2>
        <p className="muted small">{sleepOn ? `Active: ${sleepLabel}` : 'Pause the music after…'}</p>
        <div className="opts">
          {[5, 15, 30, 45, 60].map((m) => <button key={m} className={`opt ${left && !s.stopAfterTrack && sleep.endsAt && Math.abs(left - m) <= 1 ? 'on' : ''}`} onClick={() => { s.set({ stopAfterTrack: false }); sleep.set(m); setSleepOpen(false) }}>{m} min</button>)}
          <button className={`opt ${s.stopAfterTrack ? 'on' : ''}`} onClick={() => { sleep.set(null); s.set({ stopAfterTrack: true }); setSleepOpen(false) }}>End of track</button>
        </div>
        {sleepOn && <button className="btn-ghost danger" onClick={() => { sleep.set(null); s.set({ stopAfterTrack: false }); setSleepOpen(false) }}>Turn off</button>}
      </GlassDialog>}
    </div>
  )
}
