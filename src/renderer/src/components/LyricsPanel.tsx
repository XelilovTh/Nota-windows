// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, notify } from '../state/store'
import { seek } from '../state/player'
import { activeLine, fetchLyrics, importLrc, saveLyrics, forgetLyrics, parseLrc, translateLyrics, sameText, type Lyrics } from '../state/lyrics'
import { GlassDialog } from './Glass'
import { Icon } from './Icon'
import { Popover } from './ui'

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
  const moreBtn = useRef<HTMLButtonElement>(null)
  const [more, setMore] = useState<DOMRect | null>(null)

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
      <div className="ly-body" ref={box}>
        {loading && <><div className="skeleton" /><div className="skeleton" style={{ width: '80%' }} /><div className="skeleton" style={{ width: '65%' }} /></>}
        {!loading && !lyrics && (
          <div className="ly-note">
            <p className="muted">{netError ? "Couldn't reach the lyrics services. Check your connection." : /^unknown artist$/i.test(track.artist) ? 'This song has no artist tag, so Nota cannot search for its lyrics. Add the artist with “Edit info”, or import a .lrc file.' : 'No lyrics for this song.'}</p>
            <div className="row-form wrap">
              <button className="btn" onClick={() => load(true)}><Icon name="refresh" size={16} />Search online again</button>
              <button className="btn-ghost" onClick={pickFile}>Import .lrc</button>
              <button className="btn-ghost" onClick={() => setDialog('ai')}><Icon name="sparkle" size={16} />Transcribe with AI</button>
            </div>
          </div>
        )}
        {lyrics?.lines.map((l, i) => (
          <div key={i} className={`ly ${i === idx ? 'on' : ''}`} style={{ ['--d' as string]: idx < 0 ? 3 : Math.abs(i - idx) }} onClick={() => lyrics.synced && seek(Math.max(0, l.timeMs - offset))}>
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
