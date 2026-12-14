// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, notify } from '../state/store'
import { seek } from '../state/player'
import { activeLine, fetchLyrics, importLrc, saveLyrics, forgetLyrics, parseLrc, translateLyrics, sameText, type Lyrics } from '../state/lyrics'
import { GlassDialog } from './Glass'
import { Icon } from './Icon'
import { Popover } from './ui'
import { EmptyLyricsArt } from './empty-lyrics'

const LANGS = ['English', 'Russian', 'Azerbaijani', 'Turkish']

const LY_THEMES: [string, string][] = [['classic', 'Classic'], ['neon', 'Neon glow'], ['serif', 'Serif book'], ['minimal', 'Minimal light'], ['caps', 'Bold caps']]

export function LyricsPanel({ track }: { track: Track }) {
  const pos = useStore((s) => s.positionMs)
  const playing = useStore((s) => s.playing)
  const offline = useStore((s) => s.offline)
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [lyTheme, setLyTheme] = useState(() => localStorage.getItem('ly:theme') || 'classic')
  const [lySize, setLySize] = useState(() => localStorage.getItem('ly:size') || 'm')
  const pickTheme = (v: string): void => { setLyTheme(v); localStorage.setItem('ly:theme', v) }
  const pickSize = (v: string): void => { setLySize(v); localStorage.setItem('ly:size', v) }
  const [netError, setNetError] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [offset, setOffset] = useState(0)
  const [lang, setLang] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'lang' | 'ai' | null>(null)
  const [readingAhead, setReadingAhead] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const moreBtn = useRef<HTMLButtonElement>(null)
  const [more, setMore] = useState<DOMRect | null>(null)
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([])
  const clockRef = useRef({ base: 0, at: 0, playing: false })
  const springRef = useRef({ y: 0, v: 0, target: 0, raf: 0 })
  const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const channelRef = useRef<BroadcastChannel | null>(null)

  const load = (fresh: boolean): (() => void) => {
    let alive = true
    if (fresh) forgetLyrics(track.id)
    setLoading(true); setNetError(false); setLyrics(null); setOffset(Number(localStorage.getItem(`lyoff:${track.id}`)) || 0); setLang(null)
    fetchLyrics(track, fresh).then((l) => { if (alive) { setLyrics(l); setLoading(false) } })
      .catch(() => { if (alive) { setNetError(true); setLoading(false) } })
    return () => { alive = false }
  }
  useEffect(() => load(false), [track.id])
  useEffect(() => { if (offset) localStorage.setItem(`lyoff:${track.id}`, String(offset)); else localStorage.removeItem(`lyoff:${track.id}`) }, [offset, track.id])

  const idx = lyrics ? activeLine(lyrics, pos + offset) : -1
  clockRef.current = { base: pos + offset, at: performance.now(), playing }

  // Broadcast synced lyrics state to the optional Desktop Lyrics window.
  useEffect(() => {
    const ch = new BroadcastChannel('nota-lyrics')
    channelRef.current = ch
    return () => { ch.close(); channelRef.current = null }
  }, [])
  useEffect(() => {
    channelRef.current?.postMessage({
      title: track.title,
      artist: track.artist,
      lines: lyrics?.lines ?? [],
      activeIdx: idx,
      time: pos + offset,
      playing
    })
  }, [track.title, track.artist, lyrics, idx, pos, offset, playing])

  // Spring-physics scroll to keep the active line centered without CSS smooth-scroll jitter.
  useEffect(() => {
    const b = box.current
    const el = b?.querySelector('.ly.on') as HTMLElement | null
    if (!b || !el || readingAhead) return
    const target = Math.max(0, Math.min(b.scrollHeight - b.clientHeight, el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { b.scrollTop = target; return }
    const sp = springRef.current
    sp.y = b.scrollTop
    sp.target = target
    cancelAnimationFrame(sp.raf)
    const step = (): void => {
      const force = (sp.target - sp.y) * 0.14
      sp.v = (sp.v + force) * 0.72
      sp.y += sp.v
      b.scrollTop = sp.y
      if (Math.abs(sp.target - sp.y) < 0.5 && Math.abs(sp.v) < 0.5) { b.scrollTop = sp.target; return }
      sp.raf = requestAnimationFrame(step)
    }
    sp.raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(sp.raf)
  }, [idx, readingAhead])

  // 60fps word-by-word karaoke sweep via --p CSS variable (no React re-renders per frame).
  const activeWords = idx >= 0 ? lyrics?.lines[idx]?.words : undefined
  const nextLineTime = idx >= 0 ? lyrics?.lines[idx + 1]?.timeMs : lyrics?.lines[0]?.timeMs
  useEffect(() => {
    if (!activeWords?.length) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const updateWords = (nowMs: number): void => {
      for (let j = 0; j < activeWords.length; j++) {
        const el = wordRefs.current[j]
        if (!el) continue
        const w = activeWords[j]
        const end = activeWords[j + 1]?.timeMs ?? nextLineTime ?? w.timeMs + 600
        const dur = Math.max(1, end - w.timeMs)
        const p = reduced
          ? (w.timeMs <= nowMs ? 100 : 0)
          : Math.max(0, Math.min(100, ((nowMs - w.timeMs) / dur) * 100))
        el.style.setProperty('--p', `${p.toFixed(1)}%`)
        el.classList.toggle('long', !reduced && dur >= 700 && p > 8 && p < 98)
      }
    }
    updateWords(clockRef.current.base)
    if (!playing || reduced) return
    let raf = 0
    const tick = (): void => {
      const { base, at, playing: pl } = clockRef.current
      if (pl) updateWords(base + (performance.now() - at))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [idx, activeWords, nextLineTime, playing, pos, offset])

  const markReadingAhead = (): void => {
    setReadingAhead(true)
    clearTimeout(readTimer.current)
    readTimer.current = setTimeout(() => setReadingAhead(false), 1600)
  }

  // Instrumental / intro breathing dots during >= 4s gaps before the next synced line.
  const nowMs = pos + offset
  const introGap = !!(lyrics?.synced && lyrics.lines.length && idx < 0 && lyrics.lines[0].timeMs >= 4000 && nowMs < lyrics.lines[0].timeMs)
  const introProg = introGap && lyrics ? Math.max(0, Math.min(1, nowMs / lyrics.lines[0].timeMs)) : 0
  const interludeGap = (() => {
    if (!lyrics?.synced || idx < 0 || !lyrics.lines[idx + 1]) return null
    const curL = lyrics.lines[idx]
    const nxtL = lyrics.lines[idx + 1]
    if (nxtL.timeMs - curL.timeMs < 4000) return null
    const gapStart = curL.words?.length ? curL.words[curL.words.length - 1].timeMs + 900 : curL.timeMs + 2500
    if (nowMs < gapStart || nxtL.timeMs - gapStart < 2000) return null
    return Math.max(0, Math.min(1, (nowMs - gapStart) / (nxtL.timeMs - gapStart)))
  })()

  const renderDots = (prog: number) => (
    <div className="ly-dots" aria-hidden>
      {[0, 1, 2].map((d) => {
        const fill = Math.max(0, Math.min(1, (prog - d / 3) * 3))
        return <span key={d} className={fill > 0.05 ? 'on' : ''} style={{ ['--dp' as string]: fill }} />
      })}
    </div>
  )

  const pickFile = (): void => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.lrc,.txt'
    i.onchange = async () => { const f = i.files?.[0]; if (f) setLyrics(await importLrc(track, await f.text())) }
    i.click()
  }

  const translate = async (language: string): Promise<void> => {
    if (!lyrics) return
    setDialog(null); setBusy(`Translating to ${language}…`)
    try { setLyrics(await translateLyrics(track.id, lyrics, language)); setLang(language) }
    catch { notify('Translation failed. Check your connection.') }
    finally { setBusy(null) }
  }

  const transcribe = async (provider: 'gemini' | 'groq' | 'hybrid'): Promise<void> => {
    setDialog(null)
    const file = track.isOnline ? offline[track.id] : track.uri
    if (!file) { notify('Download this track for offline first, then transcribe it.'); return }
    setBusy('Transcribing with AI… this can take a minute')
    try {
      const { lrc, provider: used } = await window.nota.transcribe(file, provider, track.title, track.artist)
      const l = parseLrc(lrc, `AI (${used})`)
      if (l) { saveLyrics(track.id, l); setLyrics(l); setLang(null) }
      if (provider === 'hybrid' && used !== 'hybrid') notify(`Hybrid was not possible this time; used ${used} instead.`)
    } catch (e) {
      const m = (e as Error).message
      const clean = m.replace(/^Error invoking remote method '[^']+': Error: /, '')
      notify(m.includes('INSTRUMENTAL') ? 'This track appears to be instrumental.' : m.includes('NO_KEY') ? 'Add a Gemini or Groq API key in Settings first.' : /HTTP (400|401|403)/.test(clean) ? 'The API key looks invalid or has no access. Check it in Settings.' : /HTTP 429/.test(clean) ? 'The AI service is rate-limiting you. Try again in a minute.' : `Transcription failed: ${clean}`)
    } finally { setBusy(null) }
  }

  const tr = lang ? lyrics?.translations?.[lang] : undefined

  return (
    <div className="lyrics">
      <div className="ly-tools">
        {lyrics && <button className={lang ? 'on' : ''} onClick={() => (lang ? setLang(null) : setDialog('lang'))} title="Translate">{lang ? `Translated: ${lang}` : 'Translate'}</button>}
        <button ref={moreBtn} aria-label="More lyrics options" aria-haspopup="menu" onClick={() => setMore(moreBtn.current!.getBoundingClientRect())}>More<Icon name="down" size={14} style={{ display: 'inline', verticalAlign: '-3px', marginLeft: 4 }} /></button>
        {lyrics && <span className="chip-src">{lyrics.source}</span>}
      </div>
      {more && (
        <Popover anchor={more} onClose={() => setMore(null)}>
          <div className="menu">
            <div className="label">Style</div>
            {LY_THEMES.map(([id, name]) => <button key={id} onClick={() => pickTheme(id)}>{name}{lyTheme === id ? <span className="mi-check"><Icon name="check2" size={16} /></span> : null}</button>)}
            <div className="ly-size-row" role="group" aria-label="Lyrics size">{(['s', 'm', 'l'] as const).map((z) => <button key={z} className={lySize === z ? 'on' : ''} aria-pressed={lySize === z} onClick={() => pickSize(z)}>{z === 's' ? 'Small' : z === 'm' ? 'Medium' : 'Large'}</button>)}</div>
            <hr />
            {lyrics?.synced && <><div className="label">Timing</div>
              <button onClick={() => setOffset(offset - 500)}>Lyrics earlier (−0.5 s)</button>
              <button onClick={() => setOffset(offset + 500)}>Lyrics later (+0.5 s){offset ? <span className="mi-check tnum">{(offset / 1000).toFixed(1)}s</span> : null}</button><hr /></>}
            {lyrics && lang && <button onClick={() => { setMore(null); setDialog('lang') }}>Change language…</button>}
            <button onClick={() => { setMore(null); setDialog('ai') }}><Icon name="sparkle" size={18} />Transcribe with AI</button>
            <button onClick={() => { setMore(null); pickFile() }}><Icon name="plus" size={18} />Import .lrc</button>
            <button onClick={() => { setMore(null); load(true) }}><Icon name="refresh" size={18} />Search online again</button>
            {lyrics && <><hr /><button className="danger-item" onClick={() => { setMore(null); setConfirmDel(true) }}><Icon name="trash" size={18} />Delete lyrics</button></>}
          </div>
        </Popover>
      )}
      {busy && <p className="muted small">{busy}</p>}
      <div className={`ly-body ${readingAhead ? 'reading-ahead' : ''}`} data-ly-theme={lyTheme} data-ly-size={lySize} ref={box} onWheel={markReadingAhead} onPointerDown={markReadingAhead}>
        {loading && <><div className="skeleton" /><div className="skeleton" style={{ width: '80%' }} /><div className="skeleton" style={{ width: '65%' }} /></>}
        {!loading && !lyrics && (
          <div className="ly-note">
            <EmptyLyricsArt seed={`${track.id}-${track.title}`} />
            <p className="muted">{netError ? "Couldn't reach the lyrics services. Check your connection." : /^unknown artist$/i.test(track.artist) ? 'This song has no artist tag, so Nota cannot search for its lyrics. Add the artist with “Edit info”, or import a .lrc file.' : 'No lyrics for this song.'}</p>
            <div className="row-form wrap">
              <button className="btn" onClick={() => load(true)}><Icon name="refresh" size={16} />Search online again</button>
              <button className="btn-ghost" onClick={pickFile}>Import .lrc</button>
              <button className="btn-ghost" onClick={() => setDialog('ai')}><Icon name="sparkle" size={16} />Transcribe with AI</button>
            </div>
          </div>
        )}
        {introGap && renderDots(introProg)}
        {lyrics?.lines.map((l, i) => (
          <div key={i}>
            <div className={`ly ${i === idx ? 'on' : ''}`} style={{ ['--d' as string]: idx < 0 ? 3 : Math.abs(i - idx) }} onClick={() => lyrics.synced && seek(Math.max(0, l.timeMs - offset))}>
              {l.words && i === idx
                ? l.words.map((w, j) => <span key={j} style={{ display: 'inline' }}><span ref={(el) => { wordRefs.current[j] = el }} className={w.timeMs <= nowMs ? 'wd on' : 'wd'}>{w.text}</span>{j < l.words!.length - 1 ? ' ' : ''}</span>)
                : l.text}
              {tr?.[i] && !sameText(tr[i], l.text) && <div className="ly-tr">{tr[i]}</div>}
            </div>
            {i === idx && interludeGap != null && renderDots(interludeGap)}
          </div>
        ))}
      </div>
      {confirmDel && <GlassDialog onClose={() => setConfirmDel(false)}><h2>Delete these lyrics?</h2>
        <p className="muted">{lyrics?.source === 'Local .lrc' ? 'The .lrc file next to the song is not deleted; it will load again next time.' : 'They are removed from this device. You can search online again or import them.'}</p>
        <div className="row-form"><button className="btn" onClick={() => { saveLyrics(track.id, null); setLyrics(null); setLang(null); setConfirmDel(false) }}>Delete</button><button className="btn-ghost" onClick={() => setConfirmDel(false)}>Cancel</button></div></GlassDialog>}
      {dialog === 'lang' && <GlassDialog onClose={() => setDialog(null)}><h2>Translate lyrics to</h2>
        <div className="menu">{LANGS.map((x) => <button key={x} onClick={() => translate(x)}>{x}</button>)}</div></GlassDialog>}
      {dialog === 'ai' && <GlassDialog onClose={() => setDialog(null)}><h2>Choose AI provider</h2>
        <div className="menu"><button onClick={() => transcribe('hybrid')}>Gemini text + Whisper timing (recommended)</button><button onClick={() => transcribe('gemini')}>Gemini (3.1 Flash-Lite, falls back to 3 Flash)</button><button onClick={() => transcribe('groq')}>Groq Whisper (large-v3-turbo)</button>
          <div className="muted small" style={{ padding: '6px 12px' }}>If the chosen one fails, the other configured provider is tried. Keys are set in Settings.</div></div></GlassDialog>}
    </div>
  )
}
