import { useEffect, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, notify } from '../state/store'
import { seek } from '../state/player'
import { activeLine, fetchLyrics, importLrc, saveLyrics, forgetLyrics, parseLrc, translateLyrics, sameText, type Lyrics } from '../state/lyrics'
import { GlassDialog } from './Glass'
import { Icon } from './Icon'

const LANGS = ['English', 'Russian', 'Azerbaijani', 'Turkish']

export function LyricsPanel({ track }: { track: Track }) {
  const pos = useStore((s) => s.positionMs)
  const offline = useStore((s) => s.offline)
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [netError, setNetError] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [offset, setOffset] = useState(0)
  const [lang, setLang] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'lang' | 'ai' | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const load = (fresh: boolean): (() => void) => {
    let alive = true
    if (fresh) forgetLyrics(track.id)
    setLoading(true); setNetError(false); setLyrics(null); setOffset(0); setLang(null)
    fetchLyrics(track).then((l) => { if (alive) { setLyrics(l); setLoading(false) } })
      .catch(() => { if (alive) { setNetError(true); setLoading(false) } })
    return () => { alive = false }
  }
  useEffect(() => load(false), [track.id])

  const idx = lyrics ? activeLine(lyrics, pos + offset) : -1
  // Scroll only the lyrics box (scrollIntoView would also move the whole overlay).
  useEffect(() => {
    const b = box.current
    const el = b?.querySelector('.ly.on') as HTMLElement | null
    if (b && el) b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' })
  }, [idx])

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

  const transcribe = async (provider: 'gemini' | 'groq'): Promise<void> => {
    setDialog(null)
    const file = track.isOnline ? offline[track.id] : track.uri
    if (!file) { notify('Download this track for offline first, then transcribe it.'); return }
    setBusy('Transcribing with AI… this can take a minute')
    try {
      const { lrc, provider: used } = await window.nota.transcribe(file, provider, track.title, track.artist)
      const l = parseLrc(lrc, `AI (${used})`)
      if (l) { saveLyrics(track.id, l); setLyrics(l); setLang(null) }
    } catch (e) {
      const m = (e as Error).message
      notify(m.includes('INSTRUMENTAL') ? 'This track appears to be instrumental.' : m.includes('NO_KEY') ? 'Add a Gemini or Groq API key in Settings first.' : `Transcription failed: ${m.replace(/^Error invoking remote method '[^']+': Error: /, '')}`)
    } finally { setBusy(null) }
  }

  const tr = lang ? lyrics?.translations?.[lang] : undefined

  return (
    <div className="lyrics">
      <div className="ly-tools">
        {lyrics?.synced && <><button onClick={() => setOffset(offset - 500)} aria-label="Lyrics earlier">−0.5s</button><span className="tnum small muted">{(offset / 1000).toFixed(1)}s</span><button onClick={() => setOffset(offset + 500)} aria-label="Lyrics later">+0.5s</button></>}
        {lyrics && <button className={lang ? 'on' : ''} onClick={() => (lang ? setLang(null) : setDialog('lang'))} title="Translate">{lang ? `Translated: ${lang}` : 'Translate'}</button>}
        {lyrics && lang && <button onClick={() => setDialog('lang')}>Language…</button>}
        <button onClick={() => setDialog('ai')}>Transcribe with AI</button>
        <button onClick={pickFile}>Import .lrc</button>
        <button onClick={() => load(true)} title="Search the internet again"><Icon name="refresh" size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />Search online</button>
        {lyrics && <button onClick={() => setConfirmDel(true)}>Delete</button>}
        {lyrics && <span className="muted small">{lyrics.source}</span>}
      </div>
      {busy && <p className="muted small">{busy}</p>}
      <div className="ly-body" ref={box}>
        {loading && <><div className="skeleton" /><div className="skeleton" style={{ width: '80%' }} /><div className="skeleton" style={{ width: '65%' }} /></>}
        {!loading && !lyrics && (
          <div className="ly-note">
            <p className="muted">{netError ? "Couldn't reach the lyrics services. Check your connection." : 'No lyrics for this song.'}</p>
            <div className="row-form wrap">
              <button className="btn" onClick={() => load(true)}><Icon name="refresh" size={16} />Search online again</button>
              <button className="btn-ghost" onClick={pickFile}>Import .lrc</button>
              <button className="btn-ghost" onClick={() => setDialog('ai')}><Icon name="sparkle" size={16} />Transcribe with AI</button>
            </div>
          </div>
        )}
        {lyrics?.lines.map((l, i) => (
          <div key={i} className={`ly ${i === idx ? 'on' : ''}`} style={{ ['--d' as string]: idx < 0 ? 0 : Math.abs(i - idx) }} onClick={() => lyrics.synced && seek(Math.max(0, l.timeMs - offset))}>
            {l.words && i === idx
              ? l.words.map((w, j) => <span key={j} className={w.timeMs <= pos + offset ? 'wd on' : 'wd'}>{w.text} </span>)
              : l.text}
            {tr?.[i] && !sameText(tr[i], l.text) && <div className="ly-tr">{tr[i]}</div>}
          </div>
        ))}
      </div>
      {confirmDel && <GlassDialog onClose={() => setConfirmDel(false)}><h2>Delete these lyrics?</h2>
        <p className="muted">{lyrics?.source === 'Local .lrc' ? 'The .lrc file next to the song is not deleted; it will load again next time.' : 'They are removed from this device. You can search online again or import them.'}</p>
        <div className="row-form"><button className="btn" onClick={() => { saveLyrics(track.id, null); setLyrics(null); setLang(null); setConfirmDel(false) }}>Delete</button><button className="btn-ghost" onClick={() => setConfirmDel(false)}>Cancel</button></div></GlassDialog>}
      {dialog === 'lang' && <GlassDialog onClose={() => setDialog(null)}><h2>Translate lyrics to</h2>
        <div className="menu">{LANGS.map((x) => <button key={x} onClick={() => translate(x)}>{x}</button>)}</div></GlassDialog>}
      {dialog === 'ai' && <GlassDialog onClose={() => setDialog(null)}><h2>Choose AI provider</h2>
        <div className="menu"><button onClick={() => transcribe('gemini')}>Gemini (gemini-2.5-flash)</button><button onClick={() => transcribe('groq')}>Groq Whisper (large-v3-turbo)</button>
          <div className="muted small" style={{ padding: '6px 12px' }}>If the chosen one fails, the other configured provider is tried. Keys are set in Settings.</div></div></GlassDialog>}
    </div>
  )
}
